'use server';

import { revalidatePath } from 'next/cache';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export async function saveCaps(form: FormData): Promise<void> {
  const s = await requireSession();
  if (s.role !== 'owner') return;
  const monthly = Number(form.get('monthly'));
  const run = Number(form.get('run'));
  if (!(monthly > 0 && monthly <= 100_000 && run > 0 && run <= monthly)) return;
  await (await hallway()).repo.setCaps(s.workspace.id, { monthlyCapUsd: monthly, runCapUsd: run });
  revalidatePath('/settings/usage');
}
