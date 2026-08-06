import { activeBugs, requireUser } from '@/lib/server';
import OnboardingForm from './form';

export default async function OnboardingPage() {
  const user = await requireUser();
  const bugs = await activeBugs();
  // Planted bug "onboarding-settings-404": the link points at /setting, which doesn't exist.
  const settingsHref = bugs.has('onboarding-settings-404') ? '/setting' : '/settings';
  return (
    <section className="card">
      <h1>Welcome, {user.name}</h1>
      <p>One quick thing before you start: what should we call your workspace?</p>
      <OnboardingForm initial={user.workspace ?? ''} />
      <p className="hint">
        You can change notifications and your name any time in <a href={settingsHref}>Settings</a>.
      </p>
    </section>
  );
}
