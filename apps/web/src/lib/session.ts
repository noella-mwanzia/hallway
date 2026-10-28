import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { SessionInfo } from '@hallway/db';
import { hallway } from './hallway';

export const SESSION_COOKIE = 'hallway_session';

/** The signed-in user and their current workspace, or undefined. */
export async function currentSession(): Promise<SessionInfo | undefined> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return undefined;
  const { accounts } = await hallway();
  return accounts.session(token);
}

/** For pages and actions: the session, or off to the sign-in page. */
export async function requireSession(): Promise<SessionInfo> {
  const s = await currentSession();
  if (!s) redirect('/login');
  return s;
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production' && process.env.HALLWAY_INSECURE_COOKIES !== '1',
    maxAge: 14 * 86_400,
  });
}

/** Hallway staff (HW-605 admin view): emails in HALLWAY_ADMIN_EMAILS, comma-separated. */
export function isAdmin(s: SessionInfo | undefined): boolean {
  if (!s) return false;
  const admins = (process.env.HALLWAY_ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(s.user.email.toLowerCase());
}

/** For admin pages: anyone else gets a 404, so the page's existence isn't revealed. */
export async function requireAdmin(): Promise<SessionInfo> {
  const s = await requireSession();
  if (!isAdmin(s)) notFound();
  return s;
}
