import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { one, query } from '@/lib/db';
import { POLICY } from '@/lib/policy';

interface ItemRow {
  id: string;
  state: string;
  claimed_by: string | null;
}

/**
 * The claimant's answer to "did you get it?" — three exits, never a form
 * (DESIGN 16.4). Accepts a JSON body from claim-form-style clients, or a
 * plain HTML form post (the three buttons on /resolved/[itemId], which also
 * works from a push notification or email link with no client JS at all).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;
  const isForm = (req.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded');
  const fail = (status: number, error: string) =>
    isForm
      ? NextResponse.redirect(new URL(`/resolved/${itemId}`, req.url), { status: 303 })
      : NextResponse.json({ error }, { status });

  const user = await currentUser();
  if (!user) {
    return isForm
      ? NextResponse.redirect(new URL(`/claim/${itemId}`, req.url), { status: 303 })
      : NextResponse.json({ error: 'sign_in_required' }, { status: 401 });
  }

  let outcome: string | undefined;
  if (isForm) {
    const form = await req.formData();
    outcome = String(form.get('outcome') ?? '');
  } else {
    const body = await req.json().catch(() => null);
    outcome = typeof body?.outcome === 'string' ? body.outcome : undefined;
  }
  if (outcome !== 'found' && outcome !== 'not_there' && outcome !== 'moved') {
    return fail(400, 'invalid_outcome');
  }

  const item = await one<ItemRow>(`SELECT id, state, claimed_by FROM items WHERE id = $1`, [itemId]);
  if (!item) return fail(404, 'not_found');
  // Only the claimant may call this.
  if (item.claimed_by !== user.id) return fail(403, 'forbidden');
  // A silent claim already expires via app/api/cron/route.ts, which returns
  // claimed_pending older than POLICY.claimedPendingTimeoutDays to search
  // and clears claimed_by — never counted as a recovery (DESIGN 16.4). If
  // that already happened, this item is no longer this endpoint's to
  // resolve; this check is what makes that race safe.
  if (item.state !== 'claimed_pending') return fail(409, 'not_pending');

  if (outcome === 'found') {
    await query(`UPDATE items SET state = 'recovered', updated_at = now() WHERE id = $1`, [itemId]);
    // A claim resolves the item, not the sighting — every sighting in the
    // cluster resolves together, or the same object keeps surfacing in
    // other people's searches (DESIGN 16.3).
    await query(`UPDATE sightings SET resolved = TRUE WHERE item_id = $1`, [itemId]);
    await query(
      `UPDATE finder_receipts SET helped = TRUE WHERE sighting_id IN (SELECT id FROM sightings WHERE item_id = $1)`,
      [itemId],
    );
  } else {
    // 'not_there' and 'moved' both reopen the item, reserved to the
    // claimant — they already proved ownership, nobody should be racing
    // them for it (DESIGN 16.5). app/api/cron/route.ts releases the
    // reservation once reserved_until passes.
    const reservedUntil = new Date(Date.now() + POLICY.reopenReservationDays * 864e5).toISOString();
    await query(
      `UPDATE items SET state = 'open', reserved_for = $2, reserved_until = $3, updated_at = now() WHERE id = $1`,
      [itemId, user.id, reservedUntil],
    );
  }

  return isForm
    ? NextResponse.redirect(new URL(`/resolved/${itemId}?outcome=${outcome}`, req.url), { status: 303 })
    : NextResponse.json({ outcome });
}
