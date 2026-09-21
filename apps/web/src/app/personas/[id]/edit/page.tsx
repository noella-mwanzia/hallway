import { notFound } from 'next/navigation';
import { hallway } from '@/lib/hallway';
import { deletePersona } from '../../actions';
import PersonaEditor from '../../persona-editor';

export const dynamic = 'force-dynamic';

export default async function EditPersonaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { repo } = await hallway();
  const p = await repo.getCustomPersona(id);
  if (!p) notFound();
  return (
    <section>
      <h1>Edit {p.name}</h1>
      <PersonaEditor initial={p} lockId />
      <form action={deletePersona} style={{ marginTop: 16 }}>
        <input type="hidden" name="id" value={p.id} />
        <button className="btn secondary" type="submit">
          Delete persona
        </button>
      </form>
    </section>
  );
}
