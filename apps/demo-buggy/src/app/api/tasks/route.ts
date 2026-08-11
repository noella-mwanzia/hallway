import { NextResponse } from 'next/server';
import { readJson, sessionUser, str, unauthorized } from '@/lib/api';
import { newTaskId, store } from '@/lib/store';

export async function GET() {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const tasks = [...store.tasks.values()]
    .filter((t) => t.owner === user.email)
    .sort((a, b) => a.due.localeCompare(b.due))
    .map(({ id, title, due }) => ({ id, title, due }));
  return NextResponse.json({ tasks });
}

export async function POST(req: Request) {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const body = await readJson(req);
  const title = str(body.title);
  const due = str(body.due);
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    return NextResponse.json({ error: 'Title and an ISO due date are required.' }, { status: 400 });
  }
  const id = newTaskId();
  store.tasks.set(id, { id, owner: user.email, title, due, createdAt: new Date().toISOString() });
  return NextResponse.json({ id }, { status: 201 });
}
