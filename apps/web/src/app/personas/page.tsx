import { listBuiltinPersonas } from '@hallway/agent';

export const dynamic = 'force-dynamic';

export default function PersonasPage() {
  const personas = listBuiltinPersonas();
  return (
    <section>
      <h1>Personas</h1>
      <p className="muted">
        The built-in cast. Constraints are enforced by the browser, not just described.
      </p>
      <div className="grid">
        {personas.map((p) => (
          <article className="card" key={p.id} aria-label={p.name}>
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
          </article>
        ))}
      </div>
    </section>
  );
}
