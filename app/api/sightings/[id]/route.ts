/**
 * GET/PATCH a single sighting.
 *
 * GET feeds the confirmation screen's poll loop. PATCH carries every
 * optional enrichment action a finder can take after submit: correcting the
 * inferred building, recording disposition, adding the hidden-side photo,
 * and leaving an email for closure (DESIGN 9.2, 16.8).
 */
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { id, one, query } from '@/lib/db';
import { readPhotoAsDataUrl, savePhoto } from '@/lib/storage';
import { ai } from '@/lib/ai';
import { FINDER_COOKIE } from '@/lib/session';
import { metersBetween, walkMinutes, POLICY } from '@/lib/policy';

interface SightingDetailRow {
  id: string;
  item_id: string | null;
  campus_id: string;
  enriched: boolean;
  disposition: string;
  risk_level: 'normal' | 'high';
  hidden_photo_url: string | null;
  inferred_building_id: string | null;
  inferred_floor: string | null;
  landmark: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  building_name: string | null;
  building_has_laf: boolean | null;
  building_lat: number | null;
  building_lng: number | null;
}

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id: sightingId } = await context.params;

  const sighting = await one<SightingDetailRow>(
    `SELECT s.id, s.item_id, s.campus_id, s.enriched, s.disposition, s.risk_level,
            s.hidden_photo_url, s.inferred_building_id, s.inferred_floor, s.landmark,
            s.gps_lat, s.gps_lng,
            b.name AS building_name, b.has_lost_and_found AS building_has_laf,
            b.lat AS building_lat, b.lng AS building_lng
     FROM sightings s
     LEFT JOIN buildings b ON b.id = s.inferred_building_id
     WHERE s.id = $1`,
    [sightingId],
  );
  if (!sighting) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const highRisk = sighting.risk_level === 'high';

  // Only when the desk is genuinely close (DESIGN 19.8) — and never for
  // high-risk items, which never get a location reveal at all (DESIGN 12.5).
  let deskUpgradeMinutes: number | null = null;
  if (
    !highRisk &&
    sighting.building_has_laf &&
    sighting.gps_lat != null &&
    sighting.gps_lng != null &&
    sighting.building_lat != null &&
    sighting.building_lng != null
  ) {
    const meters = metersBetween(
      { lat: sighting.gps_lat, lng: sighting.gps_lng },
      { lat: sighting.building_lat, lng: sighting.building_lng },
    );
    const mins = walkMinutes(meters);
    if (mins <= POLICY.deskUpgradeMaxMinutes) deskUpgradeMinutes = mins;
  }

  // Dropdown for the "wrong?" correction, pre-sorted by GPS distance when we
  // have GPS, else by recent/popular (DESIGN 6.3).
  let buildings: { id: string; name: string }[] = [];
  if (sighting.gps_lat != null && sighting.gps_lng != null) {
    const rows = await query<{ id: string; name: string; lat: number | null; lng: number | null }>(
      `SELECT id, name, lat, lng FROM buildings WHERE campus_id = $1`,
      [sighting.campus_id],
    );
    buildings = rows
      .map((b) => ({
        id: b.id,
        name: b.name,
        distance:
          b.lat != null && b.lng != null
            ? metersBetween({ lat: sighting.gps_lat!, lng: sighting.gps_lng! }, { lat: b.lat, lng: b.lng })
            : Infinity,
      }))
      .sort((a, b) => a.distance - b.distance)
      .map((b) => ({ id: b.id, name: b.name }));
  } else {
    buildings = await query<{ id: string; name: string }>(
      `SELECT b.id, b.name
       FROM buildings b
       LEFT JOIN sightings s2
         ON s2.inferred_building_id = b.id AND s2.observed_at > now() - interval '30 days'
       WHERE b.campus_id = $1
       GROUP BY b.id, b.name
       ORDER BY count(s2.id) DESC, b.name ASC`,
      [sighting.campus_id],
    );
  }

  return NextResponse.json({
    id: sighting.id,
    enriched: sighting.enriched,
    disposition: sighting.disposition,
    riskLevel: sighting.risk_level,
    // Which item this sighting joined. The item page is public and withholds
    // the drain details until a claim passes, so exposing the id here costs
    // nothing and lets the finder see what they contributed to.
    itemId: sighting.item_id,
    hasHiddenPhoto: !!sighting.hidden_photo_url,
    // High risk never gets a location reveal (DESIGN 12.5).
    buildingId: highRisk ? null : sighting.inferred_building_id,
    buildingName: highRisk ? null : sighting.building_name,
    floor: highRisk ? null : sighting.inferred_floor,
    landmark: highRisk ? null : sighting.landmark,
    deskUpgradeMinutes,
    buildings,
  });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id: sightingId } = await context.params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'invalid body' }, { status: 400 });

  if (typeof body.buildingId === 'string' && body.buildingId) {
    await query(
      `UPDATE sightings
       SET inferred_building_id = $2, inference_source = 'user_corrected', inference_confidence = 1
       WHERE id = $1`,
      [sightingId, body.buildingId],
    );
  }

  if (body.disposition === 'to_security') {
    await query(`UPDATE sightings SET disposition = $2, landmark = $3 WHERE id = $1`, [
      sightingId,
      'to_security',
      typeof body.landmark === 'string' ? body.landmark : null,
    ]);
  } else if (body.disposition === 'in_place' || body.disposition === 'handed_in') {
    await query(`UPDATE sightings SET disposition = $2 WHERE id = $1`, [sightingId, body.disposition]);
  }

  if (typeof body.hiddenPhoto === 'string') {
    const hiddenUrl = savePhoto(body.hiddenPhoto);
    const row = await one<{ item_id: string | null; photo_url: string }>(
      `SELECT item_id, photo_url FROM sightings WHERE id = $1`,
      [sightingId],
    );
    await query(`UPDATE sightings SET hidden_photo_url = $2 WHERE id = $1`, [sightingId, hiddenUrl]);

    // Promoting the tier is not enough on its own. A strong tier means the
    // challenge draws on facts from the hidden side, so the answer key has to
    // be regenerated from that photo — otherwise the item advertises a strong
    // check while still holding the weak-tier key derived from redacting the
    // front (DESIGN 11.1, 11.3).
    //
    // Redactions are cleared at the same time: with a real answer key there is
    // nothing left to hide, and the front photo can be shown at full quality,
    // which is what makes a loser confident enough to claim.
    try {
      const front = readPhotoAsDataUrl(row?.photo_url ?? '');
      const hidden = readPhotoAsDataUrl(hiddenUrl);
      if (front && hidden) {
        const described = await ai.describeSighting({
          photoUrl: front,
          hiddenPhotoUrl: hidden,
          candidates: [],
        });
        await query(
          `UPDATE sightings
              SET answer_key = $2, redactions = '[]'::jsonb, redacted_photo_url = NULL
            WHERE id = $1`,
          [sightingId, JSON.stringify(described.answerKey)],
        );
      }
    } catch (err) {
      // A failed regeneration must not lose the photo the finder just took.
      // Leave the tier weak so the claim flow keeps using the key it has.
      console.warn('[sightings] answer key regeneration failed:', (err as Error).message);
      return NextResponse.json({ ok: true });
    }

    if (row?.item_id) {
      await query(`UPDATE items SET verification_tier = 'strong' WHERE id = $1`, [row.item_id]);
    }
  }

  if (typeof body.email === 'string' && body.email.trim()) {
    const email = body.email.trim();
    await query(`UPDATE sightings SET finder_email = $2 WHERE id = $1`, [sightingId, email]);
    const jar = await cookies();
    const finderToken = jar.get(FINDER_COOKIE)?.value;
    if (finderToken) {
      const existing = await one(`SELECT id FROM finder_receipts WHERE finder_token = $1 AND sighting_id = $2`, [
        finderToken,
        sightingId,
      ]);
      if (!existing) {
        await query(`INSERT INTO finder_receipts (id, finder_token, sighting_id) VALUES ($1, $2, $3)`, [
          id('rcp'),
          finderToken,
          sightingId,
        ]);
      }
    }
  }

  return NextResponse.json({ ok: true });
}
