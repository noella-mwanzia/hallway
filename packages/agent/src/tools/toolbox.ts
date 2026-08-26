import { z } from 'zod';
import type { Dialog, Locator, Page } from 'playwright';
import { isAllowed, isPaymentUrl, type Credential, type Issue } from '@hallway/shared';
import type { BrowserSession } from '../browser';
import type { ToolDefinition } from '../model';
import type { PageSnapshotter, SnapshotOptions } from '../snapshot';
import type { ScreenshotSink } from './artifacts';
import { TOOL_DESCRIPTIONS, ToolInputs, type ToolInput, type ToolInputName } from './schemas';

export interface ToolContext {
  session: BrowserSession;
  snapshotter: PageSnapshotter;
  personaId: string;
  allowlist: readonly string[];
  blockPaymentUrls: boolean;
  credentials: readonly Credential[];
  screenshots: ScreenshotSink;
  snapshotOptions?: SnapshotOptions;
  /** Index of the step being executed. */
  stepIdx: () => number;
  /** Action timeout in ms. */
  actionTimeoutMs?: number;
}

export interface ToolOutcome {
  isError: boolean;
  /** Short text returned to the model and stored as the step's resultSummary. */
  summary: string;
  /** Base64 PNG returned to the model (screenshot tool only). */
  imageBase64?: string;
  screenshotKey?: string;
  issue?: Omit<Issue, 'id'>;
  finish?: ToolInput<'finish'>;
  url?: string;
}

export class ToolInputError extends Error {}

interface PageState {
  url: string;
  title: string;
  dialogs: string[];
  alerts: string[];
  focused: string;
  textHash: number;
}

const ACTION_TOOLS = new Set<ToolInputName>([
  'click',
  'type',
  'press',
  'select',
  'navigate',
  'back',
  'scroll',
  'fill_credential',
]);

/** Tool names in the order the model sees them. Order is fixed so the prompt prefix caches. */
export const TOOL_ORDER: readonly ToolInputName[] = [
  'snapshot',
  'click',
  'type',
  'press',
  'select',
  'navigate',
  'back',
  'scroll',
  'screenshot',
  'fill_credential',
  'report_issue',
  'finish',
];

export function toolDefinitions(options: { credentials: boolean }): ToolDefinition[] {
  return TOOL_ORDER.filter((n) => n !== 'fill_credential' || options.credentials).map((name) => {
    const schema = z.toJSONSchema(ToolInputs[name], { target: 'draft-7' }) as Record<
      string,
      unknown
    >;
    delete schema.$schema;
    return { name, description: TOOL_DESCRIPTIONS[name], input_schema: schema, strict: true };
  });
}

export class Toolbox {
  private readonly browserDialogs: string[] = [];
  private inflight = 0;
  private lastNetworkActivity = 0;

  constructor(private readonly ctx: ToolContext) {
    const page = ctx.session.page;
    const started = () => {
      this.inflight += 1;
      this.lastNetworkActivity = Date.now();
    };
    const ended = () => {
      this.inflight = Math.max(0, this.inflight - 1);
      this.lastNetworkActivity = Date.now();
    };
    page.on('request', started);
    page.on('requestfinished', ended);
    page.on('requestfailed', ended);
    ctx.session.page.on('dialog', (d: Dialog) => {
      this.browserDialogs.push(`${d.type()} "${d.message()}"`);
      // A person would read it and press OK.
      void (d.type() === 'beforeunload'
        ? d.accept()
        : d.type() === 'prompt'
          ? d.dismiss()
          : d.accept());
    });
  }

  private get page(): Page {
    return this.ctx.session.page;
  }

  private get timeout(): number {
    return this.ctx.actionTimeoutMs ?? 5_000;
  }

  /** Runs a tool. Never throws: every failure becomes an is_error result. */
  async run(name: string, rawInput: unknown): Promise<ToolOutcome> {
    if (!(name in ToolInputs)) return { isError: true, summary: `Unknown tool "${name}".` };
    const tool = name as ToolInputName;
    const parsed = ToolInputs[tool].safeParse(rawInput ?? {});
    if (!parsed.success) {
      return {
        isError: true,
        summary: `Invalid input for ${tool}: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`,
      };
    }
    try {
      const out = await this.dispatch(tool, parsed.data as never);
      return { ...out, url: out.url ?? this.page.url() };
    } catch (e) {
      return { isError: true, summary: errorText(e), url: this.page.url() };
    }
  }

  private async dispatch(tool: ToolInputName, input: never): Promise<ToolOutcome> {
    if (ACTION_TOOLS.has(tool)) return this.action(tool, input);
    switch (tool) {
      case 'snapshot': {
        const snap = await this.ctx.snapshotter.take(this.ctx.snapshotOptions);
        return { isError: false, summary: snap.text };
      }
      case 'screenshot': {
        const shot = await this.capture('screenshot');
        return {
          isError: false,
          summary: `Screenshot of the current screen (${this.ctx.session.constraints.viewport.width}×${this.ctx.session.constraints.viewport.height}).`,
          ...shot,
        };
      }
      case 'report_issue': {
        const i = input as ToolInput<'report_issue'>;
        const stepIdx = this.ctx.stepIdx();
        const shot = await this.capture('issue', stepIdx);
        const issue: Omit<Issue, 'id'> = {
          personaId: this.ctx.personaId,
          stepIdx,
          severity: i.severity,
          category: i.category,
          title: i.title,
          detail: i.detail,
          url: this.page.url(),
          screenshotKey: shot.screenshotKey,
          ...(i.ref ? { ref: i.ref } : {}),
        };
        return {
          isError: false,
          summary: `Issue recorded: [${i.severity}] ${i.title}`,
          issue,
          screenshotKey: shot.screenshotKey,
        };
      }
      case 'finish': {
        const f = input as ToolInput<'finish'>;
        return { isError: false, summary: `Finished: ${f.outcome}. ${f.reason}`, finish: f };
      }
      default:
        throw new ToolInputError(`Tool ${tool} is not implemented.`);
    }
  }

  private async capture(
    kind: string,
    stepIdx = this.ctx.stepIdx(),
  ): Promise<{ screenshotKey: string; imageBase64: string }> {
    const png = await this.page.screenshot({ type: 'png', timeout: this.timeout });
    const name = `step-${String(stepIdx).padStart(3, '0')}-${kind}.png`;
    const screenshotKey = await this.ctx.screenshots.save(name, png);
    return { screenshotKey, imageBase64: png.toString('base64') };
  }

  private async action(tool: ToolInputName, input: never): Promise<ToolOutcome> {
    const before = await this.state();
    this.ctx.session.takeBlocked();
    this.browserDialogs.length = 0;
    let did: string;
    try {
      did = await this.perform(tool, input);
    } catch (e) {
      // A navigation refused at DNS level (a redirect off the allowlist) is not a tool error:
      // the page is put back and the result explains what was blocked.
      await this.ctx.session.waitForRestore();
      if (
        !/ERR_NAME_NOT_RESOLVED|ERR_ABORTED/.test(String(e)) ||
        this.ctx.session.blocked.length === 0
      )
        throw e;
      did = `Tried to go there, but the page redirected away from the app.`;
    }
    await this.ctx.session.waitForRestore();
    await this.settle();
    const after = await this.state();
    const lines = [did, ...describeChange(before, after)];
    for (const b of this.ctx.session.takeBlocked()) {
      lines.push(
        b.reason === 'payment_url'
          ? `Blocked by Hallway: ${b.url} is a payment page (payments are off in test runs).`
          : b.reason === 'popup'
            ? `A new window tried to open (${b.url}); Hallway closed it.`
            : `Blocked by Hallway: ${b.url} is outside the app under test${b.navigation ? ', so you stayed on this page' : ''}.`,
      );
    }
    for (const d of this.browserDialogs) lines.push(`A browser ${d} popped up and was dismissed.`);
    return { isError: false, summary: lines.join('\n'), url: after.url };
  }

  private async locate(ref: string): Promise<{ loc: Locator; label: string }> {
    const loc = await this.ctx.snapshotter.resolve(ref);
    const t = this.ctx.snapshotter.current?.refs.get(ref);
    return { loc, label: t ? `${t.role}${t.name ? ` "${t.name}"` : ''}` : ref };
  }

  private requireMouse(what: string): void {
    if (!this.ctx.session.mouseEnabled) {
      throw new ToolInputError(
        `You are a keyboard-only user and can't ${what} with a mouse. Use press (Tab, Enter, Space, arrows) instead.`,
      );
    }
  }

  private async perform(tool: ToolInputName, input: never): Promise<string> {
    const page = this.page;
    switch (tool) {
      case 'click': {
        const i = input as ToolInput<'click'>;
        this.requireMouse('click');
        if ((i.ref === null) === (i.text === null))
          throw new ToolInputError('click needs exactly one of ref or text.');
        if (i.ref) {
          const { loc, label } = await this.locate(i.ref);
          await loc.click({ timeout: this.timeout });
          return `Clicked ${label}.`;
        }
        const loc = page.getByText(i.text!, { exact: false }).locator('visible=true').first();
        if ((await loc.count()) === 0)
          throw new ToolInputError(`No visible text "${i.text}" on the page.`);
        await loc.click({ timeout: this.timeout });
        return `Clicked the text "${i.text}".`;
      }
      case 'type': {
        const i = input as ToolInput<'type'>;
        const { loc, label } = await this.locate(i.ref);
        await loc.fill(i.text, { timeout: this.timeout });
        if (i.submit) await loc.press('Enter', { timeout: this.timeout });
        return `Typed "${i.text}" into ${label}${i.submit ? ' and pressed Enter' : ''}.`;
      }
      case 'fill_credential': {
        const i = input as ToolInput<'fill_credential'>;
        const cred = this.ctx.credentials.find((c) => c.field === i.field);
        if (!cred) {
          const fields = this.ctx.credentials.map((c) => c.field);
          throw new ToolInputError(
            `No credential "${i.field}". Available: ${fields.length ? fields.join(', ') : 'none'}.`,
          );
        }
        const { loc, label } = await this.locate(i.ref);
        await loc.fill(cred.value, { timeout: this.timeout });
        return `Filled the ${i.field} credential into ${label}.`;
      }
      case 'press': {
        const i = input as ToolInput<'press'>;
        if (i.ref) {
          const { loc, label } = await this.locate(i.ref);
          await loc.press(i.key, { timeout: this.timeout });
          return `Pressed ${i.key} on ${label}.`;
        }
        await page.keyboard.press(i.key);
        return `Pressed ${i.key}.`;
      }
      case 'select': {
        const i = input as ToolInput<'select'>;
        const { loc, label } = await this.locate(i.ref);
        const chosen = await loc
          .selectOption({ label: i.value }, { timeout: this.timeout })
          .catch(() => loc.selectOption(i.value, { timeout: this.timeout }));
        return `Selected "${chosen.join(', ')}" in ${label}.`;
      }
      case 'navigate': {
        const i = input as ToolInput<'navigate'>;
        const target = new URL(i.url, page.url() === 'about:blank' ? undefined : page.url()).href;
        if (!isAllowed(this.ctx.allowlist, target)) {
          throw new ToolInputError(
            `Blocked by Hallway: ${target} is outside the app under test. Stay on ${this.ctx.allowlist.join(', ')}.`,
          );
        }
        if (this.ctx.blockPaymentUrls && isPaymentUrl(target)) {
          throw new ToolInputError(
            `Blocked by Hallway: ${target} is a payment page (payments are off in test runs).`,
          );
        }
        // 'load', so scripts have run (and apps have hydrated) before the persona acts.
        const res = await page.goto(target, {
          waitUntil: 'load',
          timeout: this.timeout * 6,
        });
        return `Went to ${target}${res && res.status() >= 400 ? ` (HTTP ${res.status()})` : ''}.`;
      }
      case 'back': {
        const res = await page.goBack({ waitUntil: 'domcontentloaded', timeout: this.timeout * 6 });
        return res ? 'Went back.' : 'There is no previous page.';
      }
      case 'scroll': {
        const i = input as ToolInput<'scroll'>;
        const pos = await page.evaluate(
          ({ direction, amount }) => {
            const f = amount === 'page' ? 0.9 : 0.5;
            const dx = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
            const dy = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
            const before = [window.scrollX, window.scrollY];
            window.scrollBy({
              left: dx * window.innerWidth * f,
              top: dy * window.innerHeight * f,
              behavior: 'instant',
            });
            const atEnd =
              window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
            return {
              moved: before[0] !== window.scrollX || before[1] !== window.scrollY,
              atEnd,
              y: Math.round(window.scrollY),
            };
          },
          { direction: i.direction, amount: i.amount },
        );
        return pos.moved
          ? `Scrolled ${i.direction}${pos.atEnd && i.direction === 'down' ? ' (reached the bottom)' : ''}.`
          : `Couldn't scroll ${i.direction} any further.`;
      }
      default:
        throw new ToolInputError(`Tool ${tool} is not an action.`);
    }
  }

  /**
   * Waits until the page has calmed down: at least 250 ms, then until the DOM has been still for
   * 300 ms and no request has been in flight for 400 ms (client-side navigations start after the
   * click returns), at most 4 s. On a slow network the cap wins and the persona sees what's there.
   */
  private async settle(): Promise<void> {
    const start = Date.now();
    const cap = 4_000;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await sleep(250);
    // One in-page wait for a still DOM (keeps the trace readable), then network quiet from here.
    await this.page
      .evaluate(
        (budget) =>
          new Promise<void>((resolve) => {
            let last = Date.now();
            const obs = new MutationObserver(() => (last = Date.now()));
            obs.observe(document, {
              subtree: true,
              childList: true,
              attributes: true,
              characterData: true,
            });
            const t0 = Date.now();
            const tick = () => {
              if (Date.now() - last >= 300 || Date.now() - t0 >= budget) {
                obs.disconnect();
                resolve();
              } else setTimeout(tick, 50);
            };
            tick();
          }),
        Math.max(0, cap - (Date.now() - start)),
      )
      .catch(() => undefined);
    while (Date.now() - start < cap) {
      if (this.inflight === 0 && Date.now() - this.lastNetworkActivity >= 400) break;
      await sleep(50);
    }
    await this.page
      .waitForLoadState('domcontentloaded', { timeout: this.timeout })
      .catch(() => undefined);
  }

  private async state(): Promise<PageState> {
    const fallback: PageState = {
      url: this.page.url(),
      title: '',
      dialogs: [],
      alerts: [],
      focused: '',
      textHash: 0,
    };
    try {
      const s = await this.page.evaluate(() => {
        const visible = (el: Element) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
        };
        const name = (el: Element | null): string => {
          if (!el || el === document.body) return '';
          const aria = el.getAttribute('aria-label');
          const labelled = el.getAttribute('aria-labelledby');
          const byId = labelled ? document.getElementById(labelled)?.textContent : null;
          const labels = (el as HTMLInputElement).labels;
          const label = labels && labels.length > 0 ? labels[0]!.textContent : null;
          const text = (aria ?? byId ?? label ?? (el as HTMLElement).innerText ?? '')
            .replace(/\s+/g, ' ')
            .trim();
          return text.slice(0, 80);
        };
        const role = (el: Element) =>
          el.getAttribute('role') ??
          (
            {
              A: 'link',
              BUTTON: 'button',
              INPUT: 'textbox',
              TEXTAREA: 'textbox',
              SELECT: 'combobox',
            } as Record<string, string>
          )[el.tagName] ??
          el.tagName.toLowerCase();
        const active = document.activeElement;
        const focused =
          active && active !== document.body
            ? `${role(active)}${name(active) ? ` "${name(active)}"` : ' (no name)'}`
            : '';
        const dialogs = [
          ...document.querySelectorAll('[role=dialog], [role=alertdialog], dialog[open]'),
        ]
          .filter(visible)
          .map((d) => name(d) || 'untitled');
        const alerts = [...document.querySelectorAll('[role=alert], [role=status], output')]
          // Only messages a person could actually see: on screen, not pushed off the edge.
          .filter((a) => {
            if (a.id === '__next-route-announcer__' || (a.textContent ?? '').trim() === '')
              return false;
            const r = a.getBoundingClientRect();
            return visible(a) && r.right > 0 && r.left < window.innerWidth && r.bottom > 0;
          })
          .map((a) => (a.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200));
        const text = document.body?.innerText ?? '';
        let h = 0;
        for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
        return { title: document.title, dialogs, alerts, focused, textHash: h };
      });
      return { url: this.page.url(), ...s };
    } catch {
      return fallback;
    }
  }
}

function describeChange(a: PageState, b: PageState): string[] {
  const out: string[] = [];
  if (a.url !== b.url)
    out.push(`Now on ${b.url}${b.title && b.title !== a.title ? ` ("${b.title}")` : ''}.`);
  for (const d of b.dialogs) if (!a.dialogs.includes(d)) out.push(`A dialog opened: "${d}".`);
  for (const d of a.dialogs) if (!b.dialogs.includes(d)) out.push(`The dialog "${d}" closed.`);
  for (const t of b.alerts) if (!a.alerts.includes(t)) out.push(`Message shown: "${t}"`);
  if (out.length === 0)
    out.push(
      a.textHash === b.textHash
        ? 'Nothing visible changed on the page.'
        : 'The page content changed.',
    );
  if (a.focused !== b.focused && b.focused) out.push(`Focus is on ${b.focused}.`);
  return out;
}

function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  // Playwright errors carry long call logs; the first line is what matters.
  const first = msg.split('\n')[0] ?? msg;
  if (/Timeout \d+ms exceeded/.test(msg)) {
    const why =
      /- element is not (visible|enabled|stable)|intercepts pointer events|outside of the viewport/.exec(
        msg,
      )?.[0];
    return `The action timed out${why ? `: ${why.replace(/^- /, '')}` : ''}.`;
  }
  return first.replace(/^(locator|page)\.\w+: /, '');
}
