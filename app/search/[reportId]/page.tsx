import { notFound } from 'next/navigation';
import { Badge, Body, Field, Heading, Primary, Screen, inputClass } from '@/components/ui';
import { type ParsedReport } from '@/lib/ai';
import { COPY } from '@/lib/copy';
import { one, query } from '@/lib/db';
import { ageLabel, isStale } from '@/lib/policy';
import { currentUser, type User } from '@/lib/session';
import { rankCandidates, retrieveCandidates, type CandidateRow } from '@/lib/matching';
import { cookies } from 'next/headers';

const ANON_REPORT_COOKIE = 'stray_anon_report';

interface ReportRow {
  id: string;
  user_id: string | null;
  anon_token: string | null;
  campus_id: string;
  raw_input: string;
  photo_url: string | null;
  category: string | null;
  color: string | null;
  brand: string | null;
  marks: unknown;
  building_ids: unknown;
  last_seen_text: string | null;
  lost_after: string | Date | null;
  lost_before: string | Date | null;
  embedding: string | number[] | null;
  active: boolean;
}

interface DrainBuilding {
  name: string;
  drain_room: string | null;
  hours: string | null;
}

interface AuthorizedReport {
  report: ReportRow;
  user: User | null;
}

type PageProps = {
  params: Promise<{ reportId: string }>;
  searchParams?: Promise<{ notify?: string | string[]; watched?: string | string[] }>;
};

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === 'string');
  if (typeof value !== 'string') return [];

  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

function timestamp(value: string | Date | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function vector(value: string | number[] | null): number[] {
  if (Array.isArray(value)) return value.filter((entry): entry is number => typeof entry === 'number');
  if (typeof value !== 'string') return [];

  const contents = value.trim().replace(/^\[/, '').replace(/\]$/, '');
  if (!contents) return [];
  return contents.split(',').map(Number).filter((entry) => Number.isFinite(entry));
}

async function loadAuthorizedReport(reportId: string): Promise<AuthorizedReport | null> {
  const report = await one<ReportRow>(
    `SELECT id, user_id, anon_token, campus_id, raw_input, photo_url,
            category, color, brand, marks, building_ids, last_seen_text,
            lost_after, lost_before, embedding::text AS embedding, active
     FROM lost_reports WHERE id = $1`,
    [reportId],
  );
  if (!report) return null;

  const user = await currentUser();
  const jar = await cookies();
  const anonToken = jar.get(ANON_REPORT_COOKIE)?.value;
  const ownsReport = report.user_id
    ? user?.id === report.user_id
    : Boolean(anonToken && report.anon_token && anonToken === report.anon_token);

  return ownsReport ? { report, user } : null;
}

function parsedReport(report: ReportRow): ParsedReport {
  return {
    category: report.category,
    color: report.color,
    brand: report.brand,
    marks: stringArray(report.marks),
    buildingIds: stringArray(report.building_ids),
    lastSeenText: report.last_seen_text,
    lostAfter: timestamp(report.lost_after),
    lostBefore: timestamp(report.lost_before),
    searchText: report.raw_input,
  };
}

async function currentResults(report: ReportRow, parsed: ParsedReport) {
  const embedding = vector(report.embedding);
  if (!report.active || embedding.length === 0) return [];

  // Resolved here rather than threaded in: a reserved item must stay hidden on
  // every retrieval path, and a caller that forgets to pass the viewer would
  // silently expose it (DESIGN 16.5).
  const viewer = await currentUser();
  const candidates = await retrieveCandidates({
    embedding,
    campusId: report.campus_id,
    buildingIds: parsed.buildingIds,
    category: parsed.category,
    since: parsed.lostAfter ? new Date(parsed.lostAfter) : null,
    viewerId: viewer?.id ?? null,
  });
  return rankCandidates(parsed, candidates);
}

function onePerItem(
  results: (CandidateRow & { score: number; reason: string })[],
): (CandidateRow & { score: number; reason: string })[] {
  const seen = new Set<string>();
  return results.filter((result) => {
    if (seen.has(result.item_id)) return false;
    seen.add(result.item_id);
    return true;
  });
}

async function drainBuildings(report: ReportRow, buildingIds: string[]): Promise<DrainBuilding[]> {
  if (buildingIds.length === 0) return [];
  return query<DrainBuilding>(
    `SELECT name, drain_room, hours
     FROM buildings
     WHERE campus_id = $1 AND id = ANY($2) AND has_lost_and_found = TRUE
     ORDER BY name`,
    [report.campus_id, buildingIds],
  );
}

function EmptyState({ reportId }: { reportId: string }) {
  return (
    <>
      <Heading>{COPY.empty.heading}</Heading>
      <Body>{COPY.empty.body}</Body>
      <Primary href={`/search/${encodeURIComponent(reportId)}?notify=1`}>{COPY.empty.cta}</Primary>
    </>
  );
}

function NotificationRationale({ report, user }: AuthorizedReport) {
  const returnTo = `/search/${encodeURIComponent(report.id)}?watched=1`;
  return (
    <>
      <Heading>{COPY.empty.notifyHeading}</Heading>
      <Body>{COPY.empty.notifyBody}</Body>
      <form action={`/api/reports/${encodeURIComponent(report.id)}/notify`} method="post">
        <input type="hidden" name="notify_email" value="true" />
        <input type="hidden" name="notify_push" value="false" />
        <input type="hidden" name="returnTo" value={returnTo} />
        {!report.user_id && !user ? (
          <Field label={COPY.auth.emailLabel}>
            <input
              required
              name="email"
              type="email"
              autoComplete="email"
              className={inputClass}
            />
          </Field>
        ) : null}
        <Primary type="submit">{COPY.empty.notifyCta}</Primary>
      </form>
    </>
  );
}

function WatchedState({ buildings }: { buildings: DrainBuilding[] }) {
  return (
    <div className="mt-8 space-y-3">
      {buildings.map((building) => (
        <p key={building.name} className="text-[15px] leading-relaxed text-[var(--color-muted)]">
          {COPY.empty.drainFallback(
            building.name,
            building.drain_room ?? '',
            building.hours ?? '',
          )}
        </p>
      ))}
    </div>
  );
}

function Results({ results }: { results: (CandidateRow & { score: number; reason: string })[] }) {
  return (
    <>
      <Heading>{COPY.search.resultsHeading}</Heading>
      <div className="mt-8 space-y-5">
        {onePerItem(results).map((result) => {
          const photoUrl =
            result.verification_tier === 'weak' && result.redacted_photo_url
              ? result.redacted_photo_url
              : result.photo_url;
          const place = result.building_name ?? result.landmark;
          const disposition = COPY.disposition[result.disposition];

          return (
            <article
              key={result.item_id}
              className="overflow-hidden rounded-2xl border border-[var(--color-line)]"
            >
              {photoUrl ? (
                <img src={photoUrl} alt="" className="aspect-[4/3] w-full object-cover" />
              ) : null}
              <div className="p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    {result.category ? <p className="font-medium">{result.category}</p> : null}
                    {place ? (
                      <p className="mt-1 text-sm text-[var(--color-muted)]">{place}</p>
                    ) : null}
                  </div>
                  {disposition ? <Badge>{disposition}</Badge> : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Badge>{ageLabel(result.observed_at)}</Badge>
                  {isStale(result.disposition, result.observed_at) ? (
                    <Badge tone="warn">{COPY.staleBadge}</Badge>
                  ) : null}
                </div>

                <p className="mt-4 text-[15px] leading-relaxed text-[var(--color-muted)]">
                  {result.reason}
                </p>
                <Primary href={`/claim/${encodeURIComponent(result.item_id)}`}>
                  {COPY.search.claimCta}
                </Primary>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

export default async function SearchResultsPage({ params, searchParams }: PageProps) {
  const { reportId } = await params;
  const authorized = await loadAuthorizedReport(reportId);
  if (!authorized) notFound();

  const parsed = parsedReport(authorized.report);
  const results = onePerItem(await currentResults(authorized.report, parsed));
  if (results.length > 0) {
    return (
      <Screen>
        <Results results={results} />
      </Screen>
    );
  }

  const paramsValue = searchParams ? await searchParams : {};
  const notify = paramsValue.notify === '1';
  const watched = paramsValue.watched === '1';
  const buildings = watched ? await drainBuildings(authorized.report, parsed.buildingIds) : [];

  return (
    <Screen>
      {notify ? (
        <NotificationRationale {...authorized} />
      ) : watched ? (
        <WatchedState buildings={buildings} />
      ) : (
        <EmptyState reportId={authorized.report.id} />
      )}
    </Screen>
  );
}
