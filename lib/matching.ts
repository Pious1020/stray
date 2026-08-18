/**
 * Retrieval, in both directions.
 *
 * The same three stages serve the loser searching now and the standing report
 * matched against a sighting that arrives tomorrow (DESIGN 13.5, 15.2):
 *
 *   1. SQL prefilter   — cheap, bounded, removes ~95%
 *   2. ANN similarity  — one vector query
 *   3. Model rerank    — only on the survivors
 *
 * The model never scans the database. Stage 3 sees at most POLICY.candidateLimit
 * rows, which is what keeps this affordable at 30 sightings a day and still
 * affordable at 3,000.
 */
import { ai, type ParsedReport, type RankedCandidate } from './ai';
import { query, vec } from './db';
import { POLICY } from './policy';

export interface CandidateRow {
  sighting_id: string;
  item_id: string;
  photo_url: string;
  redacted_photo_url: string | null;
  category: string | null;
  color: string | null;
  description: string | null;
  disposition: string;
  observed_at: string;
  building_id: string | null;
  building_name: string | null;
  floor: string | null;
  landmark: string | null;
  verification_tier: string;
  item_state: string;
  distance: number;
}

/**
 * Stage 1 and 2. Returns the shortlist a model is allowed to look at.
 *
 * The date window is generous on purpose: people are routinely wrong about
 * when they lost something, and a false negative here is invisible and
 * permanent.
 */
export async function retrieveCandidates(opts: {
  embedding: number[];
  campusId?: string;
  buildingIds?: string[];
  category?: string | null;
  since?: Date | null;
  limit?: number;
  /**
   * Who is searching. An item reserved after a "wasn't there" report stays
   * visible to the person who already proved it is theirs, and to nobody else
   * (DESIGN 16.5).
   */
  viewerId?: string | null;
}): Promise<CandidateRow[]> {
  const params: any[] = [vec(opts.embedding)];
  const where: string[] = [
    `i.state IN ('open', 'reopened')`,
    `s.resolved = FALSE`,
    // High-risk items never surface as claimable candidates. They are handed
    // to Campus Safety and the owner is only ever told that much (DESIGN 12.5).
    `s.risk_level <> 'high'`,
  ];

  params.push(opts.campusId ?? 'default');
  where.push(`s.campus_id = $${params.length}`);

  // A reservation is a courtesy with an expiry, not a lock: once it lapses the
  // item returns to everyone. Until then it belongs to the claimant who walked
  // to an empty bench.
  params.push(opts.viewerId ?? null);
  where.push(
    `(i.reserved_until IS NULL OR i.reserved_until < now() OR i.reserved_for = $${params.length})`,
  );

  const since = opts.since ?? new Date(Date.now() - POLICY.searchDefaultDays * 864e5);
  params.push(since.toISOString());
  where.push(`s.observed_at >= $${params.length}`);

  // Building is a filter only when the report names one, and even then it is a
  // widening hint rather than a restriction: people misremember where they
  // were. A named building boosts, it does not exclude.
  let buildingBoost = '0';
  if (opts.buildingIds?.length) {
    params.push(opts.buildingIds);
    buildingBoost = `CASE WHEN s.inferred_building_id = ANY($${params.length}) THEN 0.08 ELSE 0 END`;
  }

  params.push(opts.limit ?? POLICY.candidateLimit);
  const limitIdx = params.length;

  const rows = await query<CandidateRow>(
    `SELECT
       s.id                AS sighting_id,
       s.item_id           AS item_id,
       s.photo_url,
       s.redacted_photo_url,
       s.category, s.color, s.description, s.disposition, s.observed_at,
       s.inferred_building_id AS building_id,
       s.inferred_floor       AS floor,
       s.landmark,
       b.name              AS building_name,
       i.verification_tier,
       i.state             AS item_state,
       (s.embedding <=> $1::vector) - ${buildingBoost} AS distance
     FROM sightings s
     JOIN items i ON i.id = s.item_id
     LEFT JOIN buildings b ON b.id = s.inferred_building_id
     WHERE ${where.join(' AND ')} AND s.embedding IS NOT NULL
     ORDER BY distance ASC
     LIMIT $${limitIdx}`,
    params,
  );
  return rows;
}

/** Stage 3. Falls back to raw vector order if the model is unavailable. */
export async function rankCandidates(
  report: ParsedReport,
  candidates: CandidateRow[],
): Promise<(CandidateRow & { score: number; reason: string })[]> {
  if (candidates.length === 0) return [];

  const ranked: RankedCandidate[] = await ai.rerank({
    report,
    candidates: candidates.map((c) => ({
      sightingId: c.sighting_id,
      itemId: c.item_id,
      disposition: c.disposition,
      text: [c.color, c.category, c.description, c.building_name, c.landmark]
        .filter(Boolean)
        .join(' · '),
    })),
  });

  const scores = new Map(ranked.map((r) => [r.sightingId, r]));
  return candidates
    .map((c) => {
      const r = scores.get(c.sighting_id);
      return {
        ...c,
        // Cosine distance is in [0,2]; invert it for a usable fallback score.
        score: r?.score ?? Math.max(0, 1 - c.distance),
        reason: r?.reason ?? 'Similar description',
      };
    })
    // A relevance floor, not a ranking tweak. Nearest-neighbour search always
    // returns its top N, so without this a search for something the campus has
    // never seen comes back with a dozen confident-looking wrong answers — and
    // the empty state, which is the most-viewed screen in the product and the
    // one that converts a failed search into a standing report, could never
    // render at all (DESIGN 13.6, 19.3).
    //
    // Showing nothing is the honest answer here, and it is also the useful one:
    // the report keeps watching, and a real sighting reaches them later.
    .filter((c) => c.score >= POLICY.weakMatchThreshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, POLICY.rerankLimit);
}

export function describeReport(report: ParsedReport): string {
  return [report.color, report.brand, report.category, ...report.marks, report.searchText]
    .filter(Boolean)
    .join(' ');
}

/**
 * The reverse direction, run when a finder submits.
 *
 * Same pipeline, opposite trigger. Strong matches notify immediately; weak
 * ones batch into a digest. Never notify on every weak hit — three false
 * alarms and the channel is filtered forever, and then there is no way to
 * reach a loser who has stopped actively looking, which is the entire purpose
 * of a standing report (DESIGN 15.3).
 */
export async function matchSightingAgainstReports(sightingId: string): Promise<
  { reportId: string; userId: string | null; score: number; strong: boolean }[]
> {
  const [sighting] = await query<{
    id: string;
    item_id: string;
    campus_id: string;
    category: string | null;
    color: string | null;
    description: string | null;
    observed_at: string;
    embedding: string | null;
    risk_level: string;
  }>(
    `SELECT id, item_id, campus_id, category, color, description, observed_at, risk_level
     FROM sightings WHERE id = $1`,
    [sightingId],
  );
  if (!sighting) return [];

  const text = [sighting.color, sighting.category, sighting.description].filter(Boolean).join(' ');
  const embedding = await ai.embed(text || 'unidentified object');

  // Stage 1: only open reports on the same campus whose date window contains
  // this sighting. That alone removes most of the table.
  const reports = await query<{
    id: string;
    user_id: string | null;
    category: string | null;
    distance: number;
  }>(
    `SELECT r.id, r.user_id, r.category, (r.embedding <=> $1::vector) AS distance
     FROM lost_reports r
     WHERE r.active = TRUE
       AND r.campus_id = $2
       AND r.embedding IS NOT NULL
       AND (r.lost_after  IS NULL OR r.lost_after  <= $3)
       AND (r.lost_before IS NULL OR r.lost_before >= $3)
     ORDER BY distance ASC
     LIMIT 25`,
    [vec(embedding), sighting.campus_id, sighting.observed_at],
  );

  const hits: { reportId: string; userId: string | null; score: number; strong: boolean }[] = [];
  for (const r of reports) {
    const score = Math.max(0, 1 - r.distance);
    if (score < POLICY.weakMatchThreshold) continue;
    hits.push({
      reportId: r.id,
      userId: r.user_id,
      score,
      strong: score >= POLICY.strongMatchThreshold,
    });
  }
  return hits;
}

/**
 * Cluster a new sighting into an existing item, or start a new one.
 *
 * A second person photographing the same bottle in a bin is the movement chain
 * updating itself, not a duplicate — so search shows one card per item, never
 * three near-identical rows (DESIGN 4.1, 13.7).
 */
export async function clusterSighting(opts: {
  embedding: number[];
  campusId: string;
  category: string | null;
  buildingId: string | null;
}): Promise<string | null> {
  const rows = await query<{ id: string; distance: number }>(
    `SELECT i.id, (i.embedding <=> $1::vector) AS distance
     FROM items i
     WHERE i.campus_id = $2
       -- An item someone is mid-way through collecting is still the same
       -- object, and a sighting of it has to join that record or the person
       -- who already verified it can never be told it moved (DESIGN 16.2).
       -- Only a recovered item is genuinely finished: something that looks
       -- like it after that is a different object.
       AND i.state <> 'recovered'
       AND i.embedding IS NOT NULL
       AND ($3::text IS NULL OR i.category = $3)
     ORDER BY distance ASC
     LIMIT 1`,
    [vec(opts.embedding), opts.campusId, opts.category],
  );
  const best = rows[0];
  // Deliberately tight. A false merge hides one person's item inside another's
  // record, which is far worse than showing two cards for the same bottle.
  if (best && best.distance < 0.12) return best.id;
  return null;
}
