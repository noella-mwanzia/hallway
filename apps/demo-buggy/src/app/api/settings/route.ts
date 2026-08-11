import { NextResponse } from 'next/server';
import { readJson, sessionUser, str, unauthorized } from '@/lib/api';

export async function GET() {
  const user = await sessionUser();
  if (!user) return unauthorized();
  return NextResponse.json({ name: user.name, emailNotifications: user.emailNotifications });
}

export async function POST(req: Request) {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const body = await readJson(req);
  const name = str(body.name);
  if (!name) return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
  user.name = name;
  user.emailNotifications = body.emailNotifications === true;
  return NextResponse.json({ ok: true });
}
