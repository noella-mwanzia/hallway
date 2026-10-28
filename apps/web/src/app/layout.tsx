import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { hallway } from '@/lib/hallway';
import { currentSession, isAdmin } from '@/lib/session';
import { signOut, switchWorkspace } from './auth-actions';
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
              <>
                <Link href="/runs">Runs</Link>
                <Link href="/runs/new">New run</Link>
                <Link href="/scenarios">Scenarios</Link>
                <Link href="/personas">Personas</Link>
                <Link href="/settings/api-keys">API keys</Link>
                <Link href="/settings/domains">Domains</Link>
                <Link href="/settings/usage">Usage</Link>
                <Link href="/settings/team">Team</Link>
                {isAdmin(s) ? <Link href="/admin">Admin</Link> : null}
              </>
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
              ) : (
                <span className="muted">{s.workspace.name}</span>
              )}
              <span className="muted">{s.user.email}</span>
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
