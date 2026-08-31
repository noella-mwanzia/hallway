import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AnswerKey } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without types
import { handle, ISSUE_IDS } from '../server.mjs';

let server: Server;
let base = '';
beforeAll(async () => {
  server = createServer(handle);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const get = async (path: string, clean = false) =>
  (
    await fetch(`${base}${path}${clean ? (path.includes('?') ? '&' : '?') + 'clean=1' : ''}`)
  ).text();

describe('Parcelly answer key', () => {
  it('validates and matches the issues in the server', () => {
    const key = AnswerKey.parse(
      JSON.parse(readFileSync(new URL('../bugs.json', import.meta.url), 'utf8')),
    );
    expect(key.bugs.map((b) => b.id).sort()).toEqual([...(ISSUE_IDS as string[])].sort());
    expect(key.bugs).toHaveLength(8);
  });
});

describe('each issue is present by default and fixed with ?clean=1', () => {
  it('tracking-format', async () => {
    expect(await get('/track?n=px+123+4567')).toContain('>Invalid.<');
    expect(await get('/track?n=px+123+4567', true)).toContain('Parcel PX1234567');
  });
  it('low-contrast-continue', async () => {
    expect(await get('/track?n=PX1234567')).toContain('#c9c9c9');
    expect(await get('/track?n=PX1234567', true)).not.toContain('#c9c9c9');
  });
  it('utc-times', async () => {
    expect(await get('/track?n=PX1234567&tz=Europe/Berlin')).toContain('13:00 UTC');
    expect(await get('/track?n=PX1234567&tz=Europe/Berlin', true)).toContain('GMT+1');
  });
  it('unlabelled-time-select, tiny-radio-targets, unexplained-disabled-submit', async () => {
    const bad = await get('/reschedule');
    expect(bad).toContain('<select name="window">');
    expect(bad).not.toContain('<label class="slot"');
    expect(bad).toContain('id="go" disabled');
    const good = await get('/reschedule', true);
    expect(good).toContain('<label for="w">Preferred time window</label>');
    expect(good).toContain('<label class="slot" for="s0">');
    expect(good).not.toMatch(/<button[^>]*disabled/);
  });
  it('error-title-on-success', async () => {
    expect(await get('/done')).toContain('<h1>Error</h1>');
    expect(await get('/done', true)).toContain('<h1>All set</h1>');
  });
  it('help-leaves-site', async () => {
    expect(await get('/help')).toContain('https://support.parcelly.example/contact');
    expect(await get('/help', true)).toContain('href="/help/contact"');
  });
});
