import { query } from '@/lib/db';
import { COPY } from '@/lib/copy';

/**
 * Printable stickers, one per building.
 *
 * This page is the distribution mechanism, which makes it closer to the
 * product than it looks: nobody searches for Stray, they scan a code on a wall
 * mid-walk (DESIGN 3.3). Two things follow, and both are load-bearing.
 *
 * The QR encodes the building, so the finder never selects one (DESIGN 19.8).
 *
 * The copy is the research output verbatim — situational cue, then the atomic
 * action and its stopping rule, then efficacy, then the friction objections.
 * DESIGN 19.7 lists what not to add here; "this QR code is safe" measurably
 * reduces engagement by making scam risk salient, and a truthful-sounding
 * descriptive norm teaches the wrong one while the behaviour is still rare.
 */
export const dynamic = 'force-dynamic';

function qrUrl(target: string): string {
  // Rendered client-side by the browser via an inline SVG QR would need a
  // library; for a printable sheet an <img> against a public encoder is enough,
  // and these are generated once and taken to a printer.
  return `https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=0&data=${encodeURIComponent(target)}`;
}

export default async function StickersPage() {
  const buildings = await query<{ id: string; name: string }>(
    `SELECT id, name FROM buildings ORDER BY name`,
  );

  const origin = process.env.NEXT_PUBLIC_ORIGIN ?? 'http://localhost:3000';

  return (
    <main className="mx-auto max-w-4xl px-6 py-10 print:px-0 print:py-0">
      <div className="print:hidden">
        <h1 className="text-2xl font-semibold">Stickers</h1>
        <p className="mt-2 text-[15px] text-[var(--color-muted)]">
          One per building. Each code opens the finder page with that building already
          attached. Put them where things actually get left behind — study areas, lecture
          hall exits, dining, common rooms, the gym — not only beside the lost-and-found
          desk, where the finder has already paid the detour.
        </p>
      </div>

      <div className="mt-8 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        {buildings.map((b) => (
          <div
            key={b.id}
            className="break-inside-avoid rounded-3xl border border-[var(--color-line)] p-7 print:border-black"
          >
            <p className="text-xl font-semibold leading-snug">{COPY.finder.prompt}</p>
            <p className="mt-1 text-xl font-semibold leading-snug">{COPY.finder.action}</p>
            <p className="mt-3 text-[15px] text-[var(--color-muted)]">{COPY.finder.efficacy}</p>

            <img
              src={qrUrl(`${origin}/f?b=${b.id}`)}
              alt=""
              className="mt-5 h-40 w-40"
            />

            <p className="mt-4 text-sm text-[var(--color-muted)]">
              {COPY.brand} · {COPY.finder.meta}
            </p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">{b.name}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
