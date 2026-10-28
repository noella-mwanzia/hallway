import { hallway } from '@/lib/hallway';
import { fmtDate } from '@/lib/format';
import { revokeKey } from './actions';
import CreateKey from './create-key';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ApiKeysPage() {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const keys = await repo.listApiKeys(workspace.id);
  return (
    <section>
      <h1>API keys</h1>
      <p className="muted">
        For the CLI (<code>HALLWAY_API_KEY</code>) and the GitHub Action. Keys are stored hashed.
      </p>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Key</th>
            <th>Created</th>
            <th>Last used</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k.id}>
              <td>{k.name}</td>
              <td>
                <code>{k.prefix}…</code>
              </td>
              <td>{fmtDate(k.createdAt)}</td>
              <td>{fmtDate(k.lastUsedAt)}</td>
              <td>
                {k.revokedAt ? (
                  <span className="muted">revoked</span>
                ) : (
                  <form action={revokeKey}>
                    <input type="hidden" name="id" value={k.id} />
                    <button className="btn secondary" type="submit">
                      Revoke
                    </button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>New key</h2>
      <CreateKey />
    </section>
  );
}
