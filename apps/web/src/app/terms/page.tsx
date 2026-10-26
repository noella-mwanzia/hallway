import Link from 'next/link';

export const metadata = { title: 'Terms and acceptable use · Hallway' };

/** Terms of service and acceptable use (HW-608). Plain words; the owner reviews before launch. */
export default function TermsPage() {
  return (
    <article style={{ maxWidth: 720 }}>
      <h1>Terms and acceptable use</h1>
      <p className="muted">Draft for review before launch. Last updated 26 October 2026.</p>

      <h2>Only test sites you own or may test</h2>
      <p>
        Hallway sends automated browsers to the sites you give it. You may only point it at sites
        you own or have written permission to test. Hosted runs only visit domains your workspace
        has verified, and you must not try to get around that check.
      </p>

      <h2>Don&rsquo;t use Hallway to</h2>
      <ul>
        <li>load-test, scrape, or put heavy traffic on anyone&rsquo;s site;</li>
        <li>sign up for, buy, or post anything on a service that isn&rsquo;t yours;</li>
        <li>test against production accounts that hold real customers&rsquo; data or money;</li>
        <li>probe for security holes in sites you don&rsquo;t own;</li>
        <li>give personas credentials other than test accounts made for this purpose.</li>
      </ul>
      <p>We may suspend workspaces that break these rules.</p>

      <h2>What Hallway does and doesn&rsquo;t do</h2>
      <p>
        Personas are AI agents. Their reports can be wrong or incomplete, and they don&rsquo;t
        replace testing with real people. Hallway blocks other domains and payment pages and keeps
        your test credentials out of what the model sees (see the{' '}
        <a href="https://github.com/noella-mwanzia/hallway/blob/main/docs/guide/safety.md">
          safety model
        </a>
        ), but you are responsible for what you point it at.
      </p>

      <h2>Your data</h2>
      <p>
        Runs, screenshots, videos and traces belong to your workspace and are visible only to its
        members. Screens your personas visit are sent to the model provider to decide each step. Ask
        us and we&rsquo;ll delete your workspace and everything in it.
      </p>

      <h2>Costs</h2>
      <p>
        Live runs use model tokens. Your workspace&rsquo;s spending caps stop new runs when the
        month&rsquo;s cap is reached; you&rsquo;re responsible for the caps you set.
      </p>

      <p>
        <Link href="/">Back to Hallway</Link>
      </p>
    </article>
  );
}
