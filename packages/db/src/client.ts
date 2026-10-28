import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from './schema';

export type HallwayDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DbHandle {
  db: HallwayDb;
  kind: 'pglite' | 'postgres';
  migrate(): Promise<void>;
  close(): Promise<void>;
  /** PGlite only: the whole database as a gzipped tarball (HW-608 backups). */
  dump?(): Promise<Blob>;
}

export const DEFAULT_PGLITE_DIR = '.hallway/db';

/** The folder holding the SQL migrations, found from src/ or dist/. */
export function migrationsFolder(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(dir, 'drizzle', 'meta', '_journal.json'))) return join(dir, 'drizzle');
    dir = dirname(dir);
  }
  throw new Error('Could not find the drizzle migrations folder.');
}

/**
 * Local stand-in by default (decision 011): PGlite, in-process Postgres, in `.hallway/db`
 * (or in memory with `memory://`). Set DATABASE_URL to a postgres:// URL to use a hosted
 * Postgres such as Neon instead. Same schema and migrations either way.
 */
export async function openDb(
  opts: {
    url?: string;
    /** PGlite only: start from this `dump()` (into an empty folder). */ loadDataDir?: Blob;
  } = {},
): Promise<DbHandle> {
  const url = opts.url ?? process.env.DATABASE_URL ?? '';
  if (/^postgres(ql)?:\/\//.test(url)) {
    const sqlClient = postgres(url, { max: 5 });
    const db = drizzlePostgres(sqlClient, { schema }) as unknown as HallwayDb;
    return {
      db,
      kind: 'postgres',
      migrate: () => migratePostgres(db as never, { migrationsFolder: migrationsFolder() }),
      close: () => sqlClient.end(),
    };
  }
  const dataDir = url === '' ? DEFAULT_PGLITE_DIR : url;
  if (!dataDir.startsWith('memory://')) mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir, opts.loadDataDir ? { loadDataDir: opts.loadDataDir } : {});
  const db = drizzlePglite(client, { schema }) as unknown as HallwayDb;
  return {
    db,
    kind: 'pglite',
    migrate: () => migratePglite(db as never, { migrationsFolder: migrationsFolder() }),
    close: () => client.close(),
    dump: async () => (await client.dumpDataDir('gzip')) as Blob,
  };
}
