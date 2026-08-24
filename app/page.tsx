import { cookies } from 'next/headers';
import { one, query } from '@/lib/db';
import { FINDER_COOKIE } from '@/lib/session';
import { COPY } from '@/lib/copy';
import { Screen, Heading, Body, Primary, Secondary } from '@/components/ui';

/**
 * The router screen. Deliberately almost empty — most traffic arrives from a
 * sticker mid-walk, often with a companion present, and has seconds to spare
 * (DESIGN 19.8). Found comes first and is the visually primary action.
 */
export default async function HomePage() {
  const jar = await cookies();
  const finderToken = jar.get(FINDER_COOKIE)?.value ?? null;

  // The entire finder-side reward: shown once, on return to the same device,
  // then marked seen. It teaches efficacy, not status (DESIGN 16.6, 19.6).
  let showReceipt = false;
  if (finderToken) {
    const receipt = await one<{ id: string }>(
      `SELECT id FROM finder_receipts
       WHERE finder_token = $1 AND helped = TRUE AND seen = FALSE
       ORDER BY created_at DESC LIMIT 1`,
      [finderToken],
    );
    if (receipt) {
      showReceipt = true;
      await query(`UPDATE finder_receipts SET seen = TRUE WHERE id = $1`, [receipt.id]);
    }
  }

  return (
    <Screen>
      <Heading>{COPY.brand}</Heading>
      <Body>{COPY.home.tagline}</Body>
      {showReceipt && <Body>{COPY.finder.receipt}</Body>}
      <Primary href="/f">{COPY.home.foundCta}</Primary>
      <Secondary href="/search">{COPY.home.lostCta}</Secondary>
    </Screen>
  );
}
