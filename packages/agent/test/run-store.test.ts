import { createServer, type Server } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Persona, RunConfig } from '@hallway/shared';
import { artifactStoreFromEnv } from '@hallway/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FakeModel } from '../src/model';
import { reply } from '../src/offline';
import { runPersonaToDir } from '../src/run-to-dir';
import { startDemoBuggy, type DemoBuggy } from './support/demo-buggy';

let app: DemoBuggy;
let s3: Server;
let endpoint = '';
const objects = new Map<string, Buffer>();
beforeAll(async () => {
  app = await startDemoBuggy();
  s3 = createServer((req, res) => {
    const key = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        objects.set(key, Buffer.concat(chunks));
        res.writeHead(200).end();
      });
    } else {
      const o = objects.get(key);
      res.writeHead(o ? 200 : 404).end(o);
    }
  });
  await new Promise<void>((r) => s3.listen(0, '127.0.0.1', r));
  endpoint = `http://127.0.0.1:${(s3.address() as AddressInfo).port}`;
}, 60_000);
afterAll(async () => {
  await app?.stop();
  await new Promise<void>((r) => s3.close(() => r()));
});

const persona = Persona.parse({
  id: 'careful-first-timer',
  name: 'Careful first-timer',
  summary: 'Reads everything.',
  personality: 'You read every word on the page before you click anything at all.',
  constraints: { viewport: { width: 1280, height: 800 } },
});

describe('the same run works with either store, chosen by env (HW-302)', () => {
  it.each([
    ['local', () => ({ ARTIFACTS_DIR: '' })],
    [
      'r2',
      () => ({
        ARTIFACT_STORE: 'r2',
        R2_ENDPOINT: endpoint,
        R2_BUCKET: 'hallway',
        R2_ACCESS_KEY_ID: 'id',
        R2_SECRET_ACCESS_KEY: 'secret',
      }),
    ],
  ])(
    '%s',
    async (kind, envFor) => {
      const env = envFor() as Record<string, string>;
      if (kind === 'local') env.ARTIFACTS_DIR = await mkdtemp(join(tmpdir(), 'hallway-store-'));
      const store = artifactStoreFromEnv(env);
      const model = new FakeModel([
        reply({ turn: 0 }, 'Let me look.', [{ name: 'screenshot', input: {} }]),
        reply({ turn: 1 }, 'Noted.', [
          {
            name: 'report_issue',
            input: {
              severity: 'nit',
              category: 'copy',
              title: 'Landing page says little',
              detail: 'One sentence about the product.',
              ref: null,
            },
          },
          { name: 'finish', input: { outcome: 'gave_up', reason: 'Seen enough.' } },
        ]),
      ]);
      const config = RunConfig.parse({
        url: `${app.url}/?clean=1`,
        goal: 'Look around',
        allowlist: [app.host],
      });
      const { result, artifactKeys } = await runPersonaToDir({
        config,
        persona,
        model,
        rootDir: await mkdtemp(join(tmpdir(), 'hallway-runs-')),
        runId: `store-${kind}`,
        store,
      });
      const prefix = `runs/store-${kind}/careful-first-timer`;
      expect(artifactKeys).toEqual({ trace: `${prefix}/trace.zip`, video: `${prefix}/video.webm` });
      const shotKey = result.steps.find((s) => s.tool === 'screenshot')?.screenshotKey;
      expect(shotKey).toBe(`${prefix}/screenshots/step-001-screenshot.png`);
      expect(result.issues[0]?.screenshotKey).toBe(`${prefix}/screenshots/step-002-issue.png`);
      for (const key of [
        shotKey!,
        result.issues[0]!.screenshotKey!,
        artifactKeys.trace!,
        artifactKeys.video!,
      ]) {
        const data = await store.get(key);
        expect(data?.length, key).toBeGreaterThan(100);
      }
      expect((await store.get(shotKey!))!.subarray(1, 4).toString()).toBe('PNG');
    },
    120_000,
  );
});
