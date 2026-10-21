import Link from 'next/link';
import { listBuiltinPersonas } from '@hallway/agent';
import { hallway } from '@/lib/hallway';
import { runScenario } from './actions';
import ScenarioForm from './scenario-form';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ScenariosPage() {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const rows = await repo.listScenarios(workspace.id);
  const personas = [...listBuiltinPersonas(), ...(await repo.listCustomPersonas(workspace.id))].map(
    (p) => ({
      id: p.id,
      name: p.name,
    }),
  );
  return (
    <section>
      <h1>Scenarios</h1>
      <p className="muted">
        Saved runs you can repeat with one click, from the CLI (
        <code>hallway run --scenario &lt;name&gt;</code>) or from CI.
      </p>
      {rows.length === 0 ? <p className="muted">No scenarios yet.</p> : null}
      {rows.map((r) => (
        <article key={r.name} className="card" style={{ marginTop: 10 }} aria-label={r.name}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <strong>{r.name}</strong> <span className="muted">· {r.spec.goal}</span>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                {r.spec.url} · {r.spec.personas.join(', ')}
                {r.baselineRunId ? (
                  <>
                    {' '}
                    · baseline <Link href={`/runs/${r.baselineRunId}`}>{r.baselineRunId}</Link>
                  </>
                ) : null}
              </div>
            </div>
            <form action={runScenario} className="row">
              <input type="hidden" name="name" value={r.name} />
              {r.spec.url.includes('{{preview_url}}') ? (
                <input
                  name="preview_url"
                  placeholder="preview URL"
                  required
                  aria-label={`Preview URL for ${r.name}`}
                />
              ) : null}
              <button className="btn" type="submit">
                Run now
              </button>
            </form>
          </div>
        </article>
      ))}
      <h2>New scenario</h2>
      <ScenarioForm personas={personas} />
    </section>
  );
}
