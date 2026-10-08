import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import ThemeToggle from './theme-toggle';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hallway',
  description: 'Hallway testing, without the hallway.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/runs" className="brand">
            Hallway
          </Link>
          <nav aria-label="Main">
            <Link href="/runs">Runs</Link>
            <Link href="/runs/new">New run</Link>
            <Link href="/scenarios">Scenarios</Link>
            <Link href="/personas">Personas</Link>
            <Link href="/settings/api-keys">API keys</Link>
          </nav>
          <ThemeToggle />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
