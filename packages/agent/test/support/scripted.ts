import type { ScriptFn } from '../../src/model';
import { latestSnapshot, refFor, reply } from '../../src/offline';

export { latestSnapshot, refFor, reply };

type Call = { name: string; input: Record<string, unknown> };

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
