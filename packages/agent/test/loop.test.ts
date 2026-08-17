import { readFileSync } from 'node:fs';
import { Persona, RunConfig, type PersonaInput } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runPersona, type TurnInfo } from '../src/agent';
import { FakeModel } from '../src/model';
import { startDemoBuggy, type DemoBuggy } from './support/demo-buggy';
import { startFixtureServer, type FixtureServer } from './support/fixture-server';
import { happyPathScript, reply } from './support/scripted';

const personaInput: PersonaInput = {
  id: 'careful-first-timer',
  name: 'Careful first-timer',
  summary: 'Reads everything.',
  personality: 'You are new to apps like this and read every word before you click anything.',
  constraints: { viewport: { width: 1280, height: 800 } },
};
const persona = Persona.parse(personaInput);

describe('runPersona against demo-buggy (clean mode, scripted FakeModel)', () => {
  let app: DemoBuggy;
  beforeAll(async () => {
    app = await startDemoBuggy();
  }, 60_000);
  afterAll(() => app?.stop());

  it('completes the clean flow with outcome succeeded, add-only history and cache reads', async () => {
    const config = RunConfig.parse({
      url: `${app.url}/?clean=1`,
      goal: 'Sign up and create your first task.',
      allowlist: [app.host],
    });
    const model = new FakeModel(happyPathScript(`loop-${Date.now()}@tasklet.test`));
    const turns: TurnInfo[] = [];
    const result = await runPersona({
      config,
      persona,
      model,
      observer: { onTurn: (t) => void turns.push(t) },
    });

    expect(result.outcome).toEqual({
      status: 'succeeded',
      reason: 'Signed up and created the task "Buy milk".',
    });
    expect(result.steps[0]).toMatchObject({ idx: 0, tool: 'navigate' });
    expect(result.steps.at(-1)?.tool).toBe('finish');
    expect(result.steps.filter((s) => s.isError)).toEqual([]);
    expect(result.steps.map((s) => s.idx)).toEqual(result.steps.map((_, i) => i));
    // Prompt caching (simulated by FakeModel: a cache read only happens if the prompt is append-only).
    expect(turns.length).toBeGreaterThanOrEqual(5);
    expect(turns[0]!.cacheReadInputTokens).toBe(0);
    for (const t of turns.slice(1)) expect(t.cacheReadInputTokens).toBeGreaterThan(0);
    expect(result.usage.turns).toBe(turns.length);
    expect(result.usage.costUsd).toBeGreaterThan(0);
    // Every request had the same tools and system prompt, in the same order.
    const first = model.calls[0]!;
    for (const c of model.calls) {
      expect(c.system).toBe(first.system);
      expect(c.tools).toEqual(first.tools);
      expect(c.effort).toBe('medium');
      expect(c.model).toBe('claude-opus-5-5');
    }
  }, 90_000);
});

describe('limits end the run cleanly', () => {
  let server: FixtureServer;
  beforeAll(async () => {
    server = await startFixtureServer();
  });
  afterAll(() => server.close());

  const cfg = (limits: Record<string, number> = {}) =>
    RunConfig.parse({
      url: `${server.url}/tools`,
      goal: 'Look around.',
      allowlist: [server.host],
      limits,
    });
  const snapshotForever = () =>
    new FakeModel((ctx) => reply(ctx, 'Look again.', [{ name: 'snapshot', input: {} }]));

  it('max steps', async () => {
    const r = await runPersona({ config: cfg({ maxSteps: 3 }), persona, model: snapshotForever() });
    expect(r.outcome).toMatchObject({ status: 'blocked', blockedBy: 'max_steps' });
    expect(r.steps).toHaveLength(4); // the opening navigate + 3 agent steps
  }, 30_000);

  it('wall-clock timeout', async () => {
    const slow = new FakeModel(async (ctx) => {
      await new Promise((res) => setTimeout(res, 1_500));
      return reply(ctx, 'Hmm.', [{ name: 'snapshot', input: {} }]);
    });
    const t = Date.now();
    const r = await runPersona({ config: cfg({ maxWallClockMs: 1_000 }), persona, model: slow });
    expect(r.outcome).toMatchObject({ status: 'blocked', blockedBy: 'timeout' });
    expect(Date.now() - t).toBeLessThan(10_000);
  }, 30_000);

  it('dollar cap', async () => {
    const pricey = new FakeModel((ctx) => ({
      ...reply(ctx, 'Thinking a lot.', [{ name: 'snapshot', input: {} }]),
      usage: { output_tokens: 200_000 },
    }));
    const r = await runPersona({ config: cfg({ maxCostUsd: 2 }), persona, model: pricey });
    expect(r.outcome).toMatchObject({ status: 'blocked', blockedBy: 'budget' });
    expect(r.usage.costUsd).toBeGreaterThanOrEqual(2);
  }, 30_000);

  it('task budget', async () => {
    const wordy = new FakeModel((ctx) => ({
      ...reply(ctx, 'Words.', [{ name: 'snapshot', input: {} }]),
      usage: { output_tokens: 1_500 },
    }));
    const r = await runPersona({ config: cfg({ taskBudgetTokens: 1_000 }), persona, model: wordy });
    expect(r.outcome).toMatchObject({ status: 'blocked', blockedBy: 'task_budget' });
  }, 30_000);

  it('refusal stop reason', async () => {
    const fixture: unknown = JSON.parse(
      readFileSync(new URL('../fixtures/model/refusal.json', import.meta.url), 'utf8'),
    );
    const r = await runPersona({ config: cfg(), persona, model: FakeModel.fromFixture(fixture) });
    expect(r.outcome).toMatchObject({ status: 'blocked', blockedBy: 'refusal' });
  }, 30_000);

  it('max_tokens twice in a row', async () => {
    const cut = new FakeModel([
      { content: [{ type: 'text', text: 'I was thinking about' }], stop_reason: 'max_tokens' },
      { content: [{ type: 'text', text: 'And then' }], stop_reason: 'max_tokens' },
    ]);
    const r = await runPersona({ config: cfg(), persona, model: cut });
    expect(r.outcome).toMatchObject({ status: 'blocked', blockedBy: 'max_tokens' });
  }, 30_000);

  it('a model error or a model that stops using tools', async () => {
    const chatty = new FakeModel((ctx) => ({
      content: [{ type: 'text', text: `Just chatting ${ctx.turn}` }],
    }));
    const r1 = await runPersona({ config: cfg(), persona, model: chatty });
    expect(r1.outcome).toMatchObject({ status: 'blocked', blockedBy: 'error' });
    const r2 = await runPersona({ config: cfg(), persona, model: new FakeModel([]) });
    expect(r2.outcome).toMatchObject({ status: 'blocked', blockedBy: 'error' });
    expect(r2.outcome.reason).toContain('FakeModel has no scripted response');
  }, 30_000);

  it('records issues with their step, and finish wins over later tool calls', async () => {
    const model = new FakeModel([
      reply({ turn: 0 } as never, 'This label is odd.', [
        {
          name: 'report_issue',
          input: {
            severity: 'minor',
            category: 'copy',
            title: 'Odd label',
            detail: 'The Greet button is vague.',
            ref: null,
          },
        },
        { name: 'finish', input: { outcome: 'gave_up', reason: 'Not for me.' } },
        { name: 'snapshot', input: {} },
      ]),
    ]);
    const r = await runPersona({ config: cfg(), persona, model });
    expect(r.outcome).toEqual({ status: 'gave_up', reason: 'Not for me.' });
    expect(r.issues).toEqual([
      expect.objectContaining({ id: 'careful-first-timer-1', stepIdx: 1, title: 'Odd label' }),
    ]);
    expect(r.steps.map((s) => s.tool)).toEqual(['navigate', 'report_issue', 'finish']);
  }, 30_000);
});
