/**
 * Deterministic stand-in for the model layer.
 *
 * This exists so the whole product runs, and demos honestly, with no API key
 * and no network. It is not a stub that returns empty objects: embeddings are
 * a real hashed bag-of-words, so similarity ranking genuinely works, and
 * grading really does compare answers against the answer key. What it cannot
 * do is look at a photograph — seeded sightings therefore carry their own
 * descriptions, and a photo submitted with the mock active gets a generic one.
 */
import type {
  AI,
  BuildingCandidate,
  GradeResult,
  ParsedReport,
  Question,
  RankedCandidate,
  SightingDescription,
} from './types';

const DIM = 1536;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

/**
 * Hashed bag-of-words. Text sharing words lands close in cosine distance,
 * which is all the retrieval layer needs to be exercised end to end.
 */
export function mockEmbed(text: string): number[] {
  const v = new Array(DIM).fill(0);
  const toks = tokens(text);
  for (const tok of toks) {
    for (let k = 0; k < 3; k++) {
      const h = hash(`${tok}#${k}`);
      v[h % DIM] += ((h >>> 16) % 2 === 0 ? 1 : -1) * (1 / Math.sqrt(toks.length || 1));
    }
  }
  const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => x / norm);
}

const COLORS = ['black', 'blue', 'red', 'green', 'grey', 'white', 'pink', 'navy'];
const CATEGORIES = [
  'water bottle', 'jacket', 'backpack', 'headphones', 'notebook', 'umbrella',
  'hat', 'sunglasses', 'charger', 'lunch box', 'scarf', 'gloves',
];

function pick<T>(arr: readonly T[], seed: string): T {
  return arr[hash(seed) % arr.length]!;
}

export const mockAI: AI = {
  async embed(text) {
    return mockEmbed(text);
  },

  async describeSighting({ photoUrl, hiddenPhotoUrl, candidates, hint }) {
    // With no vision available, derive a stable description from the photo
    // reference so the same upload always reads the same way.
    const seed = hint ?? photoUrl;
    const category = pick(CATEGORIES, `cat:${seed}`);
    const color = pick(COLORS, `col:${seed}`);
    const building = candidates[0] ?? null;

    const hasHidden = Boolean(hiddenPhotoUrl);
    const marks = [
      { label: 'sticker on the side', visible: true },
      { label: 'scuff near the base', visible: false },
      { label: 'what is written under the lid', visible: false },
    ];

    return {
      category,
      color,
      brand: null,
      description: `${color} ${category}`,
      marks,
      redactions: hasHidden ? [] : ['sticker on the side'],
      answerKey: hasHidden
        ? [
            { fact: 'the back of the item', detail: 'a scuff near the base' },
            { fact: 'what is inside or underneath', detail: 'a handwritten name' },
          ]
        : [{ fact: 'a marking on the side', detail: 'a sticker' }],
      buildingId: building?.id ?? null,
      floor: null,
      landmark: building ? null : 'outdoors',
      confidence: building ? 0.55 : 0.2,
      source: 'mock',
    } satisfies SightingDescription;
  },

  async parseLostReport({ raw, buildings }) {
    const lower = raw.toLowerCase();
    const category = CATEGORIES.find((c) => lower.includes(c.split(' ')[0]!)) ?? null;
    const color = COLORS.find((c) => lower.includes(c)) ?? null;
    const matched = buildings.filter(
      (b) => lower.includes(b.name.toLowerCase()) || b.aliases.some((a) => lower.includes(a.toLowerCase())),
    );
    return {
      category,
      color,
      brand: null,
      marks: [],
      buildingIds: matched.map((b) => b.id),
      lastSeenText: null,
      lostAfter: null,
      lostBefore: null,
      searchText: raw,
    } satisfies ParsedReport;
  },

  async rerank({ report, candidates }) {
    const target = mockEmbed(
      [report.category, report.color, report.brand, report.searchText].filter(Boolean).join(' '),
    );
    return candidates
      .map((c) => {
        const v = mockEmbed(c.text);
        let dot = 0;
        for (let i = 0; i < DIM; i++) dot += target[i]! * v[i]!;
        // Handed-in outranks left-in-place: bin items are actually
        // retrievable (DESIGN 13.7).
        const bonus = c.disposition === 'handed_in' ? 0.06 : 0;
        return {
          sightingId: c.sightingId,
          itemId: c.itemId,
          score: Math.max(0, Math.min(1, (dot + 1) / 2 + bonus)),
          reason: 'Similar description and place',
        };
      })
      .sort((a, b) => b.score - a.score) satisfies RankedCandidate[];
  },

  async generateQuestions({ answerKey, category, color }) {
    const qs: Question[] = [
      {
        id: 'q0',
        // Deliberate low-entropy screener. Filters wrong-item claims and warms
        // up an honest owner. Never decides the claim.
        prompt: `Roughly what colour is it, and what kind of thing is it?`,
        screener: true,
      },
    ];
    answerKey.slice(0, 2).forEach((k, i) => {
      qs.push({
        id: `q${i + 1}`,
        // Neutral phrasing: "describe X" presupposes nothing. Asking "what is
        // written on the back?" would reveal that there is writing on the back
        // (DESIGN 12.2).
        prompt: `Describe ${k.fact}.`,
        screener: false,
      });
    });
    void category;
    void color;
    return qs;
  },

  async grade({ questions, answers, answerKey }): Promise<GradeResult> {
    const deciding = questions.filter((q) => !q.screener);
    let hits = 0;
    deciding.forEach((q, i) => {
      const key = answerKey[i];
      if (!key) return;
      const given = (answers[q.id] ?? '').toLowerCase();
      if (!given.trim()) return;
      const keyTokens = tokens(`${key.fact} ${key.detail}`);
      const overlap = keyTokens.filter((t) => given.includes(t)).length;
      if (overlap >= 1) hits++;
    });
    const passed = deciding.length > 0 && hits >= Math.ceil(deciding.length / 2);
    return { passed, note: `mock grader: ${hits}/${deciding.length} deciding answers matched` };
  },
};
