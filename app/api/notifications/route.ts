import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { query } from '@/lib/db';

interface NotificationRow {
  id: string;
  kind: string;
  item_id: string | null;
  report_id: string | null;
  strength: number | null;
  body: string;
  read: boolean;
  created_at: string;
}

/**
 * Newest first. Strong matches render immediately and prominently; weak
 * ('digest') hits are collapsed into a single group rather than one alert
 * each — three false alarms and the channel is filtered forever, and then
 * there is no way to reach a loser who has stopped actively looking
 * (DESIGN 15.3).
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const rows = await query<NotificationRow>(
    `SELECT id, kind, item_id, report_id, strength, body, read, created_at
     FROM notifications WHERE user_id = $1 ORDER BY created_at DESC`,
    [user.id],
  );

  const digest = rows.filter((r) => r.kind === 'digest');
  const notifications = rows.filter((r) => r.kind !== 'digest');

  return NextResponse.json({
    notifications,
    digest: digest.length ? { count: digest.length, items: digest } : null,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const ids: string[] | undefined = Array.isArray(body?.ids) ? body.ids : undefined;

  if (ids?.length) {
    await query(`UPDATE notifications SET read = TRUE WHERE user_id = $1 AND id = ANY($2)`, [
      user.id,
      ids,
    ]);
  } else {
    // No ids given: mark everything read, the common "opened the list" case.
    await query(`UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE`, [
      user.id,
    ]);
  }

  return NextResponse.json({ ok: true });
}
