import { createServer, type Server } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  ArtifactKeyError,
  artifactStoreFromEnv,
  LocalFsArtifactStore,
  R2ArtifactStore,
  type ArtifactStore,
} from '../src';

/** A minimal S3-compatible server on localhost: PUT and GET objects, checks requests are SigV4-signed. */
let s3: Server;
let endpoint = '';
const objects = new Map<string, Buffer>();
const seenAuth: string[] = [];
beforeAll(async () => {
  s3 = createServer((req, res) => {
    const auth =
      req.headers.authorization ??
      new URL(req.url ?? '/', 'http://x').searchParams.get('X-Amz-Signature') ??
      '';
    seenAuth.push(String(auth));
    if (!auth) {
      res.writeHead(403).end();
      return;
    }
    const key = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        objects.set(key, Buffer.concat(chunks));
        res.writeHead(200).end();
      });
      return;
    }
    const obj = objects.get(key);
    if (!obj) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200).end(obj);
  });
  await new Promise<void>((r) => s3.listen(0, '127.0.0.1', r));
  endpoint = `http://127.0.0.1:${(s3.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => s3.close(() => r())));

async function roundTrip(store: ArtifactStore) {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  await store.put('runs/r1/p1/screenshots/step-001.png', png, 'image/png');
  expect(await store.get('runs/r1/p1/screenshots/step-001.png')).toEqual(png);
  expect(await store.get('runs/r1/p1/missing.png')).toBeUndefined();
  return store.signedUrl('runs/r1/p1/screenshots/step-001.png', 60);
}

describe('artifact stores: the same run works with either, chosen by env', () => {
  it('local filesystem (default)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hallway-art-'));
    const store = artifactStoreFromEnv({ ARTIFACTS_DIR: dir, ARTIFACT_SIGNING_SECRET: 's3cret' });
    expect(store.kind).toBe('local');
    const url = new URL(await roundTrip(store));
    expect(url.pathname).toBe('/api/artifacts/runs/r1/p1/screenshots/step-001.png');
    const local = store as LocalFsArtifactStore;
    const key = url.pathname.replace('/api/artifacts/', '');
    const exp = Number(url.searchParams.get('exp'));
    expect(local.verify(key, exp, url.searchParams.get('sig')!)).toBe(true);
    expect(local.verify('runs/r1/p1/other.png', exp, url.searchParams.get('sig')!)).toBe(false);
    expect(local.verify(key, exp, url.searchParams.get('sig')!, exp + 1)).toBe(false); // expired
  });

  it('without a signing secret, production never signs with the public development value', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hallway-art-'));
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000); // same expiry each time
    onTestFinished(() => now.mockRestore());
    const sigOf = async (env: Record<string, string>) =>
      new URL(
        await artifactStoreFromEnv({ ARTIFACTS_DIR: dir, ...env }).signedUrl('k', 60),
      ).searchParams.get('sig');
    const dev = await sigOf({});
    expect(await sigOf({ ARTIFACT_SIGNING_SECRET: 'hallway-local-dev-secret' })).toBe(dev);
    const prod = await sigOf({ NODE_ENV: 'production' });
    expect(prod).not.toBe(dev);
    expect(await sigOf({ NODE_ENV: 'production' })).toBe(prod); // stable within the process
  });

  it('R2 (S3 API) against a local S3-compatible server', async () => {
    const store = artifactStoreFromEnv({
      ARTIFACT_STORE: 'r2',
      R2_ENDPOINT: endpoint,
      R2_BUCKET: 'hallway',
      R2_ACCESS_KEY_ID: 'test-id',
      R2_SECRET_ACCESS_KEY: 'test-secret',
    });
    expect(store.kind).toBe('r2');
    const url = new URL(await roundTrip(store));
    expect(url.pathname).toBe('/hallway/runs/r1/p1/screenshots/step-001.png');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(seenAuth.some((a) => a.startsWith('AWS4-HMAC-SHA256 Credential=test-id/'))).toBe(true);
    // The presigned URL really fetches the object.
    expect(Buffer.from(await (await fetch(url)).arrayBuffer())[1]).toBe(0x50);
  });

  it('R2 config is checked; keys cannot escape their root', async () => {
    expect(() => artifactStoreFromEnv({ ARTIFACT_STORE: 'r2' })).toThrow(
      /R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY/,
    );
    expect(
      () => new R2ArtifactStore({ bucket: 'b', accessKeyId: 'a', secretAccessKey: 's' }),
    ).toThrow(/R2_ACCOUNT_ID/);
    const store = new LocalFsArtifactStore(await mkdtemp(join(tmpdir(), 'hallway-art-')), 'x');
    for (const bad of ['../etc/passwd', '/abs', 'a/../../b', 'a//b', '']) {
      await expect(store.put(bad, Buffer.from('x'), 'text/plain')).rejects.toThrow(
        ArtifactKeyError,
      );
    }
  });
});
