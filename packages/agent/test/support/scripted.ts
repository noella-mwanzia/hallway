import type { Message, ScriptContext, ScriptedResponse, ScriptFn } from '../../src/model';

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

export function refFor(snapshot: string, role: string, name: RegExp | string): string | undefined {
  for (const line of snapshot.split('\n')) {
    const m = /- (\S+)(?: "((?:[^"\\]|\\.)*)")? \[ref=(e\d+)\]/.exec(line);
    if (!m || m[1] !== role) continue;
    const n = (m[2] ?? '').replace(/\\"/g, '"');
    // A label may be followed by hint text inside the same <label>.
    if (typeof name === 'string' ? n === name || n.startsWith(`${name} `) : name.test(n))
      return m[3];
  }
  return undefined;
}

type Call = { name: string; input: Record<string, unknown> };

export function reply(ctx: ScriptContext, thought: string, calls: Call[]): ScriptedResponse {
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

const snapshot: Call = { name: 'snapshot', input: {} };
const click = (ref: string | undefined): Call => ({
  name: 'click',
  input: { ref: req(ref), text: null },
});
const type = (ref: string | undefined, text: string): Call => ({
  name: 'type',
  input: { ref: req(ref), text, submit: false },
});
function req(ref: string | undefined): string {
  if (!ref) throw new Error('scripted persona: expected element not found in snapshot');
  return ref;
}

/**
 * A scripted stand-in for the model: walks Tasklet's happy path (sign up → onboarding →
 * create a task) by reading each snapshot. Proves the loop, tools and browser work end to end
 * without a model. It plays a cooperative user, so it is not a quality signal.
 */
export function happyPathScript(email: string): ScriptFn {
  return (ctx) => {
    const snap = latestSnapshot(ctx.request.messages);
    const url = /^URL: (.*)$/m.exec(snap)?.[1] ?? '';
    const path = url ? new URL(url).pathname : '';
    if (/Created "Buy milk"/.test(snap)) {
      return reply(ctx, 'My task is there. Done.', [
        {
          name: 'finish',
          input: { outcome: 'succeeded', reason: 'Signed up and created the task "Buy milk".' },
        },
      ]);
    }
    if (path === '/')
      return reply(ctx, 'A sign-up button. Let me start.', [
        click(refFor(snap, 'link', /get started/i)),
        snapshot,
      ]);
    if (path === '/signup') {
      return reply(ctx, 'A short form. I will fill it in.', [
        type(refFor(snap, 'textbox', 'Your name'), 'Sam Scripted'),
        type(refFor(snap, 'textbox', 'Email'), email),
        type(refFor(snap, 'textbox', /^Password/), 'scripted123'),
        click(refFor(snap, 'button', 'Sign up')),
        snapshot,
      ]);
    }
    if (path === '/onboarding') {
      return reply(ctx, 'They want a workspace name.', [
        type(refFor(snap, 'textbox', 'Workspace name'), 'Home'),
        click(refFor(snap, 'button', 'Continue to dashboard')),
        snapshot,
      ]);
    }
    if (path === '/dashboard') {
      if (/- dialog "New task"/.test(snap)) {
        return reply(ctx, 'Title and date.', [
          type(refFor(snap, 'textbox', 'Title'), 'Buy milk'),
          type(refFor(snap, 'textbox', 'Due date'), '2026-12-31'),
          click(refFor(snap, 'button', 'Create task')),
          snapshot,
        ]);
      }
      return reply(ctx, 'There is a New task button.', [
        click(refFor(snap, 'button', '+ New task')),
        snapshot,
      ]);
    }
    return reply(ctx, 'Let me look again.', [snapshot]);
  };
}
