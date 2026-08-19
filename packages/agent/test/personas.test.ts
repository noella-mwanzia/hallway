import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalPlaywrightSession } from '../src/browser';
import { listBuiltinPersonas, loadPersona, PersonaFileError } from '../src/personas';
import { startFixtureServer, type FixtureServer } from './support/fixture-server';

describe('built-in personas', () => {
  it('has the three starter personas, all valid', () => {
    const ids = listBuiltinPersonas().map((p) => p.id);
    for (const id of ['impatient-mobile', 'keyboard-only', 'careful-first-timer'])
      expect(ids).toContain(id);
  });

  it('loads by id or path and explains bad files', async () => {
    expect(loadPersona('keyboard-only').constraints.inputMode).toBe('keyboard_only');
    const dir = await mkdtemp(join(tmpdir(), 'hallway-persona-'));
    const bad = join(dir, 'bad.yaml');
    await writeFile(bad, 'id: Not A Slug\nname: x\n');
    expect(() => loadPersona(bad)).toThrow(PersonaFileError);
    expect(() => loadPersona(bad)).toThrow(/id: must be a lower-case slug/);
    expect(() => loadPersona('nobody')).toThrow(/Built-in: .*keyboard-only/);
  });

  it('never mentions a planted bug (personas must not be tuned to the answer key)', () => {
    const words = [
      'double-click',
      'off-screen',
      'below the fold',
      'spinner',
      '404',
      'Esc',
      'aria',
      'Save',
      'date format',
    ];
    for (const p of listBuiltinPersonas()) {
      for (const w of words)
        expect(p.personality.includes(w), `${p.id} mentions "${w}"`).toBe(false);
    }
  });
});

describe('constraints are visibly applied in the trace', () => {
  let server: FixtureServer;
  beforeAll(async () => {
    server = await startFixtureServer();
  });
  afterAll(() => server.close());

  it.each(listBuiltinPersonas().map((p) => [p.id, p] as const))(
    '%s',
    async (_id, persona) => {
      const dir = await mkdtemp(join(tmpdir(), `hallway-trace-${persona.id}-`));
      const s = await LocalPlaywrightSession.start({
        constraints: persona.constraints,
        allowlist: [server.host],
        blockPaymentUrls: true,
        artifactsDir: dir,
      });
      await s.page.goto(server.url);
      const seen = await s.page.evaluate(() => ({
        w: window.innerWidth,
        lang: navigator.language,
        touch: navigator.maxTouchPoints > 0,
      }));
      await s.page.waitForTimeout(300);
      const { tracePath } = await s.close();
      const c = persona.constraints;
      expect(seen).toEqual({
        w: c.viewport.width,
        lang: c.locale,
        touch: c.isMobile || c.inputMode === 'touch',
      });
      // The trace records the context options it ran with.
      const trace = execFileSync('unzip', ['-p', tracePath!, 'trace.trace'], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
      const ctx = trace.split('\n').find((l) => l.includes('"type":"context-options"'));
      expect(ctx).toBeDefined();
      const opts = (JSON.parse(ctx!) as { options: Record<string, unknown> }).options;
      expect(opts.viewport).toEqual(c.viewport);
      expect(opts.locale).toBe(c.locale);
      expect(opts.timezoneId).toBe(c.timezone);
      expect(opts.isMobile).toBe(c.isMobile);
    },
    30_000,
  );
});
