import type { Message, ScriptContext, ScriptedResponse, ScriptFn } from '../model';

/**
 * Offline stand-ins for the model (Rule 1). They drive the real loop, browser and tools with
 * deterministic policies, so the pipeline can be exercised end to end without a model call.
 * They are not personas and they never invent findings.
 */

/** The most recent snapshot text the model has been shown. */
export function latestSnapshot(messages: readonly Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== 'user' || typeof m.content === 'string') continue;
    for (let j = m.content.length - 1; j >= 0; j--) {
      const b = m.content[j]!;
      const text =
        b.type === 'text'
          ? b.text
          : b.type === 'tool_result' && typeof b.content === 'string'
            ? b.content
            : '';
      const at = text.indexOf('Page: ');
      if (at >= 0) return text.slice(at);
    }
  }
  return '';
}

export interface SnapshotRef {
  role: string;
  name: string;
  ref: string;
  line: string;
}

export function parseRefs(snapshot: string): SnapshotRef[] {
  const out: SnapshotRef[] = [];
  for (const line of snapshot.split('\n')) {
    const m = /- (\S+)(?: "((?:[^"\\]|\\.)*)")? \[ref=(e\d+)\]/.exec(line);
    if (m) out.push({ role: m[1]!, name: (m[2] ?? '').replace(/\\"/g, '"'), ref: m[3]!, line });
  }
  return out;
}

/** Ref for a role + name. A string name also matches a label followed by hint text. */
export function refFor(snapshot: string, role: string, name: RegExp | string): string | undefined {
  return parseRefs(snapshot).find(
    (r) =>
      r.role === role &&
      (typeof name === 'string'
        ? r.name === name || r.name.startsWith(`${name} `)
        : name.test(r.name)),
  )?.ref;
}

export function reply(
  ctx: Pick<ScriptContext, 'turn'>,
  thought: string,
  calls: { name: string; input: Record<string, unknown> }[],
): ScriptedResponse {
  return {
    content: [
      { type: 'text', text: thought },
      ...calls.map((c, i) => ({
        type: 'tool_use' as const,
        id: `toolu_${ctx.turn}_${i}`,
        name: c.name,
        input: c.input,
      })),
    ],
  };
}

/**
 * A generic explorer: fills empty text fields with sample text, then clicks links and buttons it
 * hasn't tried yet (main content first), one per turn, and finishes after `maxActions`. It works
 * on any app, keyboard-only personas included (it presses Enter on focused refs instead of clicking).
 */
export function explorerScript(
  options: { maxActions?: number; keyboardOnly?: boolean } = {},
): ScriptFn {
  const maxActions = options.maxActions ?? 8;
  const tried = new Set<string>();
  let actions = 0;
  return (ctx) => {
    const snap = latestSnapshot(ctx.request.messages);
    if (actions >= maxActions) {
      return reply(ctx, 'That is enough exploring.', [
        {
          name: 'finish',
          input: {
            outcome: 'gave_up',
            reason: `Offline explorer finished its walk after ${actions} actions (no model was used).`,
          },
        },
      ]);
    }
    const refs = parseRefs(snap);
    const mainAt = snap.indexOf('\n- main');
    const inMain = (r: SnapshotRef) => mainAt >= 0 && snap.indexOf(r.line) > mainAt;
    const textbox = refs.find(
      (r) =>
        (r.role === 'textbox' || r.role === 'searchbox') &&
        !/value="[^"]+"/.test(r.line) &&
        !tried.has(`type:${r.name}`),
    );
    if (textbox) {
      tried.add(`type:${textbox.name}`);
      actions += 1;
      return reply(ctx, `I'll fill in ${textbox.name || 'this field'}.`, [
        {
          name: 'type',
          input: {
            ref: textbox.ref,
            text: /mail/i.test(textbox.name)
              ? `explorer-${Date.now()}@example.test`
              : 'Explorer test 1234',
            submit: false,
          },
        },
        { name: 'snapshot', input: {} },
      ]);
    }
    const clickable = refs
      .filter(
        (r) =>
          (r.role === 'button' || r.role === 'link') &&
          !tried.has(`click:${r.role}:${r.name}`) &&
          !/log ?out|sign ?out|delete/i.test(r.name),
      )
      .sort((a, b) => Number(inMain(b)) - Number(inMain(a)));
    const target = clickable[0];
    if (!target) {
      return reply(ctx, 'Nothing new to try here.', [
        {
          name: 'finish',
          input: {
            outcome: 'gave_up',
            reason: 'Offline explorer ran out of new things to try (no model was used).',
          },
        },
      ]);
    }
    tried.add(`click:${target.role}:${target.name}`);
    actions += 1;
    const act = options.keyboardOnly
      ? { name: 'press', input: { key: 'Enter', ref: target.ref } }
      : { name: 'click', input: { ref: target.ref, text: null } };
    return reply(ctx, `Let me try ${target.role} "${target.name || '(no name)'}".`, [
      act,
      { name: 'snapshot', input: {} },
    ]);
  };
}
