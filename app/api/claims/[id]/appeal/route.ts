import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { one, query } from '@/lib/db';
import { savePhoto } from '@/lib/storage';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'sign_in_required' }, { status: 401 });
  const { id: claimId } = await params;

  const body = await req.json().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const evidenceDataUrl = typeof body?.evidenceUrl === 'string' ? body.evidenceUrl : null;
  if (!text) return NextResponse.json({ error: 'text required' }, { status: 400 });

  const claim = await one<{ id: string; user_id: string; state: string }>(
    `SELECT id, user_id, state FROM claims WHERE id = $1`,
    [claimId],
  );
  if (!claim || claim.user_id !== user.id) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  // The appeal only applies after the automated check has already exhausted
  // its attempts (DESIGN 12.4) — the primary action on that final screen.
  if (claim.state !== 'exhausted') return NextResponse.json({ error: 'not_exhausted' }, { status: 409 });

  // The strongest evidence is a photo from the claimant's own camera roll
  // predating the sighting (DESIGN 12.4). Text alone still routes to a
  // person; the photo is optional.
  const evidenceUrl = evidenceDataUrl ? savePhoto(evidenceDataUrl) : null;

  await query(`UPDATE claims SET state = 'appealed', appeal_text = $2, appeal_evidence_url = $3 WHERE id = $1`, [
    claim.id,
    text,
    evidenceUrl,
  ]);

  return NextResponse.json({ ok: true });
}
