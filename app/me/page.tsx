import { redirect } from 'next/navigation';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import { query } from '@/lib/db';
import { COPY } from '@/lib/copy';
import { Screen, Heading, Body, Badge, Secondary } from '@/components/ui';

interface ReportRow {
  id: string;
  raw_input: string;
  category: string | null;
  color: string | null;
  brand: string | null;
  active: boolean;
  closed_reason: string | null;
}

interface NotificationRow {
  id: string;
  kind: string;
  item_id: string | null;
  report_id: string | null;
  body: string;
  item_category: string | null;
}

/**
 * The signed-in loser's standing reports and their notifications. Nothing
 * here may prompt a return visit — the point of a standing report is that
 * the person does not have to check back (DESIGN 19.3); Stray reaches them
 * instead, via the notifications below.
 */
export default async function MePage() {
  const user = await currentUser();
  if (!user) redirect('/');

  const reports = await query<ReportRow>(
    `SELECT id, raw_input, category, color, brand, active, closed_reason
     FROM lost_reports WHERE user_id = $1 ORDER BY created_at DESC`,
    [user.id],
  );

  const notifications = await query<NotificationRow>(
    `SELECT n.id, n.kind, n.item_id, n.report_id, n.body,
            i.category AS item_category
     FROM notifications n
     LEFT JOIN items i ON i.id = n.item_id
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC`,
    [user.id],
  );

  const matchesByReport = new Map<string, NotificationRow[]>();
  for (const n of notifications) {
    if (!n.report_id || !n.item_id) continue;
    const list = matchesByReport.get(n.report_id) ?? [];
    list.push(n);
    matchesByReport.set(n.report_id, list);
  }

  // Strong matches are the moment the product works and render on their own;
  // weak hits are collapsed into one row, never one alert each — three false
  // alarms and the channel is filtered forever (DESIGN 15.3).
  const strong = notifications.filter((n) => n.kind === 'strong_match');
  const digestCount = notifications.filter((n) => n.kind === 'digest').length;

  // The sweeper queues one of these a couple of hours after a successful
  // claim. It is the only ground truth the system ever gets about whether an
  // item actually made it home, so it goes above everything else on the page
  // (DESIGN 4.1, 16.4).
  const pendingChecks = notifications.filter((n) => n.kind === 'resolution_check');

  return (
    <Screen>
      <Heading>{COPY.me.heading}</Heading>

      {pendingChecks.map((n) => (
        <Link
          key={n.id}
          href={`/resolved/${n.item_id}`}
          className="mt-5 block rounded-2xl border border-[var(--color-line)] px-5 py-4"
        >
          <p className="text-base font-medium">{COPY.resolve.question}</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">{n.body}</p>
        </Link>
      ))}

      {reports.length === 0 ? (
        <>
          <Body>{COPY.empty.body}</Body>
          <Secondary href="/search">{COPY.home.lostCta}</Secondary>
        </>
      ) : (
        <div className="mt-6 space-y-6">
          {reports.map((r) => {
            const described = [r.color, r.brand, r.category].filter(Boolean).join(' ') || r.raw_input;
            const matches = matchesByReport.get(r.id) ?? [];
            return (
              <div key={r.id} className="rounded-2xl border border-[var(--color-line)] p-4">
                <p className="text-base">{described}</p>
                <div className="mt-2">
                  {r.active ? (
                    <Badge tone="good">{COPY.me.activeBadge}</Badge>
                  ) : (
                    <Badge>{r.closed_reason === 'recovered' ? COPY.me.closedRecovered : COPY.me.closedOther}</Badge>
                  )}
                </div>
                {matches.length > 0 && (
                  <div className="mt-4">
                    <p className="text-sm font-medium">{COPY.me.matchesHeading}</p>
                    <ul className="mt-2 space-y-1">
                      {matches.map((m) => (
                        <li key={m.id}>
                          <Link
                            href={`/item/${m.item_id}`}
                            className="text-sm underline underline-offset-4"
                          >
                            {m.item_category ?? m.body}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {strong.length > 0 && (
        <div className="mt-8 space-y-3">
          {strong.map((n) => (
            <div key={n.id} className="rounded-2xl border border-[var(--color-line)] p-4">
              <p className="text-sm">{n.body}</p>
            </div>
          ))}
        </div>
      )}
      {digestCount > 0 && (
        <p className="mt-4 text-sm text-[var(--color-muted)]">
          {COPY.me.digestHeading} ({digestCount})
        </p>
      )}
    </Screen>
  );
}
