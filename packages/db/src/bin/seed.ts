import { openDb } from '../client';
import { Repo } from '../repo';
import { seedExample } from '../seed';

const h = await openDb();
await h.migrate();
const id = await seedExample(new Repo(h.db));
console.log(`Seeded example run ${id} (${h.kind}).`);
await h.close();
