import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { Persona, RunConfig } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeRedactor, runPersona } from '../src/agent';
import { FakeModel } from '../src/model';
import { startDemoBuggy, type DemoBuggy } from './support/demo-buggy';
import { latestSnapshot, refFor, reply } from './support/scripted';

const PASSWORD = 'tasklet-demo-1';
const persona = Persona.parse({
  id: 'careful-first-timer',
  name: 'Careful first-timer',
  summary: 'Reads everything.',
  personality: 'You read every word on the page before you click anything at all.',
  constraints: { viewport: { width: 1280, height: 800 } },
});

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

describe('test credentials (HW-105)', () => {
  it('logs in with fill_credential and the password never appears in the transcript, logs, steps or model requests', async () => {
    const config = RunConfig.parse({
      url: `${app.url}/login?clean=1`,
      goal: 'Log in and open your dashboard.',
      allowlist: [app.host],
      credentials: [
        { field: 'email', value: 'demo@tasklet.test', secret: false },
        { field: 'password', value: PASSWORD },
      ],
    });
    const model = new FakeModel((ctx) => {
      const snap = latestSnapshot(ctx.request.messages);
      if (/URL: .*\/dashboard/.test(snap)) {
        // A careless model that echoes the password it can't see: the redactor must still catch it.
        return reply(ctx, `In! (my password was ${PASSWORD}?)`, [
          { name: 'finish', input: { outcome: 'succeeded', reason: 'Logged in.' } },
        ]);
      }
      return reply(ctx, 'Log in with the stored account.', [
        {
          name: 'fill_credential',
          input: { ref: refFor(snap, 'textbox', 'Email'), field: 'email' },
        },
        {
          name: 'fill_credential',
          input: { ref: refFor(snap, 'textbox', 'Password'), field: 'password' },
        },
        { name: 'click', input: { ref: refFor(snap, 'button', 'Log in'), text: null } },
        { name: 'snapshot', input: {} },
      ]);
    });
    const logs: string[] = [];
    const result = await runPersona({
      config,
      persona,
      model,
      observer: { onLog: (l) => void logs.push(l) },
    });

    expect(result.outcome.status).toBe('succeeded');
    expect(result.steps.map((s) => s.tool)).toContain('fill_credential');
    const everything = JSON.stringify({ result, logs });
    expect(everything).not.toContain(PASSWORD);
    // What the model was sent: the tool definitions, prompts and results. The value never goes out.
    const sent = JSON.stringify(model.calls);
    expect(sent).not.toContain(PASSWORD);
    expect(sent).toContain('fill_credential');
    expect(sent).toContain('email, password'); // field names are offered, values are not
    expect(JSON.stringify(result.transcript)).toContain('[redacted:password]');
  }, 90_000);

  it('can start signed in from a storageState file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hallway-state-'));
    const statePath = join(dir, 'state.json');
    const browser = await chromium.launch();
    const ctx = await browser.newContext();
    const r = await ctx.request.post(`${app.url}/api/login`, {
      data: { email: 'demo@tasklet.test', password: PASSWORD },
    });
    expect(r.ok()).toBe(true);
    await ctx.storageState({ path: statePath });
    await browser.close();
    expect(await readFile(statePath, 'utf8')).toContain('tasklet_session');

    const config = RunConfig.parse({
      url: `${app.url}/dashboard`,
      goal: 'Look at your tasks.',
      allowlist: [app.host],
      storageState: statePath,
    });
    const model = new FakeModel((ctx2) =>
      reply(ctx2, 'I can see my tasks.', [
        { name: 'finish', input: { outcome: 'succeeded', reason: 'Saw my tasks.' } },
      ]),
    );
    const result = await runPersona({ config, persona, model });
    expect(result.outcome.status).toBe('succeeded');
    expect(result.steps[0]?.url).toMatch(/\/dashboard$/); // not bounced to /login
    expect(JSON.stringify(model.calls[0]?.messages)).toContain('Water the plants');
  }, 90_000);

  it('redactor replaces only secret values, longest first', () => {
    const r = makeRedactor([
      { field: 'email', value: 'demo@tasklet.test', secret: false },
      { field: 'password', value: 'abc', secret: true },
      { field: 'pin', value: 'abc123', secret: true },
    ]);
    expect(r('demo@tasklet.test typed abc123 and abc')).toBe(
      'demo@tasklet.test typed [redacted:pin] and [redacted:password]',
    );
  });
});
