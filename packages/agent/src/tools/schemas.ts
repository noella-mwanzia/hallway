import { z } from 'zod';
import { IssueCategory, OutcomeStatus, Severity } from '@hallway/shared';

// Strict tool use: every property is required; "optional" ones are nullable.
const Ref = z
  .string()
  .regex(/^e\d+$/)
  .describe('An element ref from the latest snapshot, like "e12".');

export const ToolInputs = {
  snapshot: z.strictObject({}),
  click: z.strictObject({
    ref: Ref.nullable().describe('Element to click. Prefer this.'),
    text: z
      .string()
      .min(1)
      .max(200)
      .nullable()
      .describe('Or: visible text to click, for things that have no ref.'),
  }),
  type: z.strictObject({
    ref: Ref,
    text: z.string().max(2000).describe('Replaces what is in the field.'),
    submit: z.boolean().describe('Press Enter afterwards.'),
  }),
  press: z.strictObject({
    key: z
      .string()
      .regex(/^((Shift|Control|Alt|Meta)\+)*[A-Za-z0-9]+$|^.$/)
      .describe('A key like "Tab", "Shift+Tab", "Enter", "Escape", "ArrowDown", "Space".'),
    ref: Ref.nullable().describe(
      'Focus this element first, or null to press on whatever has focus.',
    ),
  }),
  select: z.strictObject({
    ref: Ref,
    value: z.string().max(200).describe('Option label or value.'),
  }),
  navigate: z.strictObject({ url: z.string().min(1).max(2000) }),
  back: z.strictObject({}),
  scroll: z.strictObject({
    direction: z.enum(['up', 'down', 'left', 'right']),
    amount: z.enum(['page', 'half']),
  }),
  screenshot: z.strictObject({}),
  fill_credential: z.strictObject({
    ref: Ref,
    field: z
      .string()
      .regex(/^[a-z][a-z0-9_]*$/)
      .describe('Name of the credential, e.g. "email" or "password".'),
  }),
  report_issue: z.strictObject({
    severity: Severity,
    category: IssueCategory,
    title: z.string().min(3).max(200),
    detail: z
      .string()
      .min(1)
      .max(4000)
      .describe('What you tried, what you expected, what happened.'),
    ref: Ref.nullable().describe('The element the problem is about, if any.'),
  }),
  finish: z.strictObject({
    outcome: OutcomeStatus,
    reason: z.string().min(1).max(2000),
  }),
} as const;

export type ToolInputName = keyof typeof ToolInputs;
export type ToolInput<N extends ToolInputName> = z.infer<(typeof ToolInputs)[N]>;

export const TOOL_DESCRIPTIONS: Record<ToolInputName, string> = {
  snapshot:
    'Read the current page as an accessibility tree. Interactive elements have refs like [ref=e5]. Items marked [below fold] need scrolling to see; [off-screen] cannot be seen at all.',
  click: 'Click an element (by ref) or some visible text. Not available to keyboard-only personas.',
  type: 'Type into a text field, replacing its contents. Optionally press Enter.',
  press: 'Press a key, optionally after focusing an element. Tells you what has focus afterwards.',
  select: 'Choose an option in a dropdown.',
  navigate: 'Go to a URL on the app under test. Other sites are blocked.',
  back: 'Go back one page.',
  scroll: 'Scroll the page.',
  screenshot:
    'Look at the screen. Use this for visual judgment (layout, overlap, contrast), not to read text.',
  fill_credential:
    'Type a stored test credential (e.g. the password) into a field without seeing it.',
  report_issue: 'Record a problem you ran into. A screenshot is attached automatically.',
  finish:
    'End the session: succeeded (goal reached), gave_up (too frustrating or confusing) or blocked (impossible to continue).',
};
