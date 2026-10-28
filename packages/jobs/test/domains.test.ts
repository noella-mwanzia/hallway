import { openDb, Repo, type DbHandle } from '@hallway/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  assertTargetsAllowed,
  coveredBy,
  DomainError,
  JobRunner,
  serveApi,
  verifyDomain,
} from '../src';

let h: DbHandle;
let repo: Repo;
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
});
afterEach(() => h.close());

const page = (body: string, ok = true) =>
  (async () => new Response(body, { status: ok ? 200 : 404 })) as unknown as typeof fetch;
const noDns = async () => {
  throw new Error('ENOTFOUND');
};

describe('domain verification (HW-602)', () => {
  it('verifies by DNS TXT, by file, or by meta tag, and not by anything else', async () => {
    const { token } = await repo.addDomain('default', 'acme.test');
    expect(
      await verifyDomain(repo, 'default', 'acme.test', {
        resolveTxt: async () => [['unrelated']],
        fetch: page('nope', false),
      }),
    ).toBeNull();
    expect(await repo.verifiedDomains('default')).toEqual([]);
    expect(
      await verifyDomain(repo, 'default', 'acme.test', {
        resolveTxt: async (n) => (n === '_hallway.acme.test' ? [[token]] : []),
        fetch: page('', false),
      }),
    ).toBe('dns');
    await repo.addDomain('default', 'files.test');
    const t2 = (await repo.listDomains('default')).find((d) => d.domain === 'files.test')!.token;
    expect(
      await verifyDomain(repo, 'default', 'files.test', {
        resolveTxt: noDns,
        fetch: (async (u: string) =>
          new Response(
            String(u).endsWith('hallway-verify.txt') ? `${t2}\n` : '',
          )) as unknown as typeof fetch,
      }),
    ).toBe('file');
    await repo.addDomain('default', 'meta.test');
    const t3 = (await repo.listDomains('default')).find((d) => d.domain === 'meta.test')!.token;
    expect(
      await verifyDomain(repo, 'default', 'meta.test', {
        resolveTxt: noDns,
        fetch: (async (u: string) =>
          new Response(
            String(u).endsWith('.txt')
              ? ''
              : `<html><head><meta name="hallway-verification" content="${t3}"></head></html>`,
          )) as unknown as typeof fetch,
      }),
    ).toBe('meta');
    expect((await repo.verifiedDomains('default')).sort()).toEqual([
      'acme.test',
      'files.test',
      'meta.test',
    ]);
  });

  it('a run must stay inside verified domains; localhost only for CLI runs', async () => {
    await repo.addDomain('default', 'acme.test');
    await repo.markDomainVerified('default', 'acme.test', 'dns');
    expect(coveredBy('app.acme.test:443', ['acme.test'])).toBe(true);
    expect(coveredBy('acme.test.evil.example', ['acme.test'])).toBe(false);
    await expect(
      assertTargetsAllowed(repo, 'default', {
        url: 'https://app.acme.test/',
        allowlist: ['app.acme.test', '*.cdn.acme.test'],
      }),
    ).resolves.toBeUndefined();
    await expect(
      assertTargetsAllowed(repo, 'default', {
        url: 'https://app.acme.test/',
        allowlist: ['evil.example'],
      }),
    ).rejects.toThrow(/Not a verified domain for this workspace: evil.example/);
    await expect(
      assertTargetsAllowed(repo, 'other-ws', { url: 'https://app.acme.test/', allowlist: [] }),
    ).rejects.toThrow(DomainError);
    await expect(
      assertTargetsAllowed(repo, 'default', {
        url: 'http://localhost:4100/',
        allowlist: ['localhost:4100'],
      }),
    ).rejects.toThrow(/only allowed for CLI runs/);
    await expect(
      assertTargetsAllowed(
        repo,
        'default',
        { url: 'http://localhost:4100/', allowlist: ['localhost:4100'] },
        { allowLocal: true },
      ),
    ).resolves.toBeUndefined();
  });

  it('the API refuses a run against an unverified domain (403), not just the UI', async () => {
    await repo.saveScenario({
      name: 'theirs',
      url: 'https://someone-else.example/',
      goal: 'Sign up',
      personas: ['keyboard-only'],
    });
    await repo.saveScenario({
      name: 'local',
      url: 'http://localhost:4100/',
      goal: 'Sign up',
      personas: ['keyboard-only'],
    });
    const key = (await repo.createApiKey('k')).key;
    const api = await serveApi({ repo, runner: new JobRunner() });
    const start = (name: string) =>
      fetch(`${api.url}/api/v1/scenarios/${name}/runs`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: '{}',
      });
    const r1 = await start('theirs');
    expect(r1.status).toBe(403);
    expect(((await r1.json()) as { error: string }).error).toMatch(/Not a verified domain/);
    expect((await start('local')).status).toBe(403); // the hosted API never runs against localhost
    expect(await repo.listRuns()).toEqual([]); // nothing was created
    await api.close();
  });
});
