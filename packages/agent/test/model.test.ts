import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FakeModel,
  FakeModelScriptExhaustedError,
  LiveModelRefusedError,
  ModelFixture,
  costUsd,
  createModelClient,
  type ModelRequest,
} from '../src/model';

const KEY = 'sk-placeholder-not-a-real-key';
const req = (messages: ModelRequest['messages']): ModelRequest => ({
  model: 'claude-opus-5-5',
  system: 'You are a test persona.',
  messages,
  max_tokens: 1000,
  effort: 'medium',
});

describe('createModelClient (Rule 1)', () => {
  it('returns a FakeModel by default', () => {
    expect(createModelClient({ env: {} }).kind).toBe('fake');
    expect(createModelClient().kind).toBe('fake'); // real process.env, scrubbed by the test guard
  });

  it('ignores a key on its own: no HALLWAY_LIVE, no live client', () => {
    expect(createModelClient({ env: { ANTHROPIC_API_KEY: KEY } }).kind).toBe('fake');
  });

  it.each([
    ['live mode, nothing set', { mode: 'live' as const, env: {} }],
    ['live mode, key only', { mode: 'live' as const, env: { ANTHROPIC_API_KEY: KEY } }],
    ['HALLWAY_LIVE=1, no key', { env: { HALLWAY_LIVE: '1' } }],
    ['HALLWAY_LIVE=1, empty key', { env: { HALLWAY_LIVE: '1', ANTHROPIC_API_KEY: '' } }],
    [
      'HALLWAY_LIVE=true is not 1',
      { mode: 'live' as const, env: { HALLWAY_LIVE: 'true', ANTHROPIC_API_KEY: KEY } },
    ],
  ])('throws for %s', (_name, opts) => {
    expect(() => createModelClient(opts)).toThrow(LiveModelRefusedError);
    expect(() => createModelClient(opts)).toThrow(/docs\/owner-inbox\.md/);
  });

  it('constructs (but never calls) the live client only with both set', () => {
    const client = createModelClient({ env: { HALLWAY_LIVE: '1', ANTHROPIC_API_KEY: KEY } });
    expect(client.kind).toBe('live');
  });
});

describe('FakeModel', () => {
  it('plays a scripted sequence and infers stop reasons', async () => {
    const m = new FakeModel([
      { content: [{ type: 'tool_use', id: 't1', name: 'snapshot', input: {} }] },
      { content: [{ type: 'text', text: 'done' }] },
    ]);
    const r1 = await m.create(req([{ role: 'user', content: 'go' }]));
    expect(r1.stop_reason).toBe('tool_use');
    const r2 = await m.create(req([{ role: 'user', content: 'go' }]));
    expect(r2.stop_reason).toBe('end_turn');
    await expect(m.create(req([{ role: 'user', content: 'go' }]))).rejects.toThrow(
      FakeModelScriptExhaustedError,
    );
    expect(m.calls).toHaveLength(3);
  });

  it('can be driven by a function of the transcript', async () => {
    const m = new FakeModel(({ request }) => ({
      content: [{ type: 'text', text: `saw ${request.messages.length} messages` }],
    }));
    const r = await m.create(
      req([
        { role: 'user', content: 'a' },
        { role: 'assistant', content: [{ type: 'text', text: 'b' }] },
        { role: 'user', content: 'c' },
      ]),
    );
    expect(r.content[0]).toEqual({ type: 'text', text: 'saw 3 messages' });
  });

  it('rejects malformed scripted responses', async () => {
    const m = new FakeModel([{ content: [{ type: 'tool_use', id: '', name: 'x', input: {} }] }]);
    await expect(m.create(req([{ role: 'user', content: 'go' }]))).rejects.toThrow();
  });

  it('simulates cache reads only for an add-only prefix', async () => {
    const reply = { content: [{ type: 'text' as const, text: 'ok' }] };
    const m = new FakeModel([reply, reply, reply]);
    const h1: ModelRequest['messages'] = [{ role: 'user', content: 'first' }];
    const a = await m.create(req(h1));
    expect(a.usage.cache_read_input_tokens).toBe(0);
    const h2: ModelRequest['messages'] = [
      ...h1,
      { role: 'assistant', content: reply.content },
      { role: 'user', content: 'second' },
    ];
    const b = await m.create(req(h2));
    expect(b.usage.cache_read_input_tokens).toBeGreaterThan(0);
    // Editing history (not appending) breaks the prefix: no cache read.
    const c = await m.create(req([{ role: 'user', content: 'FIRST (edited)' }, ...h2.slice(1)]));
    expect(c.usage.cache_read_input_tokens).toBe(0);
  });
});

describe('fixtures/model', () => {
  const dir = join(import.meta.dirname, '..', 'fixtures', 'model');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  it('has fixtures', () => expect(files.length).toBeGreaterThan(0));
  it.each(files)('%s validates against ModelFixture', (f) => {
    const parsed = ModelFixture.parse(JSON.parse(readFileSync(join(dir, f), 'utf8')));
    expect(parsed.name).toBe(f.replace(/\.json$/, ''));
  });
});

describe('pricing', () => {
  it('computes cost from token counts (hand-checked)', () => {
    // 10k in × $4 + 2k out × $20 + 100k cache read × $0.20 + 5k cache write × $5, per million
    // = 0.04 + 0.04 + 0.02 + 0.025 = 0.125
    expect(
      costUsd('claude-opus-5-5', {
        input_tokens: 10_000,
        output_tokens: 2_000,
        cache_read_input_tokens: 100_000,
        cache_creation_input_tokens: 5_000,
      }),
    ).toBeCloseTo(0.125, 6);
  });
});
