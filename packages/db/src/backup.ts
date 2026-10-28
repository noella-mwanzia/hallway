import { existsSync, readdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import type { DbHandle } from './client';
import { openDb } from './client';

/**
 * Backups (HW-608). Local PGlite: `backupTo` writes the whole database to one gzipped tarball and
 * `restoreFrom` brings it back into an empty folder. Hosted Postgres (Neon): use the provider's
 * point-in-time restore, or `pg_dump`/`pg_restore` (docs/guide/quick-start.md, "Backups").
 */
export async function backupTo(handle: DbHandle, file: string): Promise<number> {
  if (!handle.dump)
    throw new Error('backupTo works on the local PGlite database; for Postgres use pg_dump.');
  const blob = await handle.dump();
  const bytes = Buffer.from(await blob.arrayBuffer());
  await writeFile(file, bytes);
  return bytes.length;
}

export async function restoreFrom(file: string, dataDir: string): Promise<DbHandle> {
  if (/^postgres(ql)?:\/\//.test(dataDir))
    throw new Error('restoreFrom restores a PGlite backup; for Postgres use pg_restore.');
  if (!dataDir.startsWith('memory://') && existsSync(dataDir) && readdirSync(dataDir).length > 0)
    throw new Error(`${dataDir} isn't empty; restore into a new folder.`);
  const blob = new Blob([await readFile(file)]);
  return openDb({ url: dataDir, loadDataDir: blob });
}
