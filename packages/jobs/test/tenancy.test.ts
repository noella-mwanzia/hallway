import { Accounts, openDb, Repo, type DbHandle } from '@hallway/db';
import { LocalFsArtifactStore } from '@hallway/storage';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RunConfig } from '@hallway/shared';
import { listBuiltinPersonas } from '@hallway/agent';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JobRunner, serveApi } from '../src';

let h: DbHandle;
let repo: Repo;
let accounts: Accounts;
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
  accounts = new Accounts(h.db);
});
afterEach(() => h.close());

async function workspaceWithRun(email: string, runId: string) {
  const a = await accounts.signUp({
    email,
    name: email.split('@')[0]!,
    password: 'long-enough-password',
  });
  const config = RunConfig.parse({
    url: 'http://localhost:4100/',
    goal: 'Sign up',
    allowlist: ['localhost:4100'],
  });
  await repo.createRun({
    id: runId,
    config,
    personas: [listBuiltinPersonas()[0]!],
    workspaceId: a.workspaceId,
  });
  await repo.saveScenario(
    {
      name: 'shared-name',
      url: 'http://localhost:4100/',
      goal: 'Sign up',
      personas: ['keyboard-only'],
    },
    a.workspaceId,
  );
  await repo.saveCustomPersona({ ...listBuiltinPersonas()[0]!, id: 'mine' }, a.workspaceId);
  return a;
}

describe('workspace isolation (HW-601)', () => {
  it('workspace B cannot read A’s runs, scenarios, personas or keys', async () => {
    const a = await workspaceWithRun('a@example.com', 'run-a');
    const b = await workspaceWithRun('b@example.com', 'run-b');
    expect(await repo.getRunIn(b.workspaceId, 'run-a')).toBeUndefined();
    expect((await repo.getRunIn(a.workspaceId, 'run-a'))?.run.id).toBe('run-a');
    expect((await repo.listRuns(50, b.workspaceId)).map((r) => r.id)).toEqual(['run-b']);
    // Same scenario name in both workspaces: separate rows.
    await repo.setScenarioBaseline('shared-name', 'run-a', a.workspaceId);
    expect((await repo.getScenario('shared-name', b.workspaceId))?.baselineRunId).toBeNull();
    expect(await repo.listCustomPersonas(b.workspaceId)).toHaveLength(1);
    await repo.deleteCustomPersona('mine', b.workspaceId);
    expect(await repo.getCustomPersona('mine', a.workspaceId)).toBeDefined();
    await repo.createApiKey('a-key', a.workspaceId);
    expect(await repo.listApiKeys(b.workspaceId)).toEqual([]);
  });

  it('the API only serves the key’s workspace (runs, issues via status/comparison)', async () => {
    const a = await workspaceWithRun('a@example.com', 'run-a');
    const b = await workspaceWithRun('b@example.com', 'run-b');
    const keyB = (await repo.createApiKey('b', b.workspaceId)).key;
    const api = await serveApi({
      repo,
      runner: new JobRunner(),
      store: new LocalFsArtifactStore(await mkdtemp(join(tmpdir(), 'ws-')), 's'),
    });
    const get = (p: string) =>
      fetch(`${api.url}/api/v1${p}`, { headers: { authorization: `Bearer ${keyB}` } });
    expect((await get('/runs/run-a')).status).toBe(404);
    expect((await get('/runs/run-a/comparison')).status).toBe(404);
    expect((await get('/runs/run-b')).status).toBe(200);
    void a;
    await api.close();
  });

  it('sessions, sign-in, invites and switching workspace', async () => {
    const a = await accounts.signUp({
      email: 'owner@example.com',
      name: 'Owner',
      password: 'long-enough-password',
    });
    expect((await accounts.session(a.token))?.workspace.id).toBe(a.workspaceId);
    await expect(accounts.signIn('owner@example.com', 'wrong-password!!')).rejects.toThrow(
      'Wrong email or password.',
    );
    await expect(
      accounts.signUp({ email: 'owner@example.com', name: 'X', password: 'long-enough-password' }),
    ).rejects.toThrow(/already exists/);
    const inviteToken = await accounts.invite(a.workspaceId, 'mate@example.com', a.userId);
    const m = await accounts.signUp({
      email: 'mate@example.com',
      name: 'Mate',
      password: 'long-enough-password',
    });
    const other = await accounts.signUp({
      email: 'other@example.com',
      name: 'Other',
      password: 'long-enough-password',
    });
    await expect(accounts.acceptInvite(inviteToken, other.userId)).rejects.toThrow(
      /different email/,
    );
    expect(await accounts.acceptInvite(inviteToken, m.userId)).toBe(a.workspaceId);
    await expect(accounts.acceptInvite(inviteToken, m.userId)).rejects.toThrow(
      /invalid, used or expired/,
    );
    await accounts.switchWorkspace(m.token, a.workspaceId);
    expect((await accounts.session(m.token))?.workspace.id).toBe(a.workspaceId);
    await expect(accounts.switchWorkspace(other.token, a.workspaceId)).rejects.toThrow(
      /Not a member/,
    );
    await accounts.signOut(m.token);
    expect(await accounts.session(m.token)).toBeUndefined();
    expect((await accounts.members(a.workspaceId)).map((x) => x.email).sort()).toEqual([
      'mate@example.com',
      'owner@example.com',
    ]);
  });
});
