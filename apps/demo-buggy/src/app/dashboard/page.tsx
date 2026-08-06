import { requireUser } from '@/lib/server';
import Dashboard from './dashboard';

export default async function DashboardPage() {
  const user = await requireUser();
  return <Dashboard workspace={user.workspace ?? 'My workspace'} />;
}
