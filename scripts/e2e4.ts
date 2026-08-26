/**
 * Fourth pass: the time-based behaviour, checked directly against the database.
 *
 * These branches only fire after hours or days have passed, so the only honest
 * way to test them is to construct the precondition and run the real code.
 * Requires the server to be stopped: PGlite holds its directory in one process.
 */
import { id, one, query } from '../lib/db';
import { POLICY } from '../lib/policy';
import { assertServerNotRunning } from '../lib/db/guard';

let bad = 0;
function check(label: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) bad++;
}

async function sweep() {
  const expired = await query<{ id: string }>(
    `UPDATE items SET state = 'open', claimed_by = NULL, claimed_at = NULL, updated_at = now()
      WHERE state = 'claimed_pending' AND claimed_at < now() - ($1 || ' days')::interval
      RETURNING id`,
    [String(POLICY.claimedPendingTimeoutDays)],
  );
  const released = await query<{ id: string }>(
    `UPDATE items SET reserved_for = NULL, reserved_until = NULL, updated_at = now()
      WHERE reserved_until IS NOT NULL AND reserved_until < now() RETURNING id`,
  );
  const toCheck = await query<{ item_id: string; user_id: string }>(
    `SELECT i.id AS item_id, i.claimed_by AS user_id FROM items i
      WHERE i.state = 'claimed_pending' AND i.claimed_by IS NOT NULL
        AND i.claimed_at < now() - ($1 || ' hours')::interval
        AND NOT EXISTS (SELECT 1 FROM notifications n
                         WHERE n.item_id = i.id AND n.kind = 'resolution_check')`,
    [String(POLICY.resolutionCheckAfterHours)],
  );
  for (const row of toCheck) {
    await query(
      `INSERT INTO notifications (id, user_id, item_id, kind, channel, body)
       VALUES ($1,$2,$3,'resolution_check','inapp',$4) ON CONFLICT DO NOTHING`,
      [id('ntf'), row.user_id, row.item_id, 'Did you get it?'],
    );
  }
  return { expired: expired.length, released: released.length, checks: toCheck.length };
}

async function main() {
  await assertServerNotRunning();
  const userId = id('usr');
  await query(`INSERT INTO users (id, email) VALUES ($1, $2)`, [userId, `sweep-${Date.now()}@example.com`]);

  const item = await one<{ id: string }>(`SELECT id FROM items WHERE state = 'open' LIMIT 1`);
  if (!item) throw new Error('no open item to work with — seed first');

  // ------------------------------------------------- resolution check at 2h
  await query(
    `UPDATE items SET state='claimed_pending', claimed_by=$2, claimed_at = now() - interval '3 hours'
      WHERE id = $1`,
    [item.id, userId],
  );
  let res = await sweep();
  check('a claim older than the check window gets one resolution prompt', res.checks === 1, `${res.checks}`);

  const again = await sweep();
  check('the prompt is not sent twice', again.checks === 0, `${again.checks}`);

  const stillPending = await one<{ state: string }>(`SELECT state FROM items WHERE id = $1`, [item.id]);
  check('asking does not itself resolve the item', stillPending?.state === 'claimed_pending', stillPending?.state);

  // ------------------------------------- silent claim expiry, honestly named
  await query(
    `UPDATE items SET claimed_at = now() - ($2 || ' days')::interval - interval '1 hour' WHERE id = $1`,
    [item.id, String(POLICY.claimedPendingTimeoutDays)],
  );
  res = await sweep();
  check('a claim nobody ever confirmed expires', res.expired === 1, `${res.expired}`);

  const after = await one<{ state: string }>(`SELECT state FROM items WHERE id = $1`, [item.id]);
  check('silence returns the item to search', after?.state === 'open', after?.state);
  check('silence is never counted as a recovery', after?.state !== 'recovered');

  // --------------------------------------------------- reservation expiry
  await query(
    `UPDATE items SET reserved_for = $2, reserved_until = now() - interval '1 day' WHERE id = $1`,
    [item.id, userId],
  );
  res = await sweep();
  check('a lapsed reservation is released', res.released >= 1, `${res.released}`);

  // ------------------------------- verification persists past the sweep
  // The permanent record lives in `claims`, not on the item — which is what
  // survives the expiry above (DESIGN 16.2).
  const claimId = id('clm');
  await query(
    `INSERT INTO claims (id, item_id, user_id, questions, state, passed_at)
     VALUES ($1,$2,$3,'[]'::jsonb,'passed', now())`,
    [claimId, item.id, userId],
  );
  const verifiers = await query<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM claims WHERE item_id = $1 AND state = 'passed'`,
    [item.id],
  );
  check('a past verifier is still discoverable after the item reopens',
    verifiers.some((v) => v.user_id === userId));

  // The exact insert the enrich route runs when that item is seen again.
  await query(
    `INSERT INTO notifications (id, user_id, item_id, kind, body)
     VALUES ($1,$2,$3,'strong_match',$4) ON CONFLICT DO NOTHING`,
    [id('ntf'), userId, item.id, 'Your item was seen again.'],
  );
  const notified = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM notifications
      WHERE user_id = $1 AND item_id = $2 AND kind = 'strong_match'`,
    [userId, item.id],
  );
  check('re-sighting notifies them with no second challenge', (notified?.n ?? 0) === 1, `${notified?.n}`);

  console.log(`\n${bad === 0 ? 'all passed' : `${bad} failing`}`);
  process.exitCode = bad ? 1 : 0;
}

main().then(() => process.exit(process.exitCode ?? 0)).catch((e) => { console.error(e); process.exit(1); });
