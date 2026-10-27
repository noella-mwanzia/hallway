import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  Accounts,
  backupTo,
  EXAMPLE_RUN_ID,
  MAX_FAILED_SIGN_INS,
  openDb,
  Repo,
  restoreFrom,
  seedExample,
  type DbHandle,
} from '../src';

let h: DbHandle;
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
});
afterEach(() => h.close());

describe('launch checks (HW-608)', () => {
  it('sign-in is throttled per email after repeated wrong passwords', async () => {
    const accounts = new Accounts(h.db);
    await accounts.signUp({ email: 'a@example.com', name: 'A', password: 'long-enough-password' });
    for (let i = 0; i < MAX_FAILED_SIGN_INS; i++)
      await expect(accounts.signIn('a@example.com', 'wrong-password')).rejects.toThrow(
        'Wrong email or password.',
      );
    // Even the right password is refused until the window ends, with a clear message.
    await expect(accounts.signIn('A@example.com ', 'long-enough-password')).rejects.toThrow(
      /Too many wrong passwords for this email\. Try again in 1[45] minutes\./,
    );
    // Other emails aren't affected.
    await accounts.signUp({ email: 'b@example.com', name: 'B', password: 'long-enough-password' });
    await expect(accounts.signIn('b@example.com', 'long-enough-password')).resolves.toBeTruthy();
  }, 120_000);

  it('a successful sign-in resets the count', async () => {
    const accounts = new Accounts(h.db);
    await accounts.signUp({ email: 'c@example.com', name: 'C', password: 'long-enough-password' });
    for (let i = 0; i < MAX_FAILED_SIGN_INS - 1; i++)
      await accounts.signIn('c@example.com', 'nope-nope-nope').catch(() => undefined);
    await accounts.signIn('c@example.com', 'long-enough-password');
    await expect(accounts.signIn('c@example.com', 'nope-nope-nope')).rejects.toThrow(
      'Wrong email or password.',
    );
  }, 120_000);

  it('backup and restore: a backup brings back every run, account and session', async () => {
    const repo = new Repo(h.db);
    await seedExample(repo);
    const accounts = new Accounts(h.db);
    await accounts.signUp({ email: 'd@example.com', name: 'D', password: 'long-enough-password' });
    const token = await accounts.signIn('d@example.com', 'long-enough-password');
    const before = await repo.getRun(EXAMPLE_RUN_ID);

    const dir = await mkdtemp(join(tmpdir(), 'hallway-backup-'));
    const file = join(dir, 'backup.tar.gz');
    expect(await backupTo(h, file)).toBeGreaterThan(1000);
    const restored = await restoreFrom(file, join(dir, 'restored'));
    try {
      await restored.migrate(); // a no-op: already up to date
      const r2 = new Repo(restored.db);
      expect(await r2.getRun(EXAMPLE_RUN_ID)).toEqual(before);
      expect(await r2.issuesFor(EXAMPLE_RUN_ID)).toEqual(await repo.issuesFor(EXAMPLE_RUN_ID));
      expect((await new Accounts(restored.db).session(token))?.user.email).toBe('d@example.com');
      await expect(restoreFrom(file, join(dir, 'restored'))).rejects.toThrow(/isn't empty/);
    } finally {
      await restored.close();
    }
  }, 120_000);
});
