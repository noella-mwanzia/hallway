import Link from 'next/link';
import { listBuiltinPersonas } from '@hallway/agent';
import type { Persona } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

function Card({ p, children }: { p: Persona; children?: React.ReactNode }) {
  return (
    <article className="card" aria-label={p.name}>
      <strong>{p.name}</strong>
      <div className="muted" style={{ fontSize: '0.85rem' }}>
        {p.id}
      </div>
      <p>{p.summary}</p>
      <div className="muted" style={{ fontSize: '0.85rem' }}>
        {p.constraints.viewport.width}×{p.constraints.viewport.height} ·{' '}
        {p.constraints.inputMode.replace('_', ' ')} · {p.constraints.network} ·{' '}
        {p.constraints.locale}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        {children}
      </div>
    </article>
  );
}

export default async function PersonasPage() {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const builtins = listBuiltinPersonas();
  const custom = await repo.listCustomPersonas(workspace.id);
  return (
    <section>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>Personas</h1>
        <Link className="btn" href="/personas/new">
          New persona
        </Link>
      </div>
      <p className="muted">Constraints are enforced by the browser, not just described.</p>
      <h2>Built-in</h2>
      <div className="grid">
        {builtins.map((p) => (
          <Card key={p.id} p={p}>
            <Link href={`/personas/new?from=${p.id}`}>Copy and edit</Link>
          </Card>
        ))}
      </div>
      <h2>Custom ({custom.length})</h2>
      {custom.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <div className="grid">
          {custom.map((p) => (
            <Card key={p.id} p={p}>
              <Link href={`/personas/${p.id}/edit`}>Edit</Link>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
