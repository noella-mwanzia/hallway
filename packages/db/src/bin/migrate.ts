import { openDb } from '../client';

const h = await openDb();
await h.migrate();
console.log(
  `Migrated (${h.kind}${h.kind === 'pglite' ? `, ${process.env.DATABASE_URL || '.hallway/db'}` : ''}).`,
);
await h.close();
