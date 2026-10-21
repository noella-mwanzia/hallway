'use server';

import { redirect } from 'next/navigation';
import { listBuiltinPersonas } from '@hallway/agent';
import { Persona } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export interface SavePersonaState {
  errors?: string[];
}

/** Checks the profile against the shared schema again on the server, then stores it. */
export async function savePersona(
  _prev: SavePersonaState,
  form: FormData,
): Promise<SavePersonaState> {
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('profile') ?? ''));
  } catch {
    return { errors: ['The persona could not be read.'] };
  }
  const r = Persona.safeParse(raw);
  if (!r.success)
    return { errors: r.error.issues.map((i) => `${i.path.join('.') || 'persona'}: ${i.message}`) };
  if (listBuiltinPersonas().some((p) => p.id === r.data.id))
    return { errors: [`id: "${r.data.id}" is a built-in persona; pick another id.`] };
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  await repo.saveCustomPersona(r.data, workspace.id);
  redirect('/personas');
}

export async function deletePersona(form: FormData): Promise<void> {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  await repo.deleteCustomPersona(String(form.get('id')), workspace.id);
  redirect('/personas');
}
