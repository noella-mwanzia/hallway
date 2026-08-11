import { NextResponse } from 'next/server';
import { readJson, sessionUser, str, unauthorized } from '@/lib/api';

export async function POST(req: Request) {
  const user = await sessionUser();
  if (!user) return unauthorized();
  const workspace = str((await readJson(req)).workspace);
  if (!workspace)
    return NextResponse.json({ error: 'Workspace name is required.' }, { status: 400 });
  user.workspace = workspace;
  return NextResponse.json({ ok: true });
}
