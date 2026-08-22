/**
 * POST /api/sightings — commit the raw sighting and return instantly.
 *
 * Inference must never block submit (DESIGN 6.2): this handler writes only
 * the evidence a finder actually supplied, returns the id, and fires the
 * enrichment pass at /api/sightings/[id]/enrich without awaiting it.
 */
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { id, query } from '@/lib/db';
import { savePhoto } from '@/lib/storage';
import { FINDER_COOKIE } from '@/lib/session';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.photo !== 'string') {
    return NextResponse.json({ error: 'photo is required' }, { status: 400 });
  }

  const jar = await cookies();
  const existingToken = jar.get(FINDER_COOKIE)?.value;
  const finderToken = existingToken ?? id('fnd');

  const photoUrl = savePhoto(body.photo);
  const sightingId = id('sgt');

  // A sticker already names the building (DESIGN 3.3, 19.8) — that is ground
  // truth from the poster, not a guess, so it lands immediately rather than
  // waiting on the vision pass. Not one of the schema's original three
  // inference sources (gps | vision | user_corrected), but the column is
  // plain text with no CHECK constraint, so 'sticker' is a legitimate fourth.
  const hasSticker = typeof body.buildingId === 'string' && body.buildingId.length > 0;

  await query(
    `INSERT INTO sightings
       (id, photo_url, gps_lat, gps_lng, gps_accuracy, finder_token,
        inferred_building_id, inference_source, inference_confidence)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      sightingId,
      photoUrl,
      typeof body.lat === 'number' ? body.lat : null,
      typeof body.lng === 'number' ? body.lng : null,
      typeof body.accuracy === 'number' ? body.accuracy : null,
      finderToken,
      hasSticker ? body.buildingId : null,
      hasSticker ? 'sticker' : null,
      hasSticker ? 1 : null,
    ],
  );

  const res = NextResponse.json({ sightingId });
  if (!existingToken) {
    res.cookies.set(FINDER_COOKIE, finderToken, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  // Fire and forget — literally: the enrich route is a real endpoint, hit
  // over HTTP and never awaited, so a slow or failing model call cannot delay
  // this response by even a millisecond.
  const enrichUrl = new URL(`/api/sightings/${sightingId}/enrich`, req.url);
  fetch(enrichUrl, { method: 'POST' }).catch((err) => {
    console.warn('[sightings] enrichment kickoff failed:', (err as Error).message);
  });

  return res;
}
