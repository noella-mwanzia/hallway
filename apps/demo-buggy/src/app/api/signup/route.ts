import { NextResponse } from 'next/server';
import { readJson, str, withSession } from '@/lib/api';
import { createSession, passwordProblems, store } from '@/lib/store';

export async function POST(req: Request) {
  const body = await readJson(req);
  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!name) return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  if (store.users.has(email)) {
    return NextResponse.json(
      { error: 'An account with that email already exists. Log in instead.' },
      { status: 400 },
    );
  }
  const problems = passwordProblems(password);
  if (problems.length > 0) {
    return NextResponse.json(
      { error: `Password needs ${problems.join(' and ')}.`, problems },
      { status: 400 },
    );
  }
  store.users.set(email, { email, name, password, workspace: null, emailNotifications: true });
  return withSession(NextResponse.json({ ok: true }), createSession(email));
}
