import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BugsProvider } from '@/lib/bugs-context';
import { activeBugs, currentUser } from '@/lib/server';
import './globals.css';

export const metadata: Metadata = { title: 'Tasklet', description: 'Small tasks, done.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [bugs, user] = await Promise.all([activeBugs(), currentUser()]);
  return (
    <html lang="en">
      <body>
        <BugsProvider bugs={[...bugs]}>
          <header className="top">
            <Link href="/" className="brand">
              Tasklet
            </Link>
            <nav aria-label="Main">
              {user ? (
                <>
                  <Link href="/dashboard">Dashboard</Link>
                  <Link href="/settings">Settings</Link>
                  <form action="/api/logout" method="post">
                    <button className="btn secondary" type="submit">
                      Log out
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <Link href="/login">Log in</Link>
                  <Link href="/signup" className="btn">
                    Sign up
                  </Link>
                </>
              )}
            </nav>
          </header>
          <main>{children}</main>
        </BugsProvider>
      </body>
    </html>
  );
}
