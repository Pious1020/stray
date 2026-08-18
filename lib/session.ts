/**
 * Minimal email-based session. Open registration — no .edu restriction, since
 * people outside the campus should be able to use this (DESIGN 12.1).
 *
 * There is no password. For a campus pilot the cost of an email-only session
 * is a stranger reading someone's lost report; the things that actually matter
 * are gated behind the ownership check, not behind the login. Replace with a
 * real provider before anything sensitive depends on identity.
 */
import { cookies } from 'next/headers';
import { id, one, query } from './db';

export const SESSION_COOKIE = 'stray_session';
export const FINDER_COOKIE = 'stray_finder';

export interface User {
  id: string;
  email: string;
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return one<User>(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1`,
    [token],
  );
}

export async function signIn(email: string): Promise<{ user: User; token: string }> {
  const normalized = email.trim().toLowerCase();
  let user = await one<User>(`SELECT id, email FROM users WHERE email = $1`, [normalized]);
  if (!user) {
    const uid = id('usr');
    await query(`INSERT INTO users (id, email) VALUES ($1, $2)`, [uid, normalized]);
    user = { id: uid, email: normalized };
  }
  const token = id('ses');
  await query(`INSERT INTO sessions (token, user_id) VALUES ($1, $2)`, [token, user.id]);
  return { user, token };
}

/** Anonymous finder identity. Never required, never asked for. */
export async function finderToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(FINDER_COOKIE)?.value ?? null;
}
