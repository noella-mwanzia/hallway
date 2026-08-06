import { NextResponse } from 'next/server';
import { readJson, str, withSession } from '@/lib/api';
import { createSession, store } from '@/lib/store';

export async function POST(req: Request) {
  const body = await readJson(req);
  const email = str(body.email).toLowerCase();
  const user = store.users.get(email);
  if (!user || user.password !== body.password) {
    return NextResponse.json({ error: 'Wrong email or password.' }, { status: 401 });
  }
  const next = user.workspace ? '/dashboard' : '/onboarding';
  return withSession(NextResponse.json({ ok: true, next }), createSession(email));
}
