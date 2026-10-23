/**
 * Observability (HW-605): structured logs that always carry the run and persona ids, and an error
 * tracker interface. The default transport writes one JSON object per line to stdout; Sentry plugs
 * in through `sentryTracker` once a DSN exists (owner inbox: accounts). Nothing here makes network
 * calls by itself.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogFields {
  runId?: string;
  personaKey?: string;
  workspaceId?: string;
  [key: string]: unknown;
}

export interface LogRecord extends LogFields {
  level: LogLevel;
  msg: string;
  time: string;
}

export type LogTransport = (record: LogRecord) => void;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  /** A logger whose records all carry `fields` (e.g. `{ runId, personaKey }`). */
  child(fields: LogFields): Logger;
}

export function createLogger(transport: LogTransport = jsonLines, base: LogFields = {}): Logger {
  const write = (level: LogLevel, msg: string, fields: LogFields = {}) => {
    try {
      transport({ time: new Date().toISOString(), level, msg, ...base, ...fields });
    } catch {
      // A broken log transport must never break a run.
    }
  };
  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
    child: (fields) => createLogger(transport, { ...base, ...fields }),
  };
}

/** One JSON object per line on stdout (stderr for errors): what log collectors expect. */
export const jsonLines: LogTransport = (r) => {
  const line = `${JSON.stringify(r)}\n`;
  if (r.level === 'error') process.stderr.write(line);
  else process.stdout.write(line);
};

/** Keeps records in memory; for tests. */
export function memoryTransport(): LogTransport & { records: LogRecord[] } {
  const records: LogRecord[] = [];
  return Object.assign((r: LogRecord) => void records.push(r), { records });
}

/** Turns an error into plain fields for a log record. */
export function errorFields(e: unknown): { error: string; errorName?: string; stack?: string } {
  if (e instanceof Error) {
    const cause = e.cause instanceof Error ? `; caused by ${e.cause.message}` : '';
    return {
      error: `${e.message}${cause}`,
      errorName: e.name,
      ...(e.stack ? { stack: e.stack } : {}),
    };
  }
  return { error: String(e) };
}

export interface ErrorTracker {
  captureException(error: unknown, context: LogFields): void;
}

/** Default stand-in: errors go to the log as `error` records with the stack. */
export function logErrorTracker(log: Logger): ErrorTracker {
  return {
    captureException: (e, context) => log.error('exception', { ...context, ...errorFields(e) }),
  };
}

/** The subset of `@sentry/node` that Hallway uses; pass the real module once a DSN is set up. */
export interface SentryLike {
  captureException(
    error: unknown,
    hint: { tags?: Record<string, string>; extra?: Record<string, unknown> },
  ): unknown;
}

/** Sends errors to Sentry, tagged with run, persona and workspace so they can be searched. */
export function sentryTracker(sentry: SentryLike): ErrorTracker {
  return {
    captureException: (e, { runId, personaKey, workspaceId, ...extra }) => {
      const tags: Record<string, string> = {};
      if (runId) tags.run_id = runId;
      if (personaKey) tags.persona_key = personaKey;
      if (workspaceId) tags.workspace_id = workspaceId;
      try {
        sentry.captureException(e, { tags, extra });
      } catch {
        // Error tracking must never break a run.
      }
    },
  };
}
