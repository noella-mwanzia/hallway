import { requireUser } from '@/lib/server';
import SettingsForm from './form';

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <section className="card">
      <h1>Settings</h1>
      <SettingsForm initial={{ name: user.name, emailNotifications: user.emailNotifications }} />
    </section>
  );
}
