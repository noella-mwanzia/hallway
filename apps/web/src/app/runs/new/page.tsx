import { listBuiltinPersonas } from '@hallway/agent';
import { hallway } from '@/lib/hallway';
import NewRunForm from './new-run-form';

export const dynamic = 'force-dynamic';

export default async function NewRunPage() {
  const { offline, repo } = await hallway();
  const personas = [...listBuiltinPersonas(), ...(await repo.listCustomPersonas())].map((p) => ({
    id: p.id,
    name: p.name,
    summary: p.summary,
    details: `${p.constraints.viewport.width}×${p.constraints.viewport.height} · ${p.constraints.inputMode.replace('_', ' ')} · ${p.constraints.network} · ${p.constraints.locale}`,
  }));
  return (
    <section>
      <h1>New run</h1>
      <NewRunForm personas={personas} offline={offline} />
    </section>
  );
}
