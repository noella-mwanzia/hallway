import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { hallway } from '@/lib/hallway';
import { currentSession, isAdmin } from '@/lib/session';
import { signOut, switchWorkspace } from './auth-actions';
import NavLinks from './nav-links';
import ThemeToggle from './theme-toggle';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hallway',
  description: 'Hallway testing, without the hallway.',
};
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const s = await currentSession();
  const workspaces = s ? await (await hallway()).accounts.workspacesOf(s.user.id) : [];
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href={s ? '/runs' : '/'} className="brand">
            Hallway
          </Link>
          <nav aria-label="Main">
            {s ? (
              <NavLinks
                links={[
                  { href: '/runs', label: 'Runs' },
                  { href: '/runs/new', label: 'New run' },
                  { href: '/scenarios', label: 'Scenarios' },
                  { href: '/personas', label: 'Personas' },
                  { href: '/settings/api-keys', label: 'API keys' },
                  { href: '/settings/domains', label: 'Domains' },
                  { href: '/settings/usage', label: 'Usage' },
                  { href: '/settings/team', label: 'Team' },
                  ...(isAdmin(s) ? [{ href: '/admin', label: 'Admin' }] : []),
                ]}
              />
            ) : null}
          </nav>
          {s ? (
            <div className="row">
              {workspaces.length > 1 ? (
                <form action={switchWorkspace} className="row">
                  <select name="workspace" aria-label="Workspace" defaultValue={s.workspace.id}>
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  <button className="btn secondary" type="submit">
                    Switch
                  </button>
                </form>
              ) : null}
              <span className="who" title={s.user.email}>
                <span className="avatar" aria-hidden="true">
                  {(s.user.name || s.user.email).slice(0, 1).toUpperCase()}
                </span>
                <span className="who-text">
                  <strong>{s.user.name || s.user.email}</strong>
                  <span className="muted">{s.workspace.name}</span>
                </span>
              </span>
              <form action={signOut}>
                <button className="btn secondary" type="submit">
                  Sign out
                </button>
              </form>
            </div>
          ) : (
            <div className="row">
              <Link href="/login">Sign in</Link>
              <Link href="/signup" className="btn">
                Sign up
              </Link>
            </div>
          )}
          <ThemeToggle />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
