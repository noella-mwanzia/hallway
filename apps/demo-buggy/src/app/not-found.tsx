import Link from 'next/link';

export default function NotFound() {
  return (
    <section>
      <h1>404: page not found</h1>
      <p>We couldn&apos;t find that page.</p>
      <Link href="/">Back to the start</Link>
    </section>
  );
}
