import { notFound } from 'next/navigation';
import { one, query } from '@/lib/db';
import { COPY } from '@/lib/copy';
import { ageLabel, isStale } from '@/lib/policy';
import { Screen, Heading, Body, Badge, Primary } from '@/components/ui';

interface ItemRow {
  id: string;
  category: string | null;
  verification_tier: string;
  risk_level: string;
  state: string;
}

interface SightingRow {
  id: string;
  photo_url: string;
  redacted_photo_url: string | null;
  disposition: string;
  observed_at: string;
  landmark: string | null;
  building_name: string | null;
}

/**
 * One card per ITEM, showing every sighting's movement chain in time order —
 * a bottle seen on a bench at 2pm and in a bin at 5pm is one item with two
 * sightings (DESIGN 4). Exact location and drain info are withheld here; they
 * release only after the ownership check on /claim passes (DESIGN 16.1).
 */
export default async function ItemPage({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;

  const item = await one<ItemRow>(
    `SELECT id, category, verification_tier, risk_level, state FROM items WHERE id = $1`,
    [itemId],
  );
  if (!item) notFound();

  // High-risk items (wallets, IDs, keys...) bypass verification and the desk
  // runs its own ID check. The platform's only job is "this exists" — no
  // photo, no movement chain, no location (DESIGN 12.5).
  if (item.risk_level === 'high') {
    return (
      <Screen>
        <Heading>{COPY.item.highRiskHeading}</Heading>
        <Badge tone="warn">{COPY.disposition.to_security}</Badge>
        <Body>{COPY.item.highRiskBody}</Body>
      </Screen>
    );
  }

  const sightings = await query<SightingRow>(
    `SELECT s.id, s.photo_url, s.redacted_photo_url, s.disposition, s.observed_at,
            s.landmark, b.name AS building_name
     FROM sightings s
     LEFT JOIN buildings b ON b.id = s.inferred_building_id
     WHERE s.item_id = $1
     ORDER BY s.observed_at ASC`,
    [itemId],
  );

  const recovered = item.state === 'recovered';

  return (
    <Screen>
      <Heading>{item.category ?? COPY.item.chainHeading}</Heading>
      {/* Recovered items stay visible briefly — the best available proof the
          system works (DESIGN 13.8). */}
      {recovered && (
        <div className="mt-3">
          <Badge tone="good">{COPY.item.recoveredBadge}</Badge>
        </div>
      )}

      <div className="mt-6 space-y-4">
        {sightings.map((s) => {
          // Weak tier has no answer-key photo, so the front is redacted
          // instead. hidden_photo_url is the answer key and is never queried
          // on this page, let alone rendered (DESIGN 11.1, 11.2).
          const photo =
            item.verification_tier === 'weak' && s.redacted_photo_url
              ? s.redacted_photo_url
              : s.photo_url;
          const place = s.building_name ?? s.landmark ?? '';
          const stale = isStale(s.disposition, s.observed_at);

          return (
            <div key={s.id} className="rounded-2xl border border-[var(--color-line)] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="" className="w-full rounded-xl object-cover" />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge>{COPY.disposition[s.disposition] ?? s.disposition}</Badge>
                {stale && <Badge tone="warn">{COPY.staleBadge}</Badge>}
              </div>
              <p className="mt-2 text-sm text-[var(--color-muted)]">
                {place ? `${place} · ` : ''}
                {ageLabel(s.observed_at)}
              </p>
            </div>
          );
        })}
      </div>

      {!recovered && <Primary href={`/claim/${item.id}`}>{COPY.search.claimCta}</Primary>}
    </Screen>
  );
}
