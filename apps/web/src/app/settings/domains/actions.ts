'use server';

import { revalidatePath } from 'next/cache';
import { verifyDomain } from '@hallway/jobs';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export interface DomainState {
  message?: string;
  error?: string;
}

export async function addDomain(_prev: DomainState, form: FormData): Promise<DomainState> {
  const { workspace } = await requireSession();
  const domain = String(form.get('domain') ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain))
    return { error: 'Enter a domain like app.example.com.' };
  const { repo } = await hallway();
  await repo.addDomain(workspace.id, domain);
  revalidatePath('/settings/domains');
  return { message: `Added ${domain}. Add one of the proofs below, then press Verify.` };
}

export async function checkDomain(form: FormData): Promise<void> {
  const { workspace } = await requireSession();
  const { repo } = await hallway();
  await verifyDomain(repo, workspace.id, String(form.get('domain')));
  revalidatePath('/settings/domains');
}
