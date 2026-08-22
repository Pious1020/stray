import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { id, one, query } from '@/lib/db';
import { ai } from '@/lib/ai';
import { POLICY } from '@/lib/policy';

interface ItemRow {
  id: string;
  risk_level: string;
  reserved_for: string | null;
  reserved_until: string | null;
  state: string;
}

interface ClaimRow {
  id: string;
  item_id: string;
  user_id: string;
  questions: { id: string; prompt: string; screener: boolean }[];
  state: string;
  attempts_used: number;
  next_attempt_at: string | null;
}

interface RevealRow {
  building_name: string | null;
  drain_room: string | null;
  drain_floor: string | null;
  directions_text: string | null;
  hours: string | null;
  door_photo_url: string | null;
  landmark: string | null;
}

/** Everything at once, no staging (DESIGN 16.1). */
async function buildReveal(itemId: string): Promise<RevealRow | null> {
  return one<RevealRow>(
    `SELECT b.name AS building_name, b.drain_room, b.drain_floor, b.directions_text,
            b.hours, b.door_photo_url, s.landmark
     FROM sightings s
     LEFT JOIN buildings b ON b.id = s.inferred_building_id
     WHERE s.item_id = $1
     ORDER BY s.observed_at DESC
     LIMIT 1`,
    [itemId],
  );
}

/** A failed claim degrades to a route, never a wall (DESIGN 12.4). */
async function buildRoute(itemId: string): Promise<{ building_name: string | null; drain_room: string | null } | null> {
  return one(
    `SELECT b.name AS building_name, b.drain_room
     FROM sightings s
     LEFT JOIN buildings b ON b.id = s.inferred_building_id
     WHERE s.item_id = $1
     ORDER BY s.observed_at DESC
     LIMIT 1`,
    [itemId],
  );
}

/** Shared response shape for a fresh or resumed claim. */
async function present(claim: ClaimRow) {
  const base = {
    claimId: claim.id,
    state: claim.state,
    questions: claim.questions,
    attemptsUsed: claim.attempts_used,
    attemptsRemaining: Math.max(0, POLICY.attemptsPerItem - claim.attempts_used),
    nextAttemptAt: claim.next_attempt_at,
  };
  if (claim.state === 'passed') return { ...base, reveal: await buildReveal(claim.item_id) };
  if (claim.state === 'exhausted') return { ...base, route: await buildRoute(claim.item_id) };
  return base;
}

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'sign_in_required' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const itemId = typeof body?.itemId === 'string' ? body.itemId : undefined;
  if (!itemId) return NextResponse.json({ error: 'itemId required' }, { status: 400 });

  const item = await one<ItemRow>(
    `SELECT id, risk_level, state, reserved_for, reserved_until FROM items WHERE id = $1`,
    [itemId],
  );
  if (!item) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  // High-risk items never get a challenge — the page already refuses this
  // flow, but the API refuses independently too (DESIGN 12.5).
  if (item.risk_level === 'high') return NextResponse.json({ error: 'high_risk' }, { status: 403 });

  // Someone who passed the check and then found the item gone keeps it to
  // themselves for a few days. They already proved ownership; nobody else
  // should be racing them while they go back and look (DESIGN 16.5).
  const reserved =
    item.reserved_for &&
    item.reserved_until &&
    new Date(item.reserved_until) > new Date() &&
    item.reserved_for !== user.id;
  if (reserved) return NextResponse.json({ error: 'reserved' }, { status: 403 });
  if (item.state === 'recovered') return NextResponse.json({ error: 'already_recovered' }, { status: 409 });

  const existing = await one<ClaimRow>(
    `SELECT id, item_id, user_id, questions, state, attempts_used, next_attempt_at
     FROM claims WHERE item_id = $1 AND user_id = $2`,
    [itemId, user.id],
  );
  if (existing) return NextResponse.json(await present(existing));

  // 10 attempts per account per week, across all items (DESIGN 12.3) — a
  // fishing account tries many items, so the cap counts attempts made, not
  // claims started, and only gates a brand new claim.
  const capRow = await one<{ count: string }>(
    `SELECT COUNT(*) AS count FROM claim_attempts ca
     JOIN claims c ON c.id = ca.claim_id
     WHERE c.user_id = $1 AND ca.created_at >= now() - interval '7 days'`,
    [user.id],
  );
  if (Number(capRow?.count ?? 0) >= POLICY.attemptsPerAccountPerWeek) {
    return NextResponse.json({ error: 'account_rate_limited' }, { status: 429 });
  }

  // Facts only the true owner should know, gathered from every sighting in
  // the item's movement chain (DESIGN 11). Generated once and reused across
  // every attempt — regenerating leaks more of the answer key's structure
  // with each retry (DESIGN 12.2).
  const sightingRows = await query<{
    answer_key: { fact: string; detail: string }[];
    category: string | null;
    color: string | null;
  }>(`SELECT answer_key, category, color FROM sightings WHERE item_id = $1 ORDER BY observed_at DESC`, [itemId]);
  const answerKey = sightingRows.flatMap((r) => r.answer_key ?? []);
  const category = sightingRows.find((r) => r.category)?.category ?? '';
  const color = sightingRows.find((r) => r.color)?.color ?? '';

  const questions = await ai.generateQuestions({ answerKey, category, color });

  const claimId = id('clm');
  await query(
    `INSERT INTO claims (id, item_id, user_id, questions, state, attempts_used)
     VALUES ($1, $2, $3, $4::jsonb, 'open', 0)`,
    [claimId, itemId, user.id, JSON.stringify(questions)],
  );

  const created = await one<ClaimRow>(
    `SELECT id, item_id, user_id, questions, state, attempts_used, next_attempt_at FROM claims WHERE id = $1`,
    [claimId],
  );
  return NextResponse.json(await present(created!));
}
