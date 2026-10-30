'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Main navigation; the current section is marked with aria-current (styled as a filled pill). */
export default function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  const current = links
    .filter((l) => path === l.href || path.startsWith(`${l.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <>
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l === current ? 'page' : undefined}>
          {l.label}
        </Link>
      ))}
    </>
  );
}
