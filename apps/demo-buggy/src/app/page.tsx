import Link from 'next/link';

export default function Landing() {
  return (
    <section className="hero">
      <h1>Small tasks, done.</h1>
      <p>
        Tasklet keeps the little things from slipping. Write it down, give it a date, tick it off.
      </p>
      <div className="row">
        <Link href="/signup" className="btn">
          Get started, it&apos;s free
        </Link>
        <Link href="/login" className="btn secondary">
          I already have an account
        </Link>
      </div>
    </section>
  );
}
