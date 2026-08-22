/**
 * POST /api/sightings/[id]/enrich — the async pass (DESIGN 6.2, 9.2, 11, 15).
 *
 * Everything a submit's confirmation screen shows beyond the bare "Done" is
 * produced here: category/description, location inference, risk level, the
 * item cluster, and the reverse-match notifications. None of it can block the
 * submit response — this route is only ever called fire-and-forget.
 */
import { NextResponse } from 'next/server';
import { id, one, query, vec } from '@/lib/db';
import { ai, type BuildingCandidate } from '@/lib/ai';
import { metersBetween, riskLevel } from '@/lib/policy';
import { clusterSighting, matchSightingAgainstReports } from '@/lib/matching';
import { readPhoto } from '@/lib/storage';

interface SightingRow {
  id: string;
  campus_id: string;
  photo_url: string;
  hidden_photo_url: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  inference_source: string | null;
  inferred_building_id: string | null;
}

interface BuildingRow {
  id: string;
  name: string;
  aliases: string[];
  lat: number | null;
  lng: number | null;
}

/** photo_url is `/api/photo/<name>` — read it back and hand the model bytes
 * directly rather than a URL, since nothing here guarantees the server is
 * publicly reachable for the model to fetch. */
function toDataUrl(photoUrl: string): string | null {
  const name = photoUrl.split('/').pop();
  if (!name) return null;
  const photo = readPhoto(name);
  if (!photo) return null;
  return `data:${photo.type};base64,${photo.body.toString('base64')}`;
}

/** GPS narrows to nearby candidates; falls back to the full campus list
 * (DESIGN 6.2). */
async function getCandidateBuildings(
  campusId: string,
  lat: number | null,
  lng: number | null,
): Promise<BuildingCandidate[]> {
  const rows = await query<BuildingRow>(`SELECT id, name, aliases, lat, lng FROM buildings WHERE campus_id = $1`, [
    campusId,
  ]);
  if (lat == null || lng == null) {
    return rows.map((b) => ({ id: b.id, name: b.name, aliases: b.aliases }));
  }
  const withDistance = rows
    .filter((b) => b.lat != null && b.lng != null)
    .map((b) => ({
      id: b.id,
      name: b.name,
      aliases: b.aliases,
      distanceMeters: metersBetween({ lat, lng }, { lat: b.lat!, lng: b.lng! }),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
  const near = withDistance.filter((b) => b.distanceMeters <= 250);
  return near.length > 0 ? near : rows.map((b) => ({ id: b.id, name: b.name, aliases: b.aliases }));
}

async function enrichSighting(sightingId: string): Promise<void> {
  const sighting = await one<SightingRow>(
    `SELECT id, campus_id, photo_url, hidden_photo_url, gps_lat, gps_lng,
            inference_source, inferred_building_id
     FROM sightings WHERE id = $1`,
    [sightingId],
  );
  if (!sighting) return;

  const candidates = await getCandidateBuildings(sighting.campus_id, sighting.gps_lat, sighting.gps_lng);
  const photoUrl = toDataUrl(sighting.photo_url);
  if (!photoUrl) return; // photo vanished from disk — nothing to enrich from
  const hiddenPhotoUrl = sighting.hidden_photo_url ? toDataUrl(sighting.hidden_photo_url) : null;

  const desc = await ai.describeSighting({ photoUrl, hiddenPhotoUrl, candidates });
  const risk = riskLevel(desc.category);
  const embedding = await ai.embed(desc.description || [desc.color, desc.category].filter(Boolean).join(' '));

  // A sticker already pinned the building with certainty (DESIGN 19.8);
  // vision only adds floor/landmark detail on top rather than overriding it.
  const lockedBySticker = sighting.inference_source === 'sticker';
  const finalBuildingId = lockedBySticker ? sighting.inferred_building_id : desc.buildingId;
  const finalConfidence = lockedBySticker ? 1 : desc.confidence;
  const finalSource = lockedBySticker ? 'sticker' : 'vision';

  await query(
    `UPDATE sightings SET
       category = $2, color = $3, brand = $4, description = $5,
       marks = $6::jsonb, redactions = $7::jsonb, answer_key = $8::jsonb,
       risk_level = $9,
       inferred_building_id = $10, inferred_floor = $11, inference_confidence = $12,
       inference_source = $13, landmark = $14,
       embedding = $15::vector, enriched = TRUE
     WHERE id = $1`,
    [
      sightingId,
      desc.category,
      desc.color,
      desc.brand,
      desc.description,
      JSON.stringify(desc.marks),
      JSON.stringify(desc.redactions),
      JSON.stringify(desc.answerKey),
      risk,
      finalBuildingId,
      desc.floor,
      finalConfidence,
      finalSource,
      desc.landmark,
      vec(embedding),
    ],
  );

  // Attach to the movement chain of an existing item, or start one (DESIGN
  // 4, 13.7).
  const existingItemId = await clusterSighting({
    embedding,
    campusId: sighting.campus_id,
    category: desc.category,
    buildingId: finalBuildingId,
  });

  let itemId = existingItemId;
  if (itemId) {
    await query(`UPDATE sightings SET item_id = $2 WHERE id = $1`, [sightingId, itemId]);
  } else {
    itemId = id('itm');
    await query(
      `INSERT INTO items (id, campus_id, category, verification_tier, risk_level, embedding)
       VALUES ($1, $2, $3, $4, $5, $6::vector)`,
      [itemId, sighting.campus_id, desc.category, sighting.hidden_photo_url ? 'strong' : 'weak', risk, vec(embedding)],
    );
    await query(`UPDATE sightings SET item_id = $2 WHERE id = $1`, [sightingId, itemId]);
  }

  // Reverse match against standing lost reports (DESIGN 15). Strong hits get
  // notified now; weak ones wait for the digest. The UNIQUE(report_id,
  // item_id) constraint is the guard against re-notifying the same pair.
  const hits = await matchSightingAgainstReports(sightingId);
  for (const hit of hits) {
    await query(
      `INSERT INTO notifications (id, user_id, report_id, item_id, kind, strength, body)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (report_id, item_id) DO NOTHING`,
      [
        id('ntf'),
        hit.userId,
        hit.reportId,
        itemId,
        hit.strong ? 'strong_match' : 'digest',
        hit.score,
        `A ${[desc.color, desc.category].filter(Boolean).join(' ') || 'possible match'} was seen${
          desc.landmark ? ` near ${desc.landmark}` : ''
        }.`,
      ],
    );
  }

  // Verification is permanent (DESIGN 16.2). Anyone who has already passed the
  // ownership check on this item owns its record from then on, so a fresh
  // sighting of the same object reaches them directly — no second challenge,
  // and independently of whether they still have an open lost report.
  //
  // This is what makes the movement chain useful: a bottle verified on a bench
  // on Tuesday and seen in a bin on Thursday should tell its owner on Thursday,
  // not ask them to prove the bottle is theirs again.
  const verifiers = await query<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM claims WHERE item_id = $1 AND state = 'passed'`,
    [itemId],
  );
  for (const v of verifiers) {
    await query(
      `INSERT INTO notifications (id, user_id, item_id, kind, body)
       VALUES ($1, $2, $3, 'strong_match', $4)
       ON CONFLICT DO NOTHING`,
      [
        id('ntf'),
        v.user_id,
        itemId,
        `Your ${[desc.color, desc.category].filter(Boolean).join(' ') || 'item'} was seen again${
          desc.landmark ? ` near ${desc.landmark}` : ''
        }.`,
      ],
    );
  }
}

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id: sightingId } = await context.params;
  await enrichSighting(sightingId);
  return NextResponse.json({ ok: true });
}
