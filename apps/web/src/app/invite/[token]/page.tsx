import Link from 'next/link';
import { currentSession } from '@/lib/session';
import { acceptInvite } from '../../auth-actions';

export const dynamic = 'force-dynamic';

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await currentSession();
  return (
    <section>
      <h1>Join a workspace</h1>
      {s ? (
        <form action={acceptInvite}>
          <input type="hidden" name="token" value={token} />
          <p>
            Signed in as <strong>{s.user.email}</strong>.
          </p>
          <button className="btn" type="submit">
            Accept the invite
          </button>
        </form>
      ) : (
        <p>
          <Link href={`/signup?next=/invite/${token}`}>Create an account</Link> or{' '}
          <Link href={`/login?next=/invite/${token}`}>sign in</Link> with the invited email first.
        </p>
      )}
    </section>
  );
}
