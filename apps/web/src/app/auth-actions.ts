'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AccountError } from '@hallway/db';
import { hallway } from '@/lib/hallway';
import { currentSession, requireSession, SESSION_COOKIE, setSessionCookie } from '@/lib/session';

export interface AuthState {
  error?: string;
}

const safeNext = (n: FormDataEntryValue | null) => {
  const s = String(n ?? '');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/runs';
};

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const { accounts } = await hallway();
  try {
    const { token } = await accounts.signUp({
      email: String(form.get('email') ?? ''),
      name: String(form.get('name') ?? ''),
      password: String(form.get('password') ?? ''),
      workspaceName: String(form.get('workspace') ?? ''),
    });
    await setSessionCookie(token);
  } catch (e) {
    return { error: e instanceof AccountError ? e.message : 'Could not create the account.' };
  }
  redirect(safeNext(form.get('next')));
}

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const { accounts } = await hallway();
  try {
    await setSessionCookie(
      await accounts.signIn(String(form.get('email') ?? ''), String(form.get('password') ?? '')),
    );
  } catch (e) {
    return { error: e instanceof AccountError ? e.message : 'Could not sign in.' };
  }
  redirect(safeNext(form.get('next')));
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await hallway()).accounts.signOut(token);
  jar.delete(SESSION_COOKIE);
  redirect('/login');
}

export async function switchWorkspace(form: FormData): Promise<void> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await (await hallway()).accounts.switchWorkspace(token, String(form.get('workspace')));
  redirect('/runs');
}

export interface InviteState {
  link?: string;
  error?: string;
}

export async function createInvite(_prev: InviteState, form: FormData): Promise<InviteState> {
  const s = await requireSession();
  if (s.role !== 'owner') return { error: 'Only workspace owners can invite.' };
  const email = String(form.get('email') ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return { error: 'Enter the teammate’s email address.' };
  const token = await (await hallway()).accounts.invite(s.workspace.id, email, s.user.id);
  // Shared by the owner (Hallway sends no email).
  return { link: `${process.env.HALLWAY_WEB_URL ?? 'http://localhost:3000'}/invite/${token}` };
}

export async function acceptInvite(form: FormData): Promise<void> {
  const s = await currentSession();
  const token = String(form.get('token'));
  if (!s) redirect(`/login?next=/invite/${token}`);
  const { accounts } = await hallway();
  const ws = await accounts.acceptInvite(token, s.user.id);
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (cookie) await accounts.switchWorkspace(cookie, ws);
  redirect('/runs');
}
