import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { one, query } from '@/lib/db';
import { currentUser, SESSION_COOKIE, signIn } from '@/lib/session';

const ANON_REPORT_COOKIE = 'stray_anon_report';

interface ReportOwner {
  user_id: string | null;
  anon_token: string | null;
}

type RouteContext = { params: Promise<{ id: string }> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function booleanValue(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'on', 'yes'].includes(value.toLowerCase());
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const value: unknown = await request.json();
    return isRecord(value) ? value : {};
  }

  const form = await request.formData();
  return Object.fromEntries(form.entries()) as Record<string, unknown>;
}

function redirectPath(value: string | undefined): string | null {
  return value?.startsWith('/search/') ? value : null;
}

export async function POST(request: Request, { params }: RouteContext) {
  const { id: reportId } = await params;
  let body: Record<string, unknown>;
  try {
    body = await readBody(request);
  } catch {
    return NextResponse.json({ error: true }, { status: 400 });
  }

  const report = await one<ReportOwner>(
    `SELECT user_id, anon_token FROM lost_reports WHERE id = $1`,
    [reportId],
  );
  if (!report) return NextResponse.json({ error: true }, { status: 404 });

  const user = await currentUser();
  const jar = await cookies();
  const anonToken = jar.get(ANON_REPORT_COOKIE)?.value;
  const returnTo = redirectPath(stringValue(body.returnTo));

  if (report.user_id) {
    if (report.user_id !== user?.id) return NextResponse.json({ error: true }, { status: 404 });
  } else if (!anonToken || anonToken !== report.anon_token) {
    return NextResponse.json({ error: true }, { status: 404 });
  }

  let sessionToken: string | null = null;
  let attachedUserId = user?.id ?? null;
  try {
    if (!report.user_id && !user) {
      const email = stringValue(body.email);
      if (!email) return NextResponse.json({ error: true }, { status: 400 });
      const signedIn = await signIn(email);
      attachedUserId = signedIn.user.id;
      sessionToken = signedIn.token;
      await query(
        `UPDATE lost_reports SET user_id = $1 WHERE id = $2 AND user_id IS NULL`,
        [attachedUserId, reportId],
      );
    } else if (!report.user_id && attachedUserId) {
      await query(
        `UPDATE lost_reports SET user_id = $1 WHERE id = $2 AND user_id IS NULL`,
        [attachedUserId, reportId],
      );
    }

    const notifyEmail = booleanValue(body.notify_email ?? body.notifyEmail);
    const notifyPush = booleanValue(body.notify_push ?? body.notifyPush);
    await query(
      `UPDATE lost_reports
       SET notify_email = $1, notify_push = $2
       WHERE id = $3`,
      [notifyEmail, notifyPush, reportId],
    );

    const response = returnTo
      ? NextResponse.redirect(new URL(returnTo, request.url), 303)
      : NextResponse.json({ ok: true, reportId });
    if (sessionToken) {
      response.cookies.set({
        name: SESSION_COOKIE,
        value: sessionToken,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return response;
  } catch (error) {
    console.error('[reports] notify failed:', error);
    return NextResponse.json({ error: true }, { status: 500 });
  }
}
