import { listBuiltinPersonas } from '@hallway/agent';
import PersonaEditor from '../persona-editor';

export const dynamic = 'force-dynamic';

export default async function NewPersonaPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const { from } = await searchParams;
  const base = listBuiltinPersonas().find((p) => p.id === from);
  return (
    <section>
      <h1>{base ? `New persona from ${base.name}` : 'New persona'}</h1>
      <PersonaEditor
        initial={
          base ? { ...base, id: `${base.id}-custom`, name: `${base.name} (custom)` } : undefined
        }
      />
    </section>
  );
}
