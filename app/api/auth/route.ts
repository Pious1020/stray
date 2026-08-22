import { NextRequest, NextResponse } from 'next/server';
import { signIn, SESSION_COOKIE } from '@/lib/session';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Open registration, no .edu restriction — non-campus people should be able
 * to use Stray too (DESIGN 12.1). No password: signIn() creates the account
 * on first sight of an email.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  if (!email) {
    return NextResponse.json({ error: 'email required' }, { status: 400 });
  }

  const { user, token } = await signIn(email);
  const res = NextResponse.json({ user });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: ONE_YEAR_SECONDS,
    path: '/',
  });
  return res;
}
