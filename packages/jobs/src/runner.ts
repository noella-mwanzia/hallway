/**
 * In-process stand-in for Trigger.dev (decision 011): the same task names, a concurrency limit
 * per task, retries only for infrastructure failures, and a max duration per run of a task.
 * The Trigger.dev task files in `src/trigger/` wrap the same task functions for deployment.
 */

export const TASK_NAMES = ['run.orchestrate', 'persona.run', 'run.synthesize'] as const;
export type TaskName = (typeof TASK_NAMES)[number];

/** Something outside the agent broke (browser launch, database, storage): worth a retry. */
export class InfraError extends Error {
  constructor(
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'InfraError';
  }
}

export class TaskTimeoutError extends Error {
  constructor(task: string, ms: number) {
    super(`${task} ran longer than its ${Math.round(ms / 1000)} s limit.`);
    this.name = 'TaskTimeoutError';
  }
}

export interface TaskOptions<P> {
  /** Maximum time for one attempt. */
  maxDurationMs?: (payload: P) => number;
  /** Attempts in total for infrastructure failures (agent outcomes never throw, so never retry). */
  maxAttempts?: number;
}

type Handler<P, R> = (payload: P, ctx: { attempt: number; runner: JobRunner }) => Promise<R>;

class Semaphore {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  maxSeen = 0;
  constructor(private readonly limit: number) {}
  async acquire(): Promise<void> {
    if (this.active >= this.limit) await new Promise<void>((r) => this.waiting.push(r));
    this.active += 1;
    this.maxSeen = Math.max(this.maxSeen, this.active);
  }
  release(): void {
    this.active -= 1;
    this.waiting.shift()?.();
  }
}

export interface JobRunnerOptions {
  concurrency?: Partial<Record<TaskName, number>>;
  retryBackoffMs?: number;
  onEvent?: (e: {
    task: TaskName;
    event: 'start' | 'retry' | 'done' | 'failed' | 'timeout';
    attempt: number;
    error?: string;
  }) => void;
}

export class JobRunner {
  private readonly handlers = new Map<
    TaskName,
    { fn: Handler<never, unknown>; opts: TaskOptions<never> }
  >();
  readonly semaphores: Record<TaskName, Semaphore>;

  constructor(private readonly opts: JobRunnerOptions = {}) {
    this.semaphores = Object.fromEntries(
      TASK_NAMES.map((t) => [
        t,
        new Semaphore(opts.concurrency?.[t] ?? (t === 'persona.run' ? 5 : 10)),
      ]),
    ) as Record<TaskName, Semaphore>;
  }

  register<P, R>(task: TaskName, fn: Handler<P, R>, opts: TaskOptions<P> = {}): this {
    this.handlers.set(task, {
      fn: fn as Handler<never, unknown>,
      opts: opts as TaskOptions<never>,
    });
    return this;
  }

  /** Runs a task (queued behind its concurrency limit), retrying infrastructure failures. */
  async trigger<R = unknown>(task: TaskName, payload: unknown): Promise<R> {
    const h = this.handlers.get(task);
    if (!h) throw new Error(`No handler registered for ${task}.`);
    const maxAttempts = h.opts.maxAttempts ?? (task === 'persona.run' ? 3 : 1);
    const sem = this.semaphores[task];
    for (let attempt = 1; ; attempt++) {
      await sem.acquire();
      this.opts.onEvent?.({ task, event: 'start', attempt });
      try {
        const work = h.fn(payload as never, { attempt, runner: this });
        const ms = h.opts.maxDurationMs?.(payload as never);
        const result =
          ms === undefined
            ? await work
            : await withTimeout(work, ms, () => new TaskTimeoutError(task, ms));
        this.opts.onEvent?.({ task, event: 'done', attempt });
        return result as R;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (e instanceof TaskTimeoutError) {
          this.opts.onEvent?.({ task, event: 'timeout', attempt, error: msg });
          throw e;
        }
        if (e instanceof InfraError && attempt < maxAttempts) {
          this.opts.onEvent?.({ task, event: 'retry', attempt, error: msg });
          await new Promise((r) => setTimeout(r, (this.opts.retryBackoffMs ?? 500) * attempt));
          continue;
        }
        this.opts.onEvent?.({ task, event: 'failed', attempt, error: msg });
        throw e;
      } finally {
        sem.release();
      }
    }
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, err: () => Error): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => (timer = setTimeout(() => reject(err()), ms))),
  ]).finally(() => clearTimeout(timer));
}
