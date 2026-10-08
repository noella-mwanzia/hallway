import { z } from 'zod';

/** Lower-case slug, e.g. `impatient-mobile`. Used for persona ids, bug ids and flags. */
export const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be a lower-case slug like "impatient-mobile"');

export const Severity = z.enum(['blocker', 'major', 'minor', 'nit']);
export type Severity = z.infer<typeof Severity>;
export const SEVERITY_WEIGHT: Record<Severity, number> = { blocker: 8, major: 4, minor: 2, nit: 1 };

export const IssueCategory = z.enum([
  'functional',
  'usability',
  'accessibility',
  'visual',
  'copy',
  'performance',
]);
export type IssueCategory = z.infer<typeof IssueCategory>;

// ---------------------------------------------------------------- personas

export const NetworkProfile = z.enum(['unthrottled', '4g', '3g', 'slow-3g']);
export type NetworkProfile = z.infer<typeof NetworkProfile>;

export const InputMode = z.enum(['mouse', 'touch', 'keyboard_only']);
export type InputMode = z.infer<typeof InputMode>;

export const PersonaConstraints = z.strictObject({
  viewport: z.strictObject({
    width: z.number().int().min(320).max(3840),
    height: z.number().int().min(480).max(2160),
  }),
  isMobile: z.boolean().default(false),
  network: NetworkProfile.default('unthrottled'),
  /** BCP 47 locale, e.g. `en-US`, `de-DE`. */
  locale: z
    .string()
    .regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/, 'must be a locale like "en-US"')
    .default('en-US'),
  /** IANA time zone, e.g. `Europe/Berlin`. */
  timezone: z.string().min(1).default('UTC'),
  inputMode: InputMode.default('mouse'),
});
export type PersonaConstraints = z.infer<typeof PersonaConstraints>;

export const FrustrationRule = z.strictObject({
  /** How many times the persona retries the same failing action before giving up on it. */
  maxRetriesPerAction: z.number().int().min(0).max(10).default(2),
  /** Steps in a row without visible progress before the persona gives up on the goal. */
  giveUpAfterStepsWithoutProgress: z.number().int().min(1).max(50).default(8),
});
export type FrustrationRule = z.infer<typeof FrustrationRule>;

export const Persona = z.strictObject({
  id: Slug,
  name: z.string().min(1).max(80),
  /** One-line summary shown on persona cards. */
  summary: z.string().min(1).max(200),
  /** Prose personality: how this person thinks, reads and acts. Goes into the prompt. */
  personality: z.string().min(20).max(4000),
  constraints: PersonaConstraints,
  frustration: FrustrationRule.default({
    maxRetriesPerAction: 2,
    giveUpAfterStepsWithoutProgress: 8,
  }),
  /** Bug ids from an answer key this persona is expected to hit. Used by the eval. */
  expectedBugs: z.array(Slug).default([]),
});
export type Persona = z.infer<typeof Persona>;
export type PersonaInput = z.input<typeof Persona>;

// ---------------------------------------------------------------- runs

export const RunLimits = z.strictObject({
  maxSteps: z.number().int().min(1).max(500).default(40),
  maxWallClockMs: z
    .number()
    .int()
    .min(1_000)
    .max(60 * 60_000)
    .default(10 * 60_000),
  /** Advisory token budget passed to the model and enforced by the loop. */
  taskBudgetTokens: z.number().int().min(1_000).default(400_000),
  /** Hard dollar cap for one persona. */
  maxCostUsd: z.number().positive().default(2),
});
export type RunLimits = z.infer<typeof RunLimits>;

/** Hostname pattern: `example.com`, `*.example.com`, `localhost`, `localhost:4100`. */
export const DomainPattern = z
  .string()
  .regex(
    /^(\*\.)?[a-z0-9.-]+(:\d{1,5})?$/i,
    'must be a host like "example.com" or "*.example.com"',
  );

export const Credential = z.strictObject({
  /** Field name the agent refers to, e.g. `email`, `password`. */
  field: z.string().regex(/^[a-z][a-z0-9_]*$/),
  value: z.string().min(1),
  /** Secret values never enter prompts, transcripts or logs. */
  secret: z.boolean().default(true),
});
export type Credential = z.infer<typeof Credential>;

export const RunConfig = z.strictObject({
  url: z.url(),
  goal: z.string().min(3).max(1000),
  allowlist: z.array(DomainPattern).min(1),
  limits: RunLimits.default({
    maxSteps: 40,
    maxWallClockMs: 600_000,
    taskBudgetTokens: 400_000,
    maxCostUsd: 2,
  }),
  blockPaymentUrls: z.boolean().default(true),
  credentials: z.array(Credential).default([]),
  /** Path to a Playwright storageState file to start signed in. */
  storageState: z.string().min(1).optional(),
});
export type RunConfig = z.infer<typeof RunConfig>;
export type RunConfigInput = z.input<typeof RunConfig>;

// ---------------------------------------------------------------- steps, issues, outcomes

export const ToolName = z.enum([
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
]);
export type ToolName = z.infer<typeof ToolName>;

export const Step = z.strictObject({
  idx: z.number().int().min(0),
  tool: ToolName,
  input: z.record(z.string(), z.unknown()),
  resultSummary: z.string().max(4000),
  isError: z.boolean().default(false),
  url: z.string().optional(),
  /** The persona's short reasoning before this step, if any. */
  thought: z.string().max(2000).optional(),
  screenshotKey: z.string().optional(),
  at: z.iso.datetime(),
  durationMs: z.number().int().min(0).optional(),
});
export type Step = z.infer<typeof Step>;

export const Issue = z.strictObject({
  id: z.string().min(1),
  personaId: Slug,
  stepIdx: z.number().int().min(0),
  severity: Severity,
  category: IssueCategory,
  title: z.string().min(3).max(200),
  detail: z.string().min(1).max(4000),
  /** Element ref from the snapshot the issue is about, if any. */
  ref: z.string().optional(),
  url: z.string().optional(),
  screenshotKey: z.string().optional(),
});
export type Issue = z.infer<typeof Issue>;

export const OutcomeStatus = z.enum(['succeeded', 'gave_up', 'blocked']);
export type OutcomeStatus = z.infer<typeof OutcomeStatus>;

export const BlockedReason = z.enum([
  'max_steps',
  'timeout',
  'budget',
  'task_budget',
  'refusal',
  'max_tokens',
  'error',
]);
export type BlockedReason = z.infer<typeof BlockedReason>;

export const PersonaOutcome = z
  .strictObject({
    status: OutcomeStatus,
    reason: z.string().min(1).max(2000),
    blockedBy: BlockedReason.optional(),
  })
  .refine((o) => (o.status === 'blocked') === (o.blockedBy !== undefined), {
    message: 'blockedBy is required for (and only for) a blocked outcome',
    path: ['blockedBy'],
  });
export type PersonaOutcome = z.infer<typeof PersonaOutcome>;

export const Usage = z.strictObject({
  model: z.string().min(1),
  turns: z.number().int().min(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  cacheReadInputTokens: z.number().int().min(0),
  cacheCreationInputTokens: z.number().int().min(0),
  costUsd: z.number().min(0),
});
export type Usage = z.infer<typeof Usage>;

// ---------------------------------------------------------------- report

export const Evidence = z.strictObject({
  personaId: Slug,
  issueId: z.string().min(1),
  stepIdx: z.number().int().min(0),
});
export type Evidence = z.infer<typeof Evidence>;

export const MergedIssue = z.strictObject({
  id: z.string().min(1),
  severity: Severity,
  category: IssueCategory,
  title: z.string().min(3).max(200),
  detail: z.string().min(1).max(4000),
  personas: z.array(Slug).min(1),
  evidence: z.array(Evidence).min(1),
  /** severity weight × number of personas that hit it. Higher ranks first. */
  score: z.number().min(0),
});
export type MergedIssue = z.infer<typeof MergedIssue>;

export const PersonaOutcomeRow = z.strictObject({
  personaId: Slug,
  name: z.string().min(1),
  outcome: PersonaOutcome,
  issueCount: z.number().int().min(0),
  steps: z.number().int().min(0),
  costUsd: z.number().min(0),
});
export type PersonaOutcomeRow = z.infer<typeof PersonaOutcomeRow>;

export const Report = z.strictObject({
  summary: z.string().min(1).max(3000),
  issues: z.array(MergedIssue),
  personaOutcomes: z.array(PersonaOutcomeRow).min(1),
});
export type Report = z.infer<typeof Report>;

// ---------------------------------------------------------------- answer keys

export const Bug = z.strictObject({
  id: Slug,
  /** Flag that turns this one bug off, e.g. `?bugs=-double-click-signup`. */
  flag: Slug,
  title: z.string().min(3).max(200),
  category: IssueCategory,
  severity: Severity,
  /** Route where the bug shows, e.g. `/signup`. */
  route: z.string().startsWith('/'),
  /** Persona ids that should hit it. */
  personas: z.array(Slug).min(1),
  /** Only reproduces at a mobile viewport. */
  mobileOnly: z.boolean().default(false),
  repro: z.array(z.string().min(1)).min(1),
  expected: z.string().min(1),
  actual: z.string().min(1),
  /**
   * Words and phrases a report of this bug is likely to contain. Used only by the offline
   * heuristic matcher (scoring); personas never see the answer key.
   */
  hints: z.array(z.string().min(2)).default([]),
});
export type Bug = z.infer<typeof Bug>;

export const AnswerKey = z
  .strictObject({
    app: z.string().min(1),
    bugs: z.array(Bug).min(1),
  })
  .refine((k) => new Set(k.bugs.map((b) => b.id)).size === k.bugs.length, {
    message: 'bug ids must be unique',
    path: ['bugs'],
  });
export type AnswerKey = z.infer<typeof AnswerKey>;

// ---------------------------------------------------------------- run files on disk (HW-106)

/** `result.json` for one persona in one run. */
export const PersonaRunRecord = z.strictObject({
  runId: z.string().min(1),
  personaId: Slug,
  personaName: z.string().min(1),
  url: z.string().min(1),
  goal: z.string().min(1),
  outcome: PersonaOutcome,
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  durationMs: z.number().int().min(0),
  stepCount: z.number().int().min(0),
  issueCount: z.number().int().min(0),
  costUsd: z.number().min(0),
  files: z.strictObject({
    steps: z.string(),
    issues: z.string(),
    usage: z.string(),
    trace: z.string().optional(),
    video: z.string().optional(),
    transcript: z.string(),
  }),
});
export type PersonaRunRecord = z.infer<typeof PersonaRunRecord>;

// ---------------------------------------------------------------- scenarios (HW-501)

/** A saved run: URL (may be a template like `{{preview_url}}`), goal, cast and limits. */
export const Scenario = z.strictObject({
  name: Slug,
  url: z.string().min(1).max(2000),
  goal: z.string().min(3).max(1000),
  personas: z.array(z.string().min(1)).min(1),
  /** Extra allowed domains; the start URL's host is always allowed. */
  allowlist: z.array(DomainPattern).default([]),
  limits: RunLimits.partial().default({}),
});
export type Scenario = z.infer<typeof Scenario>;
export type ScenarioInput = z.input<typeof Scenario>;

export class ScenarioTemplateError extends Error {}

/** Fills `{{name}}` placeholders; throws if any is left unfilled. */
export function renderTemplate(template: string, vars: Readonly<Record<string, string>>): string {
  const out = template.replace(
    /\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi,
    (m, k: string) => vars[k] ?? m,
  );
  const missing = [...out.matchAll(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi)].map((m) => m[1]);
  if (missing.length)
    throw new ScenarioTemplateError(
      `Missing value for ${missing.map((m) => `{{${m}}}`).join(', ')}.`,
    );
  return out;
}
