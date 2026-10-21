'use server';

import { revalidatePath } from 'next/cache';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export interface CreateKeyState {
  key?: string;
  error?: string;
}

export async function createKey(_prev: CreateKeyState, form: FormData): Promise<CreateKeyState> {
  const name = String(form.get('name') ?? '').trim();
  if (!name) return { error: 'Give the key a name, e.g. "GitHub Actions".' };
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const { key } = await repo.createApiKey(name, workspace.id);
  revalidatePath('/settings/api-keys');
  return { key };
}

export async function revokeKey(form: FormData): Promise<void> {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  await repo.revokeApiKey(String(form.get('id')), workspace.id);
  revalidatePath('/settings/api-keys');
}
