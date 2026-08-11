import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, userForSession, type User } from './store';

export async function sessionUser(): Promise<User | undefined> {
  return userForSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export function unauthorized() {
  return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function withSession(res: NextResponse, sessionId: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, sessionId, { path: '/', httpOnly: true, sameSite: 'lax' });
  return res;
}
