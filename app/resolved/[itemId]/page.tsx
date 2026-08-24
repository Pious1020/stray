import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/session';
import { one } from '@/lib/db';
import { COPY } from '@/lib/copy';
import { Body, Heading, Screen, Secondary, primaryClass, secondaryClass } from '@/components/ui';

interface ItemRow {
  id: string;
  state: string;
  claimed_by: string | null;
  reserved_for: string | null;
}

interface BuildingRow {
  building_name: string | null;
  drain_room: string | null;
  hours: string | null;
}

/**
 * The claimant's own page for "did you get it?" — both the question (three
 * buttons, no form, DESIGN 16.4) and its outcome. The mutation itself lives
 * in POST /api/resolve/[itemId]; this page never mutates on its own GET
 * render, since a link preview or prefetch must not silently record an
 * outcome nobody clicked. The buttons below post straight there and land
 * back on this same page with the result.
 */
export default async function ResolvedPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>;
  searchParams: Promise<{ outcome?: string }>;
}) {
  const { itemId } = await params;
  const { outcome } = await searchParams;

  const user = await currentUser();
  if (!user) redirect(`/claim/${itemId}`);

  const item = await one<ItemRow>(`SELECT id, state, claimed_by, reserved_for FROM items WHERE id = $1`, [itemId]);
  if (!item) notFound();
  if (item.claimed_by !== user.id && item.reserved_for !== user.id) notFound();

  // 'found' just happened, or the item was already recovered on an earlier
  // visit to this page — either way the confirmation reads the same.
  if (outcome === 'found' || item.state === 'recovered') {
    return (
      <Screen>
        <Heading>{COPY.resolve.foundHeading}</Heading>
        <Body>{COPY.resolve.foundSub}</Body>
        {/* Keep the human finder causally visible — never "Stray found your
            item," which credits the software (DESIGN 19.5). */}
        <Body>{COPY.resolve.benefactor}</Body>

        {/* Visually secondary, and after the moment of completion. A
            cue-response plan, not an identity ask (DESIGN 19.5). */}
        <Body>{COPY.resolve.payForward}</Body>
        <details className="group mt-3">
          <summary className="flex w-full cursor-pointer list-none items-center justify-center rounded-2xl border border-[var(--color-line)] px-6 py-4 text-base transition active:scale-[0.99] [&::-webkit-details-marker]:hidden">
            {COPY.resolve.payForwardCta}
          </summary>
          <div className="mt-4 rounded-2xl border border-[var(--color-line)] p-5">
            <p className="text-[15px] leading-relaxed">{COPY.resolve.intention}</p>
            {/* Real "add to home screen" install prompts are OS/PWA-owned
                and outside this route's scope — this is the commitment CTA
                the research calls for, not a working install trigger. */}
            <Secondary>{COPY.resolve.addToHomeScreen}</Secondary>
          </div>
        </details>
      </Screen>
    );
  }

  // 'not_there' / 'moved' just happened, or the item is sitting reserved
  // from an earlier visit.
  if (outcome === 'not_there' || outcome === 'moved' || (item.state === 'open' && item.reserved_for === user.id)) {
    const building = await one<BuildingRow>(
      `SELECT b.name AS building_name, b.drain_room, b.hours
       FROM sightings s LEFT JOIN buildings b ON b.id = s.inferred_building_id
       WHERE s.item_id = $1 ORDER BY s.observed_at DESC LIMIT 1`,
      [itemId],
    );
    return (
      <Screen>
        <Heading>{COPY.resolve.notThereHeading}</Heading>
        <Body>{COPY.resolve.notThereBody}</Body>
        {building?.drain_room && (
          <Body>
            {COPY.empty.drainFallback(building.building_name ?? '', building.drain_room, building.hours ?? '')}
          </Body>
        )}
      </Screen>
    );
  }

  // Still claimed_pending with no answer yet — this is the question itself.
  // Plain HTML forms, not client JS, so it works the same from a push
  // notification or an email link (DESIGN 16.4).
  return (
    <Screen>
      <Heading>{COPY.resolve.question}</Heading>
      <form action={`/api/resolve/${itemId}`} method="POST" className="mt-6 space-y-3">
        <button
          type="submit"
          name="outcome"
          value="found"
          className={primaryClass}
        >
          {COPY.resolve.found}
        </button>
        <button
          type="submit"
          name="outcome"
          value="not_there"
          className={secondaryClass}
        >
          {COPY.resolve.notThere}
        </button>
        <button
          type="submit"
          name="outcome"
          value="moved"
          className={secondaryClass}
        >
          {COPY.resolve.moved}
        </button>
      </form>
    </Screen>
  );
}
