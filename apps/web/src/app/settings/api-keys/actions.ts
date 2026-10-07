'use server';

import { revalidatePath } from 'next/cache';
import { hallway } from '@/lib/hallway';

export interface CreateKeyState {
  key?: string;
  error?: string;
}

export async function createKey(_prev: CreateKeyState, form: FormData): Promise<CreateKeyState> {
  const name = String(form.get('name') ?? '').trim();
  if (!name) return { error: 'Give the key a name, e.g. "GitHub Actions".' };
  const { repo } = await hallway();
  const { key } = await repo.createApiKey(name);
  revalidatePath('/settings/api-keys');
  return { key };
}

export async function revokeKey(form: FormData): Promise<void> {
  const { repo } = await hallway();
  await repo.revokeApiKey(String(form.get('id')));
  revalidatePath('/settings/api-keys');
}
