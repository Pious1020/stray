/**
 * The model layer.
 *
 * Two rules hold everywhere below:
 *
 * 1. The model never sees the database. It gets typed inputs and returns typed
 *    outputs; retrieval is deterministic code (DESIGN 13.3, 14). That keeps
 *    scans bounded and keeps finder-supplied text out of a SQL generator.
 * 2. Any failure falls back to the deterministic mock rather than throwing.
 *    A model outage should degrade ranking quality, not take down the product.
 */
import { mockAI } from './mock';
import type { AI } from './types';

export * from './types';

const CHAT_MODEL = 'openai/gpt-4.1-mini';
const VISION_MODEL = 'openai/gpt-4.1-mini';
const EMBED_MODEL = 'openai/text-embedding-3-small';

function mockOnly(): boolean {
  return process.env.STRAY_MOCK_AI === '1' || !process.env.AI_GATEWAY_API_KEY;
}

async function withFallback<T>(real: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
  if (mockOnly()) return fallback();
  try {
    return await real();
  } catch (err) {
    console.warn('[ai] falling back to mock:', (err as Error).message);
    return fallback();
  }
}

const DESCRIBE_INSTRUCTIONS = `You are cataloguing an object someone found and photographed.

Return a factual description. Do not speculate about who owns it or why it is there.

The "answerKey" is the important part. It holds facts that only the true owner
could state, and it is used later to verify a claim. Draw it from the hidden-side
photo if one is supplied; otherwise draw it from details you would redact from
the displayed photo. Two strong facts beat three weak ones.

Two hard rules on the answer key:
- Prefer facts with a large space of plausible answers. "Which colour is the lid"
  has five plausible answers and verifies almost nothing.
- Phrase each "fact" neutrally, as a thing to describe rather than a question
  that presupposes an answer. "the back of the item" is correct.
  "what is written on the back" is not: it reveals that there is writing.`;

const RERANK_INSTRUCTIONS = `Rank candidate sightings by how likely each is to be the item described in the lost report.

Rank an item handed in to a lost-and-found above one left in place at a similar
score: bin items are still retrievable, items on a bench frequently are not.
Use recency only to break near-ties.

Give each a short, concrete reason a person would find useful. Never invent
detail that is not in the candidate text.`;

const QUESTION_INSTRUCTIONS = `Write questions that verify ownership of an object.

The first question is a screener: easy, low-stakes, about something obvious like
colour or kind. It filters people looking at the wrong item and gives an honest
owner confidence. It does not decide anything.

Every later question must:
- have a large space of plausible answers
- presuppose nothing. Write "Describe the back of it", never "What is written on
  the back?" — the second hands over half the answer.
- be answerable in a sentence by someone who owns the object`;

const GRADE_INSTRUCTIONS = `Decide whether these answers came from the object's owner.

Grade generously on wording and strictly on substance. "frog sticker" and "green
frog decal on the side" are the same answer. "a sticker" when the key says
"a green frog decal" is a partial match, not a match.

The screener question does not decide the outcome on its own.

An empty answer or "I don't remember" is not evidence of dishonesty; weigh the
remaining answers.

Return passed=true only if the deciding answers show knowledge the listing did
not display.`;

async function loadSdk() {
  const sdk = await import('ai');
  return sdk as typeof import('ai');
}

export const ai: AI = {
  async embed(text) {
    return withFallback(
      async () => {
        const { embed } = await loadSdk();
        const { embedding } = await embed({ model: EMBED_MODEL as any, value: text });
        return embedding as number[];
      },
      () => mockAI.embed(text),
    );
  },

  async describeSighting(input) {
    return withFallback(
      async () => {
        const { generateObject } = await loadSdk();
        const { z } = await import('zod');
        const schema = z.object({
          category: z.string(),
          color: z.string(),
          brand: z.string().nullable(),
          description: z.string(),
          marks: z.array(z.object({ label: z.string(), visible: z.boolean() })),
          redactions: z.array(z.string()),
          answerKey: z.array(z.object({ fact: z.string(), detail: z.string() })),
          buildingId: z.string().nullable(),
          floor: z.string().nullable(),
          landmark: z.string().nullable(),
          confidence: z.number().min(0).max(1),
        });

        const content: any[] = [
          {
            type: 'text',
            text: `${DESCRIBE_INSTRUCTIONS}

Candidate buildings, nearest first (choose one id or null if it looks outdoors):
${input.candidates.map((c) => `- ${c.id}: ${c.name} (${c.aliases.join(', ')})`).join('\n') || '- none'}`,
          },
          { type: 'image', image: input.photoUrl },
        ];
        if (input.hiddenPhotoUrl) {
          content.push({
            type: 'text',
            text: 'The next image is the hidden side. It is never shown to anyone; use it for the answer key.',
          });
          content.push({ type: 'image', image: input.hiddenPhotoUrl });
        }

        const { object } = await generateObject({
          model: VISION_MODEL as any,
          schema,
          messages: [{ role: 'user', content }],
        });
        return { ...object, source: 'vision' as const };
      },
      () => mockAI.describeSighting(input),
    );
  },

  async parseLostReport(input) {
    return withFallback(
      async () => {
        const { generateObject } = await loadSdk();
        const { z } = await import('zod');
        const schema = z.object({
          category: z.string().nullable(),
          color: z.string().nullable(),
          brand: z.string().nullable(),
          marks: z.array(z.string()),
          buildingIds: z.array(z.string()),
          lastSeenText: z.string().nullable(),
          lostAfter: z.string().nullable(),
          lostBefore: z.string().nullable(),
          searchText: z.string(),
        });
        const content: any[] = [
          {
            type: 'text',
            text: `Turn this description of a lost item into structured fields.

Students never use official building names, so match loosely against the aliases.

Buildings:
${input.buildings.map((b) => `- ${b.id}: ${b.name} (${b.aliases.join(', ')})`).join('\n')}

Description: ${input.raw}`,
          },
        ];
        if (input.photoUrl) {
          content.push({ type: 'text', text: "This is the owner's own photo of the item:" });
          content.push({ type: 'image', image: input.photoUrl });
        }
        const { object } = await generateObject({
          model: CHAT_MODEL as any,
          schema,
          messages: [{ role: 'user', content }],
        });
        return object;
      },
      () => mockAI.parseLostReport(input),
    );
  },

  async rerank(input) {
    return withFallback(
      async () => {
        const { generateObject } = await loadSdk();
        const { z } = await import('zod');
        const schema = z.object({
          ranked: z.array(
            z.object({
              sightingId: z.string(),
              score: z.number().min(0).max(1),
              reason: z.string(),
            }),
          ),
        });
        const { object } = await generateObject({
          model: CHAT_MODEL as any,
          schema,
          prompt: `${RERANK_INSTRUCTIONS}

Lost report: ${JSON.stringify(input.report)}

Candidates:
${input.candidates.map((c) => `- ${c.sightingId} [${c.disposition}]: ${c.text}`).join('\n')}`,
        });
        const byId = new Map(input.candidates.map((c) => [c.sightingId, c]));
        return object.ranked
          .filter((r) => byId.has(r.sightingId))
          .map((r) => ({ ...r, itemId: byId.get(r.sightingId)!.itemId }));
      },
      () => mockAI.rerank(input),
    );
  },

  async generateQuestions(input) {
    return withFallback(
      async () => {
        const { generateObject } = await loadSdk();
        const { z } = await import('zod');
        const schema = z.object({
          questions: z.array(
            z.object({ id: z.string(), prompt: z.string(), screener: z.boolean() }),
          ),
        });
        const { object } = await generateObject({
          model: CHAT_MODEL as any,
          schema,
          prompt: `${QUESTION_INSTRUCTIONS}

The item is a ${input.color} ${input.category}.

Hidden facts available to ask about:
${input.answerKey.map((k, i) => `${i + 1}. ${k.fact} — ${k.detail}`).join('\n')}

Write exactly ${Math.min(3, input.answerKey.length + 1)} questions: one screener, then the rest.`,
        });
        return object.questions;
      },
      () => mockAI.generateQuestions(input),
    );
  },

  async grade(input) {
    return withFallback(
      async () => {
        const { generateObject } = await loadSdk();
        const { z } = await import('zod');
        const schema = z.object({ passed: z.boolean(), note: z.string() });
        const { object } = await generateObject({
          model: CHAT_MODEL as any,
          schema,
          prompt: `${GRADE_INSTRUCTIONS}

Hidden facts (ground truth):
${input.answerKey.map((k) => `- ${k.fact}: ${k.detail}`).join('\n')}

Questions and answers:
${input.questions
  .map((q) => `- [${q.screener ? 'screener' : 'deciding'}] ${q.prompt}\n  answer: ${input.answers[q.id] ?? '(blank)'}`)
  .join('\n')}`,
        });
        return object;
      },
      () => mockAI.grade(input),
    );
  },
};

export function usingMockAI(): boolean {
  return mockOnly();
}
