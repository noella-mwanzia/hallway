import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

const DOCS = 'https://github.com/noella-mwanzia/hallway/blob/main/docs/guide/README.md';

/** Signed in: straight to your runs. Signed out: the landing page (HW-607). */
export default async function Home() {
  if (await currentSession()) redirect('/runs');
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">Hallway testing, without the hallway.</h1>
        <p className="lede">
          Hallway sends a cast of AI personas through your web app in real browsers: on a phone, on
          slow 3G, keyboard only, in another language. Each one tries to get something done and
          tells you exactly where they got stuck, with a replay of the moment.
        </p>
        <div className="row">
          <Link className="btn" href="/signup">
            Create an account
          </Link>
          <a href={DOCS}>Read the guide</a>
        </div>
      </section>

      <figure className="demo">
        <video
          src="/landing/live-grid.webm"
          poster="/landing/live-grid.png"
          autoPlay
          muted
          loop
          playsInline
          aria-label="Recording of six personas using a demo to-do app at the same time, each in its own live tile"
        />
        <figcaption className="muted">
          Six personas working through a demo app at once. Every tile shows that persona&rsquo;s
          screen, what it just did and what it was thinking. (Recorded with Hallway&rsquo;s scripted
          stand-in personas.)
        </figcaption>
      </figure>

      <section aria-labelledby="how-title">
        <h2 id="how-title">What you get</h2>
        <div className="grid">
          <div className="card">
            <h3>Real people&rsquo;s constraints, enforced</h3>
            <p>
              A mobile persona gets a phone screen and touch. A keyboard-only persona can&rsquo;t
              click. A slow-connection persona waits like your users do.
            </p>
          </div>
          <div className="card">
            <h3>Every issue with a replay</h3>
            <p>
              Issues are merged across personas and ranked by severity, each with the video at that
              moment, the steps that led there and a Playwright trace.
            </p>
          </div>
          <div className="card">
            <h3>Only what&rsquo;s new, on every pull request</h3>
            <p>
              Save a scenario, set a baseline, and the GitHub Action comments the issues a pull
              request introduced. Nothing else.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="ba-title">
        <h2 id="ba-title">Before and after</h2>
        <p>
          The kind of problem nobody notices at a desk: on a phone, a wrong-password message is
          pushed off the edge of the screen, so the log-in button just seems to do nothing.
        </p>
        <div className="before-after">
          <figure>
            <img
              src="/landing/login-before.png"
              width={375}
              height={667}
              alt="A phone-sized log-in form after a wrong password. No error message is visible."
            />
            <figcaption>
              <strong>Before:</strong> the error is rendered off-screen.
            </figcaption>
          </figure>
          <figure>
            <img
              src="/landing/login-after.png"
              width={375}
              height={667}
              alt="The same form, now showing “Wrong email or password. Check both and try again.” above the fields."
            />
            <figcaption>
              <strong>After:</strong> the error is where you can see it.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="cta" aria-labelledby="cta-title">
        <h2 id="cta-title">Try it on your app</h2>
        <p>
          Verify your domain, describe a goal in plain words, and watch the cast work. Hallway never
          leaves your site, never pays for anything and never sees your passwords.
        </p>
        <Link className="btn" href="/signup">
          Create an account
        </Link>
      </section>

      <footer className="muted">
        <Link href="/terms">Terms and acceptable use</Link> · <a href={DOCS}>Guide</a> ·{' '}
        <Link href="/login">Sign in</Link>
      </footer>
    </div>
  );
}
