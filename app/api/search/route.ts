import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ai, type BuildingCandidate } from '@/lib/ai';
import { id, query, vec } from '@/lib/db';
import { describeReport, rankCandidates, retrieveCandidates } from '@/lib/matching';
import { currentUser } from '@/lib/session';
import { savePhoto } from '@/lib/storage';

const CAMPUS_ID = 'default';
const ANON_REPORT_COOKIE = 'stray_anon_report';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function validTimestamp(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: true }, { status: 400 });
  }

  if (!isRecord(body)) return NextResponse.json({ error: true }, { status: 400 });

  const raw = optionalString(body.raw);
  if (!raw) return NextResponse.json({ error: true }, { status: 400 });

  const photoUrl = optionalString(body.photoUrl);
  const lastSeen = optionalString(body.lastSeen);

  try {
    const buildings = (await query<BuildingCandidate>(
      `SELECT id, name, aliases FROM buildings WHERE campus_id = $1 ORDER BY name`,
      [CAMPUS_ID],
    )).map((building) => ({ ...building, aliases: building.aliases ?? [] }));

    // The model receives the original data URL; the persisted URL stays small
    // and points at the local storage adapter used by the rest of the app.
    const parsed = await ai.parseLostReport({ raw, photoUrl: photoUrl ?? null, buildings });
    const embedding = await ai.embed(describeReport(parsed));
    const storedPhotoUrl = photoUrl ? savePhoto(photoUrl) : null;
    const user = await currentUser();
    const jar = await cookies();
    const anonToken = user ? null : jar.get(ANON_REPORT_COOKIE)?.value ?? id('anon');
    const reportId = id('rpt');
    const lostAfter = validTimestamp(parsed.lostAfter);
    const lostBefore = validTimestamp(parsed.lostBefore);

    await query(
      `INSERT INTO lost_reports
         (id, user_id, anon_token, campus_id, raw_input, photo_url,
          category, color, brand, marks, building_ids, last_seen_text,
          lost_after, lost_before, embedding, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::vector,TRUE)`,
      [
        reportId,
        user?.id ?? null,
        anonToken,
        CAMPUS_ID,
        raw,
        storedPhotoUrl,
        parsed.category,
        parsed.color,
        parsed.brand,
        JSON.stringify(parsed.marks),
        parsed.buildingIds,
        lastSeen ?? parsed.lastSeenText,
        lostAfter,
        lostBefore,
        vec(embedding),
      ],
    );

    const candidates = await retrieveCandidates({
      embedding,
      campusId: CAMPUS_ID,
      buildingIds: parsed.buildingIds,
      category: parsed.category,
      since: lostAfter ? new Date(lostAfter) : null,
      viewerId: user?.id ?? null,
    });
    const results = await rankCandidates(parsed, candidates);
    const response = NextResponse.json({ reportId, results });

    if (!user && anonToken) {
      response.cookies.set({
        name: ANON_REPORT_COOKIE,
        value: anonToken,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    }
    return response;
  } catch (error) {
    console.error('[search] failed:', error);
    return NextResponse.json({ error: true }, { status: 500 });
  }
}
