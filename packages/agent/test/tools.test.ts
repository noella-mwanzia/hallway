import { PersonaConstraints, type Credential } from '@hallway/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LocalPlaywrightSession } from '../src/browser';
import { PageSnapshotter } from '../src/snapshot';
import { NullScreenshotSink, Toolbox, toolDefinitions, type ToolOutcome } from '../src/tools';
import { startFixtureServer, type FixtureServer } from './support/fixture-server';

let server: FixtureServer;
let session: LocalPlaywrightSession;
let box: Toolbox;
let snapper: PageSnapshotter;
const creds: Credential[] = [{ field: 'password', value: 'pa55-word-xyz', secret: true }];

async function open(inputMode: 'mouse' | 'keyboard_only' = 'mouse') {
  await session?.close();
  session = await LocalPlaywrightSession.start({
    constraints: PersonaConstraints.parse({ viewport: { width: 1280, height: 800 }, inputMode }),
    allowlist: [server.host],
    blockPaymentUrls: true,
  });
  snapper = new PageSnapshotter(session.page);
  let step = 0;
  box = new Toolbox({
    session,
    snapshotter: snapper,
    personaId: 'tester',
    allowlist: [server.host],
    blockPaymentUrls: true,
    credentials: creds,
    screenshots: new NullScreenshotSink(),
    stepIdx: () => step++,
    actionTimeoutMs: 2_000,
  });
  await session.page.goto(`${server.url}/tools`);
}

async function ref(role: string, name: string): Promise<string> {
  const snap = snapper.current ?? (await snapper.take());
  const hit = [...snap.refs.values()].find((r) => r.role === role && r.name === name);
  if (!hit) throw new Error(`no ${role} "${name}" in:\n${snap.text}`);
  return hit.ref;
}

beforeAll(async () => {
  server = await startFixtureServer();
});
afterAll(async () => {
  await session?.close();
  await server.close();
});

const ok = (o: ToolOutcome) => {
  expect(o.isError, o.summary).toBe(false);
  return o.summary;
};

describe('tools', () => {
  beforeEach(() => open(), 30_000);

  it('snapshot returns the page with refs', async () => {
    expect(ok(await box.run('snapshot', {}))).toMatch(/- button "Greet" \[ref=e\d+\]/);
  });

  it('type + click: reports what changed', async () => {
    await box.run('snapshot', {});
    expect(
      ok(await box.run('type', { ref: await ref('textbox', 'Name'), text: 'Ada', submit: false })),
    ).toContain('Typed "Ada" into textbox "Name"');
    expect(ok(await box.run('click', { ref: await ref('button', 'Greet'), text: null }))).toContain(
      'Message shown: "Hello, Ada"',
    );
  });

  it('does not report a message the user cannot see (off-screen alert)', async () => {
    await box.run('snapshot', {});
    const out = ok(
      await box.run('click', { ref: await ref('button', 'Hidden alert'), text: null }),
    );
    expect(out).not.toContain('You cannot see me');
  });

  it('click that does nothing says so', async () => {
    await box.run('snapshot', {});
    expect(
      ok(await box.run('click', { ref: await ref('button', 'Does nothing'), text: null })),
    ).toContain('Nothing visible changed');
  });

  it('click by text reaches things without a ref', async () => {
    expect(ok(await box.run('click', { ref: null, text: 'Close me' }))).toContain(
      'Clicked the text "Close me"',
    );
    expect(await session.page.locator('#out').textContent()).toBe('span clicked');
  });

  it('type with submit presses Enter', async () => {
    await box.run('snapshot', {});
    ok(await box.run('type', { ref: await ref('textbox', 'Search'), text: 'milk', submit: true }));
    expect(await session.page.locator('#out').textContent()).toBe('submitted milk');
  });

  it('press reports focus', async () => {
    await box.run('snapshot', {});
    const out = ok(await box.run('press', { key: 'Tab', ref: await ref('textbox', 'Name') }));
    expect(out).toContain('Focus is on textbox "Secret"');
  });

  it('select picks an option by label', async () => {
    await box.run('snapshot', {});
    expect(
      ok(await box.run('select', { ref: await ref('combobox', 'Colour'), value: 'Green' })),
    ).toContain('Selected "g"');
  });

  it('navigate stays on the allowlist and back works', async () => {
    expect(ok(await box.run('navigate', { url: '/index' }))).toContain('Now on');
    const blocked = await box.run('navigate', { url: 'https://example.com/' });
    expect(blocked.isError).toBe(true);
    expect(blocked.summary).toContain('outside the app under test');
    expect((await box.run('navigate', { url: '/checkout' })).summary).toContain('payment page');
    expect(ok(await box.run('back', {}))).toContain('/tools');
  });

  it('a redirect off the allowlist is reported, not an error, and the persona stays put', async () => {
    const out = await box.run('navigate', { url: '/redirect-out' });
    expect(out.isError, out.summary).toBe(false);
    expect(out.summary).toContain(
      'Blocked by Hallway: https://example.com/landed is outside the app under test',
    );
    expect(session.page.url()).toBe(`${server.url}/tools`);
  });

  it('scroll moves and notices the bottom', async () => {
    expect(ok(await box.run('scroll', { direction: 'down', amount: 'page' }))).toMatch(
      /^Scrolled down\./,
    );
    await box.run('scroll', { direction: 'down', amount: 'page' });
    await box.run('scroll', { direction: 'down', amount: 'page' });
    await box.run('scroll', { direction: 'down', amount: 'page' });
    const last = ok(await box.run('scroll', { direction: 'down', amount: 'page' }));
    expect(last).toMatch(/reached the bottom|any further/);
  });

  it('dialogs: opening is reported; browser alerts are dismissed and reported', async () => {
    await box.run('snapshot', {});
    expect(
      ok(await box.run('click', { ref: await ref('button', 'Open dialog'), text: null })),
    ).toContain('A dialog opened: "Settings"');
    await box.run('snapshot', {});
    expect(
      ok(await box.run('click', { ref: await ref('button', 'Alert me'), text: null })),
    ).toContain('alert "Are you sure?" popped up');
  });

  it('screenshot returns an image and a key', async () => {
    const out = await box.run('screenshot', {});
    expect(out.isError).toBe(false);
    expect(Buffer.from(out.imageBase64!, 'base64').subarray(1, 4).toString()).toBe('PNG');
    expect(out.screenshotKey).toMatch(/^screenshots\/step-\d{3}-screenshot\.png$/);
  });

  it('report_issue attaches the step and a screenshot', async () => {
    const out = await box.run('report_issue', {
      severity: 'minor',
      category: 'usability',
      title: 'Label is vague',
      detail: 'The Greet button does not say what it greets.',
      ref: null,
    });
    expect(out.issue).toMatchObject({
      personaId: 'tester',
      severity: 'minor',
      category: 'usability',
      stepIdx: 0,
    });
    expect(out.issue?.screenshotKey).toMatch(/issue\.png$/);
  });

  it('finish returns the outcome', async () => {
    expect((await box.run('finish', { outcome: 'gave_up', reason: 'Too slow' })).finish).toEqual({
      outcome: 'gave_up',
      reason: 'Too slow',
    });
  });

  it('fill_credential types the secret without echoing it', async () => {
    await box.run('snapshot', {});
    const out = ok(
      await box.run('fill_credential', { ref: await ref('textbox', 'Secret'), field: 'password' }),
    );
    expect(out).not.toContain('pa55-word-xyz');
    expect(await session.page.locator('#secret').inputValue()).toBe('pa55-word-xyz');
    const missing = await box.run('fill_credential', {
      ref: await ref('textbox', 'Secret'),
      field: 'pin',
    });
    expect(missing.summary).toBe('No credential "pin". Available: password.');
  });

  it('failures are is_error results, never throws', async () => {
    for (const [name, input] of [
      ['click', { ref: 'e999', text: null }],
      ['click', { ref: null, text: null }],
      ['click', { ref: null, text: 'No such text anywhere' }],
      ['type', { ref: 'bad', text: 'x', submit: false }],
      ['teleport', {}],
      ['press', { key: 'Not A Key!!', ref: null }],
    ] as const) {
      const out = await box.run(name, input);
      expect(out.isError, `${name} ${JSON.stringify(input)}`).toBe(true);
      expect(out.summary.length).toBeGreaterThan(0);
      expect(out.summary).not.toContain('\n    at ');
    }
  });

  it('keyboard-only personas cannot click', async () => {
    await open('keyboard_only');
    const out = await box.run('click', { ref: null, text: 'Close me' });
    expect(out.isError).toBe(true);
    expect(out.summary).toContain('keyboard-only');
  }, 30_000);
});

describe('tool definitions', () => {
  it('are strict JSON schemas with every property required', () => {
    const defs = toolDefinitions({ credentials: true });
    expect(defs.map((d) => d.name)).toContain('fill_credential');
    expect(toolDefinitions({ credentials: false }).map((d) => d.name)).not.toContain(
      'fill_credential',
    );
    for (const d of defs) {
      expect(d.strict).toBe(true);
      const s = d.input_schema as {
        type: string;
        additionalProperties: boolean;
        properties?: object;
        required?: string[];
      };
      expect(s.type).toBe('object');
      expect(s.additionalProperties).toBe(false);
      expect([...(s.required ?? [])].sort()).toEqual(Object.keys(s.properties ?? {}).sort());
    }
  });
});
