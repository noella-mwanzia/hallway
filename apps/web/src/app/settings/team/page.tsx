import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';
import InviteForm from './invite-form';

export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const s = await requireSession();
  const members = await (await hallway()).accounts.members(s.workspace.id);
  return (
    <section>
      <h1>Team · {s.workspace.name}</h1>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Role</th>
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}>
              <td>{m.name}</td>
              <td>{m.email}</td>
              <td>{m.role}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.role === 'owner' ? (
        <>
          <h2>Invite</h2>
          <InviteForm />
        </>
      ) : null}
    </section>
  );
}
