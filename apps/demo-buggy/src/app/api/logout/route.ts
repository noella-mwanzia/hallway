import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, store } from '@/lib/store';

export async function POST(req: Request) {
  const jar = await cookies();
  const id = jar.get(SESSION_COOKIE)?.value;
  if (id) store.sessions.delete(id);
  const res = NextResponse.redirect(new URL('/', req.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
