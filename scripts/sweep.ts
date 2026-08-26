/**
 * Periodic sweeper. Run on a schedule (a cron, a Vercel cron route, whatever).
 *
 * Everything here is a timeout, and every timeout in Stray is designed so that
 * silence degrades honestly rather than optimistically.
 */
import { query } from '../lib/db';
import { POLICY } from '../lib/policy';
import { assertServerNotRunning } from '../lib/db/guard';

async function main() {
  await assertServerNotRunning();
  // A claim nobody ever confirmed returns to search and is NOT counted as a
  // recovery. If silence auto-counted as success the leaderboard inflates,
  // finders are told their photo helped someone when it may not have, and the
  // one number that shows the system works becomes one nobody trusts
  // (DESIGN 16.4).
  const expired = await query<{ id: string }>(
    `UPDATE items
        SET state = 'open', claimed_by = NULL, claimed_at = NULL, updated_at = now()
      WHERE state = 'claimed_pending'
        AND claimed_at < now() - ($1 || ' days')::interval
      RETURNING id`,
    [String(POLICY.claimedPendingTimeoutDays)],
  );

  // Reservation after a "wasn't there" report is a courtesy, not a lock.
  const released = await query<{ id: string }>(
    `UPDATE items
        SET reserved_for = NULL, reserved_until = NULL, updated_at = now()
      WHERE reserved_until IS NOT NULL AND reserved_until < now()
      RETURNING id`,
  );

  // Ask the claimant whether they actually got it. This single question is the
  // only ground truth in the system (DESIGN 4.1).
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
      [
        `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        row.user_id,
        row.item_id,
        'Did you get it?',
      ],
    );
  }

  console.log(
    `expired ${expired.length} stale claims, released ${released.length} reservations, ` +
      `queued ${toCheck.length} resolution checks`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
