import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';
import { checkDomain } from './actions';
import AddDomain from './add-domain';

export const dynamic = 'force-dynamic';

export default async function DomainsPage() {
  const { workspace } = await requireSession();
  const rows = await (await hallway()).repo.listDomains(workspace.id);
  return (
    <section>
      <h1>Domains</h1>
      <p className="muted">
        Personas only visit domains your workspace has proven it controls (and their subdomains).
        Only test sites you own or have permission to test.
      </p>
      {rows.map((d) => (
        <article key={d.domain} className="card" style={{ marginTop: 10 }} aria-label={d.domain}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{d.domain}</strong>
            {d.verifiedAt ? (
              <span className="badge s-succeeded">verified ({d.method})</span>
            ) : (
              <form action={checkDomain}>
                <input type="hidden" name="domain" value={d.domain} />
                <button className="btn" type="submit">
                  Verify
                </button>
              </form>
            )}
          </div>
          {d.verifiedAt ? null : (
            <div className="muted" style={{ fontSize: '0.9rem' }}>
              <p>Any one of these proves it:</p>
              <ul>
                <li>
                  DNS: a TXT record on <code>_hallway.{d.domain}</code> with value{' '}
                  <code>{d.token}</code>
                </li>
                <li>
                  A file at <code>https://{d.domain}/.well-known/hallway-verify.txt</code>{' '}
                  containing <code>{d.token}</code>
                </li>
                <li>
                  A tag on <code>https://{d.domain}/</code>:{' '}
                  <code>
                    &lt;meta name=&quot;hallway-verification&quot; content=&quot;{d.token}&quot;&gt;
                  </code>
                </li>
              </ul>
            </div>
          )}
        </article>
      ))}
      <h2>Add a domain</h2>
      <AddDomain />
    </section>
  );
}
