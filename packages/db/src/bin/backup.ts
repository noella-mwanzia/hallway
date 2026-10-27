import { backupTo, restoreFrom } from '../backup';
import { openDb } from '../client';

// pnpm db:backup <file>             back up DATABASE_URL (a PGlite folder) to <file>
// pnpm db:backup --restore <file> <empty folder>
const args = process.argv.slice(2);
if (args[0] === '--restore') {
  const [, file, dir] = args;
  if (!file || !dir) throw new Error('Usage: pnpm db:backup --restore <file> <empty folder>');
  const h = await restoreFrom(file, dir);
  await h.migrate();
  await h.close();
  console.log(`Restored ${file} into ${dir}. Point DATABASE_URL at it.`);
} else {
  const file = args[0] ?? `hallway-backup-${new Date().toISOString().slice(0, 10)}.tar.gz`;
  const h = await openDb();
  const bytes = await backupTo(h, file);
  await h.close();
  console.log(`Backed up ${h.kind} database to ${file} (${(bytes / 1e6).toFixed(1)} MB).`);
}
