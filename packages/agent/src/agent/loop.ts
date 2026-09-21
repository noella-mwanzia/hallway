import { randomUUID } from 'node:crypto';
import {
  type BlockedReason,
  type Issue,
  type Persona,
  type PersonaOutcome,
  type RunConfig,
  type Step,
  type ToolName,
  type Usage,
} from '@hallway/shared';
import { LocalPlaywrightSession, type BrowserSession, type SessionArtifacts } from '../browser';
import {
  costUsd,
  estimateTokens,
  type Effort,
  type Message,
  type ModelClient,
  type ToolResultBlock,
  type ToolUseBlock,
} from '../model';
import { PageSnapshotter, type SnapshotOptions } from '../snapshot';
import { NullScreenshotSink, Toolbox, toolDefinitions, type ScreenshotSink } from '../tools';
import { personaBrief, SYSTEM_PROMPT } from './prompt';
import { makeRedactor, redactDeep } from './redact';

export const DEFAULT_MODEL = 'claude-opus-5-5';

export interface TurnInfo {
  turn: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  costUsd: number;
  stopReason: string;
}

/** Everything a persona run emits while it runs. All values are already redacted. */
export interface RunObserver {
  onStep?(step: Step): void | Promise<void>;
  onIssue?(issue: Issue): void | Promise<void>;
  onTurn?(turn: TurnInfo): void | Promise<void>;
  onLog?(line: string): void;
}

export interface RunPersonaOptions {
  config: RunConfig;
  persona: Persona;
  model: ModelClient;
  modelId?: string;
  effort?: Effort;
  maxTokensPerTurn?: number;
  /** Where trace, video and screenshots go. */
  artifactsDir?: string;
  screenshots?: ScreenshotSink;
  headed?: boolean;
  observer?: RunObserver;
  snapshotOptions?: SnapshotOptions;
  /** Replaces the system prompt (prompt experiments, HW-204). Keep it identical across a cast for caching. */
  systemPrompt?: string;
  /** Use an existing browser session (tests, hosted browsers). It is not closed by the loop. */
  session?: BrowserSession;
  /** Clock, for tests. */
  now?: () => number;
  /** Called once the browser is up (live view). May return a cleanup run when the session ends. */
  onSession?: (
    session: BrowserSession,
  ) => Promise<(() => Promise<void>) | void> | (() => Promise<void>) | void;
}

export interface PersonaRunResult {
  personaId: string;
  outcome: PersonaOutcome;
  steps: Step[];
  issues: Issue[];
  usage: Usage;
  artifacts: SessionArtifacts;
  startedAt: string;
  endedAt: string;
  /** The conversation, redacted. Images are replaced by a placeholder. */
  transcript: Message[];
}

class Stop extends Error {
  constructor(readonly outcome: PersonaOutcome) {
    super(outcome.reason);
  }
}
const blocked = (blockedBy: BlockedReason, reason: string): Stop =>
  new Stop({ status: 'blocked', blockedBy, reason });

export async function runPersona(opts: RunPersonaOptions): Promise<PersonaRunResult> {
  const { config, persona, model, observer } = opts;
  const now = opts.now ?? Date.now;
  const modelId = opts.modelId ?? DEFAULT_MODEL;
  const limits = config.limits;
  const redact = makeRedactor(config.credentials);
  const started = now();
  const deadline = started + limits.maxWallClockMs;
  const log = (line: string) => observer?.onLog?.(redact(line));

  const steps: Step[] = [];
  const issues: Issue[] = [];
  const usage: Usage = {
    model: modelId,
    turns: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
    costUsd: 0,
  };
  let budgetUsed = 0;
  let outcome: PersonaOutcome | undefined;
  const messages: Message[] = [];

  const ownSession = !opts.session;
  const session =
    opts.session ??
    (await LocalPlaywrightSession.start({
      constraints: persona.constraints,
      allowlist: config.allowlist,
      blockPaymentUrls: config.blockPaymentUrls,
      ...(opts.artifactsDir ? { artifactsDir: opts.artifactsDir } : {}),
      ...(opts.headed ? { headed: true } : {}),
      ...(config.storageState ? { storageState: config.storageState } : {}),
    }));
  const stopLive = await Promise.resolve(opts.onSession?.(session)).catch(() => undefined);
  const snapshotter = new PageSnapshotter(session.page);
  const toolbox = new Toolbox({
    session,
    snapshotter,
    personaId: persona.id,
    allowlist: config.allowlist,
    blockPaymentUrls: config.blockPaymentUrls,
    credentials: config.credentials,
    screenshots: opts.screenshots ?? new NullScreenshotSink(),
    stepIdx: () => steps.length,
    ...(opts.snapshotOptions ? { snapshotOptions: opts.snapshotOptions } : {}),
  });
  const tools = toolDefinitions({ credentials: config.credentials.length > 0 });

  const recordStep = async (s: Omit<Step, 'idx' | 'at'> & { startedAt: number }) => {
    const { startedAt, ...rest } = s;
    const step: Step = redactDeep(
      {
        ...rest,
        idx: steps.length,
        at: new Date(startedAt).toISOString(),
        durationMs: Math.max(0, now() - startedAt),
      },
      redact,
    );
    steps.push(step);
    await observer?.onStep?.(step);
    return step;
  };

  let artifacts: SessionArtifacts = {};
  try {
    // Step 0: the harness opens the start URL.
    const t0 = now();
    const first = await toolbox.run('navigate', { url: config.url });
    await recordStep({
      tool: 'navigate',
      input: { url: config.url },
      resultSummary: first.summary,
      isError: first.isError,
      url: session.page.url(),
      startedAt: t0,
    });
    if (first.isError) throw blocked('error', `Could not open ${config.url}: ${first.summary}`);
    const snap = await snapshotter.take(opts.snapshotOptions);
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: personaBrief(persona, config) },
        { type: 'text', text: redact(`The page is open. Here is what you see:\n\n${snap.text}`) },
      ],
    });

    let nudges = 0;
    let cutOff = 0;
    for (let turn = 0; ; turn++) {
      if (now() >= deadline)
        throw blocked(
          'timeout',
          `Ran out of time (${Math.round(limits.maxWallClockMs / 1000)} s limit).`,
        );
      const remaining = deadline - now();
      const response = await model
        .create(
          {
            model: modelId,
            system: opts.systemPrompt ?? SYSTEM_PROMPT,
            messages,
            tools,
            max_tokens: opts.maxTokensPerTurn ?? 4096,
            effort: opts.effort ?? 'medium',
            taskBudgetTokens: limits.taskBudgetTokens,
          },
          { signal: AbortSignal.timeout(Math.max(1, remaining)) },
        )
        .catch((e: unknown) => {
          if (now() >= deadline || (e instanceof Error && e.name === 'TimeoutError')) {
            throw blocked(
              'timeout',
              `Ran out of time (${Math.round(limits.maxWallClockMs / 1000)} s limit).`,
            );
          }
          throw blocked(
            'error',
            `Model call failed: ${e instanceof Error ? e.message : String(e)}`,
          );
        });

      const u = response.usage;
      const turnCost = costUsd(response.model, u);
      usage.turns += 1;
      usage.inputTokens += u.input_tokens;
      usage.outputTokens += u.output_tokens;
      usage.cacheReadInputTokens += u.cache_read_input_tokens;
      usage.cacheCreationInputTokens += u.cache_creation_input_tokens;
      usage.costUsd = Math.round((usage.costUsd + turnCost) * 1e6) / 1e6;
      budgetUsed += u.output_tokens;
      await observer?.onTurn?.({
        turn,
        inputTokens: u.input_tokens,
        outputTokens: u.output_tokens,
        cacheReadInputTokens: u.cache_read_input_tokens,
        cacheCreationInputTokens: u.cache_creation_input_tokens,
        costUsd: turnCost,
        stopReason: response.stop_reason,
      });
      log(
        `turn ${turn}: ${u.input_tokens} in, ${u.output_tokens} out, cache read ${u.cache_read_input_tokens}, $${turnCost.toFixed(4)} (${response.stop_reason})`,
      );

      messages.push({ role: 'assistant', content: response.content });
      if (response.stop_reason === 'refusal')
        throw blocked('refusal', 'The model declined to continue this session.');
      if (usage.costUsd >= limits.maxCostUsd)
        throw blocked(
          'budget',
          `Spent $${usage.costUsd.toFixed(2)}, over the $${limits.maxCostUsd.toFixed(2)} cap for one persona.`,
        );

      const toolUses = response.content.filter((b): b is ToolUseBlock => b.type === 'tool_use');
      if (response.stop_reason === 'max_tokens' && toolUses.length === 0) {
        if (++cutOff > 1)
          throw blocked('max_tokens', 'The model ran out of output tokens twice in a row.');
        messages.push({
          role: 'user',
          content: 'Your last message was cut off. Keep your thinking short and call one tool.',
        });
        continue;
      }
      if (toolUses.length === 0) {
        if (++nudges > 2)
          throw blocked('error', 'The model stopped calling tools without finishing.');
        messages.push({
          role: 'user',
          content: 'Use a tool to continue. Call finish when you are done.',
        });
        continue;
      }
      nudges = 0;
      cutOff = 0;

      const thought = response.content
        .filter((b) => b.type === 'text')
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join(' ')
        .trim();
      const results: ToolResultBlock[] = [];
      for (const [i, use] of toolUses.entries()) {
        if (outcome) {
          results.push({
            type: 'tool_result',
            tool_use_id: use.id,
            content: 'Not run: the session already finished.',
            is_error: true,
          });
          continue;
        }
        if (steps.length > limits.maxSteps)
          throw blocked('max_steps', `Used all ${limits.maxSteps} steps without finishing.`);
        if (now() >= deadline)
          throw blocked(
            'timeout',
            `Ran out of time (${Math.round(limits.maxWallClockMs / 1000)} s limit).`,
          );
        const t = now();
        const out = await toolbox.run(use.name, use.input);
        const step = await recordStep({
          tool: (isToolName(use.name) ? use.name : 'snapshot') as ToolName,
          input: use.input,
          resultSummary: out.summary.slice(0, 4000),
          isError: out.isError,
          url: out.url ?? session.page.url(),
          startedAt: t,
          ...(i === 0 && thought ? { thought: thought.slice(0, 2000) } : {}),
          ...(out.screenshotKey ? { screenshotKey: out.screenshotKey } : {}),
        });
        if (out.issue) {
          const issue: Issue = redactDeep(
            { ...out.issue, id: `${persona.id}-${issues.length + 1}`, stepIdx: step.idx },
            redact,
          );
          issues.push(issue);
          await observer?.onIssue?.(issue);
        }
        if (out.finish)
          outcome = {
            status: out.finish.outcome,
            reason: redact(out.finish.reason),
            ...(out.finish.outcome === 'blocked' ? { blockedBy: 'error' as const } : {}),
          };
        budgetUsed += estimateTokens(out.summary);
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          is_error: out.isError,
          content: out.imageBase64
            ? [
                { type: 'text', text: redact(out.summary) },
                {
                  type: 'image',
                  source: { type: 'base64', media_type: 'image/png', data: out.imageBase64 },
                },
              ]
            : redact(out.summary),
        });
      }
      messages.push({ role: 'user', content: results });
      if (outcome) break;
      if (steps.length > limits.maxSteps)
        throw blocked('max_steps', `Used all ${limits.maxSteps} steps without finishing.`);
      if (budgetUsed >= limits.taskBudgetTokens)
        throw blocked('task_budget', `Used the task budget of ${limits.taskBudgetTokens} tokens.`);
    }
  } catch (e) {
    if (e instanceof Stop) outcome = e.outcome;
    else
      outcome = {
        status: 'blocked',
        blockedBy: 'error',
        reason: `Run failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`,
      };
    log(`stopped: ${outcome.reason}`);
  } finally {
    if (stopLive) await stopLive().catch(() => undefined);
    if (ownSession) artifacts = await session.close();
  }

  return {
    personaId: persona.id,
    outcome: redactDeep(outcome!, redact),
    steps,
    issues,
    usage,
    artifacts,
    startedAt: new Date(started).toISOString(),
    endedAt: new Date(now()).toISOString(),
    transcript: redactDeep(stripImages(messages), redact),
  };
}

const TOOL_NAMES = new Set<string>([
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
const isToolName = (n: string): n is ToolName => TOOL_NAMES.has(n);

function stripImages(messages: Message[]): Message[] {
  return messages.map((m) =>
    m.role === 'user' && Array.isArray(m.content)
      ? {
          role: 'user',
          content: m.content.map((b) =>
            b.type === 'tool_result' && Array.isArray(b.content)
              ? {
                  ...b,
                  content: b.content.map((c) =>
                    c.type === 'image' ? { type: 'text' as const, text: '[screenshot]' } : c,
                  ),
                }
              : b,
          ),
        }
      : m,
  );
}

export const newRunId = () =>
  `run-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${randomUUID().slice(0, 6)}`;
