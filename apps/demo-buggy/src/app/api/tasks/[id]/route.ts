import { NextResponse } from 'next/server';
import { sessionUser, unauthorized } from '@/lib/api';
import { store } from '@/lib/store';

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const { id } = await ctx.params;
  const task = store.tasks.get(id);
  if (!task || task.owner !== user.email)
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  store.tasks.delete(id);
  return NextResponse.json({ ok: true });
}
