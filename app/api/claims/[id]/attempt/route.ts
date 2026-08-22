import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { id, one, query } from '@/lib/db';
import { ai } from '@/lib/ai';
import { POLICY, cooldownFor } from '@/lib/policy';

interface ClaimRow {
  id: string;
  item_id: string;
  user_id: string;
  questions: { id: string; prompt: string; screener: boolean }[];
  state: string;
  attempts_used: number;
  next_attempt_at: string | null;
}

/** Everything at once, no staging (DESIGN 16.1). */
async function buildReveal(itemId: string) {
  return one(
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
async function buildRoute(itemId: string) {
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

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'sign_in_required' }, { status: 401 });
  const { id: claimId } = await params;

  const body = await req.json().catch(() => null);
  const answers = body?.answers as Record<string, string> | undefined;
  if (!answers || typeof answers !== 'object') {
    return NextResponse.json({ error: 'answers required' }, { status: 400 });
  }

  const claim = await one<ClaimRow>(
    `SELECT id, item_id, user_id, questions, state, attempts_used, next_attempt_at FROM claims WHERE id = $1`,
    [claimId],
  );
  if (!claim || claim.user_id !== user.id) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  if (claim.state !== 'open') return NextResponse.json({ error: 'not_open' }, { status: 409 });
  if (claim.attempts_used >= POLICY.attemptsPerItem) {
    return NextResponse.json({ error: 'exhausted' }, { status: 409 });
  }
  if (claim.next_attempt_at && new Date(claim.next_attempt_at).getTime() > Date.now()) {
    return NextResponse.json(
      { error: 'cooldown', nextAttemptAt: claim.next_attempt_at },
      { status: 429 },
    );
  }

  // Ground truth, gathered fresh so grading matches the same facts the
  // questions were generated from.
  const sightingRows = await query<{ answer_key: { fact: string; detail: string }[] }>(
    `SELECT answer_key FROM sightings WHERE item_id = $1`,
    [claim.item_id],
  );
  const answerKey = sightingRows.flatMap((r) => r.answer_key ?? []);

  const result = await ai.grade({ questions: claim.questions, answers, answerKey });
  const attemptsUsed = claim.attempts_used + 1;

  // grader_note is operator-only — it is never included in any response
  // body below. An outcome-feature explanation leaks the answer key
  // (DESIGN 19.4); it is stored only for human review.
  await query(
    `INSERT INTO claim_attempts (id, claim_id, answers, passed, grader_note) VALUES ($1, $2, $3::jsonb, $4, $5)`,
    [id('att'), claim.id, JSON.stringify(answers), result.passed, result.note ?? ''],
  );

  if (result.passed) {
    await query(`UPDATE claims SET state = 'passed', attempts_used = $2, passed_at = now() WHERE id = $1`, [
      claim.id,
      attemptsUsed,
    ]);
    await query(
      `UPDATE items SET state = 'claimed_pending', claimed_by = $2, claimed_at = now(), updated_at = now() WHERE id = $1`,
      [claim.item_id, user.id],
    );
    return NextResponse.json({ passed: true, reveal: await buildReveal(claim.item_id) });
  }

  if (attemptsUsed >= POLICY.attemptsPerItem) {
    await query(`UPDATE claims SET state = 'exhausted', attempts_used = $2 WHERE id = $1`, [claim.id, attemptsUsed]);
    return NextResponse.json({ passed: false, exhausted: true, route: await buildRoute(claim.item_id) });
  }

  // Exponential cooldown — invisible to an honest owner, fatal to a script
  // (DESIGN 12.3). No outcome information is revealed: not which question
  // failed, not how close it was, no confidence score.
  const cooldownSeconds = cooldownFor(attemptsUsed);
  const nextAttemptAt = new Date(Date.now() + cooldownSeconds * 1000).toISOString();
  await query(`UPDATE claims SET attempts_used = $2, next_attempt_at = $3 WHERE id = $1`, [
    claim.id,
    attemptsUsed,
    nextAttemptAt,
  ]);
  return NextResponse.json({
    passed: false,
    exhausted: false,
    attemptsRemaining: POLICY.attemptsPerItem - attemptsUsed,
    cooldownSeconds,
    nextAttemptAt,
  });
}
