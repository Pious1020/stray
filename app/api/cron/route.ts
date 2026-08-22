import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { POLICY } from '@/lib/policy';
import { id } from '@/lib/db';

/**
 * The sweeper, as a route so a scheduler can hit it. Same logic as
 * scripts/sweep.ts; every timeout here is designed so that silence degrades
 * honestly rather than optimistically.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new NextResponse('unauthorized', { status: 401 });
  }

  // A claim nobody confirmed returns to search and is never counted as a
  // recovery (DESIGN 16.4).
  const expired = await query<{ id: string }>(
    `UPDATE items
        SET state = 'open', claimed_by = NULL, claimed_at = NULL, updated_at = now()
      WHERE state = 'claimed_pending'
        AND claimed_at < now() - ($1 || ' days')::interval
      RETURNING id`,
    [String(POLICY.claimedPendingTimeoutDays)],
  );

  const released = await query<{ id: string }>(
    `UPDATE items
        SET reserved_for = NULL, reserved_until = NULL, updated_at = now()
      WHERE reserved_until IS NOT NULL AND reserved_until < now()
      RETURNING id`,
  );

  // The single question that is the only ground truth in the system.
  const toCheck = await query<{ item_id: string; user_id: string }>(
    `SELECT i.id AS item_id, i.claimed_by AS user_id
       FROM items i
      WHERE i.state = 'claimed_pending'
        AND i.claimed_by IS NOT NULL
        AND i.claimed_at < now() - ($1 || ' hours')::interval
        AND NOT EXISTS (
          SELECT 1 FROM notifications n
           WHERE n.item_id = i.id AND n.kind = 'resolution_check'
        )`,
    [String(POLICY.resolutionCheckAfterHours)],
  );

  for (const row of toCheck) {
    await query(
      `INSERT INTO notifications (id, user_id, item_id, kind, channel, body)
       VALUES ($1, $2, $3, 'resolution_check', 'inapp', $4)
       ON CONFLICT DO NOTHING`,
      [id('ntf'), row.user_id, row.item_id, 'Did you get it?'],
    );
  }

  return NextResponse.json({
    expiredClaims: expired.length,
    releasedReservations: released.length,
    resolutionChecks: toCheck.length,
  });
}
