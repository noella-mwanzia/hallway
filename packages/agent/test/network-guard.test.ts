import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { request } from 'node:https';
import { connect, type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { NetworkBlockedError, takeNetworkViolations } from '@hallway/config/network-guard';
import { describe, expect, it } from 'vitest';

describe('network guard (Rule 1)', () => {
  it('blocks fetch to api.anthropic.com', async () => {
    await expect(fetch('https://api.anthropic.com/v1/messages')).rejects.toThrow(
      NetworkBlockedError,
    );
    // Consume the violation so this self-test can pass; any other test would fail here.
    expect(takeNetworkViolations()).toEqual(['https://api.anthropic.com/v1/messages']);
  });

  it('blocks raw https sockets too (SDKs, http clients)', async () => {
    const err = await new Promise<Error>((resolve) => {
      const r = request('https://api.anthropic.com/v1/messages', { method: 'POST' });
      r.on('error', resolve);
      r.end();
    });
    expect(err).toBeInstanceOf(NetworkBlockedError);
    expect(takeNetworkViolations()).toEqual(['api.anthropic.com']);
  });

  it.each([
    ['options object', () => connect({ host: '1.1.1.1', port: 443 })],
    ['port, host', () => connect(443, 'example.com')],
  ])('blocks net.connect(%s)', async (_name, open) => {
    const err = await new Promise<Error>((resolve) => open().on('error', resolve));
    expect(err).toBeInstanceOf(NetworkBlockedError);
    expect(takeNetworkViolations()).toHaveLength(1);
  });

  it('allows localhost', async () => {
    const server = createServer((_req, res) => res.end('hi'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as AddressInfo;
    try {
      expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('hi');
      expect(await (await fetch(`http://localhost:${port}/`)).text()).toBe('hi');
    } finally {
      server.close();
    }
    expect(takeNetworkViolations()).toEqual([]);
  });

  it('fails a test that tries, even when the test swallows the error', async () => {
    const config = fileURLToPath(new URL('./guard-fixture/vitest.config.ts', import.meta.url));
    const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));
    const run = promisify(execFile)(process.execPath, [vitest, 'run', '--config', config], {
      env: { ...process.env, CI: '1', NO_COLOR: '1' },
    });
    const result = await run.then(
      (r) => ({ code: 0, out: r.stdout + r.stderr }),
      (e: { code: number; stdout: string; stderr: string }) => ({
        code: e.code,
        out: e.stdout + e.stderr,
      }),
    );
    expect(result.code).not.toBe(0);
    expect(result.out).toMatch(/tried to reach the network/);
    expect(result.out).toMatch(/1 failed/);
  }, 30_000);
});
