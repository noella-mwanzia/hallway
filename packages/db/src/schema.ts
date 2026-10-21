import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Persona, PersonaOutcome, Report, RunConfig, Scenario, Usage } from '@hallway/shared';

export const runStatus = pgEnum('run_status', [
  'queued',
  'running',
  'synthesizing',
  'succeeded',
  'failed',
  'cancelled',
]);
export const personaStatus = pgEnum('persona_status', ['queued', 'running', 'done', 'failed']);

/** A target app: where runs go and which domains personas may visit. */
export const apps = pgTable('apps', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull(),
  allowlist: jsonb('allowlist').$type<string[]>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const runs = pgTable(
  'runs',
  {
    id: text('id').primaryKey(),
    appId: uuid('app_id').references(() => apps.id, { onDelete: 'set null' }),
    /** The saved scenario this run came from, if any (HW-501). */
    scenarioName: text('scenario_name'),
    /** Tenancy (HW-601): every user-facing query is scoped to a workspace. */
    workspaceId: text('workspace_id').notNull().default('default'),
    url: text('url').notNull(),
    goal: text('goal').notNull(),
    status: runStatus('status').notNull().default('queued'),
    config: jsonb('config_json').$type<RunConfig>().notNull(),
    report: jsonb('report_json').$type<Report>(),
    error: text('error'),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('runs_created_idx').on(t.createdAt)],
);

/** One cast member in one run. */
export const personas = pgTable(
  'personas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: text('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    personaKey: text('persona_key').notNull(),
    name: text('name').notNull(),
    profile: jsonb('profile_json').$type<Persona>().notNull(),
    status: personaStatus('status').notNull().default('queued'),
    outcome: jsonb('outcome_json').$type<PersonaOutcome>(),
    usage: jsonb('usage_json').$type<Usage>(),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    traceKey: text('trace_key'),
    videoKey: text('video_key'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('personas_run_key_idx').on(t.runId, t.personaKey)],
);

export const steps = pgTable(
  'steps',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    personaId: uuid('persona_id')
      .notNull()
      .references(() => personas.id, { onDelete: 'cascade' }),
    idx: integer('idx').notNull(),
    tool: text('tool').notNull(),
    input: jsonb('input_json').$type<Record<string, unknown>>().notNull(),
    resultSummary: text('result_summary').notNull(),
    isError: boolean('is_error').notNull().default(false),
    url: text('url'),
    thought: text('thought'),
    screenshotKey: text('screenshot_key'),
    at: timestamp('at', { withTimezone: true }).notNull(),
    durationMs: integer('duration_ms'),
  },
  (t) => [uniqueIndex('steps_persona_idx_idx').on(t.personaId, t.idx)],
);

export const issues = pgTable(
  'issues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The issue's id within its run, e.g. `careful-first-timer-2`. */
    issueKey: text('issue_key').notNull(),
    personaId: uuid('persona_id')
      .notNull()
      .references(() => personas.id, { onDelete: 'cascade' }),
    runId: text('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    stepIdx: integer('step_idx').notNull(),
    severity: text('severity').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    detail: text('detail').notNull(),
    ref: text('ref'),
    url: text('url'),
    screenshotKey: text('screenshot_key'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    uniqueIndex('issues_run_key_idx').on(t.runId, t.issueKey),
    index('issues_run_idx').on(t.runId),
  ],
);

export type AppRow = typeof apps.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type PersonaRow = typeof personas.$inferSelect;
export type StepRow = typeof steps.$inferSelect;
export type IssueRow = typeof issues.$inferSelect;

/** Custom personas made in the dashboard (HW-407). Built-ins live in packages/agent/personas. */
export const customPersonas = pgTable(
  'custom_personas',
  {
    workspaceId: text('workspace_id').notNull().default('default'),
    id: text('id').notNull(),
    profile: jsonb('profile_json').$type<Persona>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.id] })],
);
export type CustomPersonaRow = typeof customPersonas.$inferSelect;

/** Saved scenarios (HW-501). */
export const scenarios = pgTable(
  'scenarios',
  {
    workspaceId: text('workspace_id').notNull().default('default'),
    name: text('name').notNull(),
    spec: jsonb('spec_json').$type<Scenario>().notNull(),
    baselineRunId: text('baseline_run_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.name] })],
);
export type ScenarioRow = typeof scenarios.$inferSelect;

/** "Won't fix" / "false positive" decisions that carry across runs of a scenario (HW-502). */
export const dismissals = pgTable(
  'dismissals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: text('workspace_id').notNull().default('default'),
    scenarioName: text('scenario_name').notNull(),
    title: text('title').notNull(),
    category: text('category').notNull(),
    route: text('route').notNull(),
    reason: text('reason').$type<'wont_fix' | 'false_positive'>().notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('dismissals_scenario_idx').on(t.scenarioName)],
);
export type DismissalRow = typeof dismissals.$inferSelect;

/** API keys (HW-503). Only a SHA-256 hash and a short prefix are stored; the key is shown once. */
export const apiKeys = pgTable('api_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: text('workspace_id').notNull().default('default'),
  name: text('name').notNull(),
  prefix: text('prefix').notNull(),
  hash: text('hash').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});
export type ApiKeyRow = typeof apiKeys.$inferSelect;

// ---------------------------------------------------------------- accounts (HW-601)

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  /** scrypt: `salt:hash`, both hex. */
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export type UserRow = typeof users.$inferSelect;

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** HW-603: no new runs once this month's spend reaches it. */
  monthlyCapUsd: doublePrecision('monthly_cap_usd').notNull().default(50),
  /** HW-603: dollar cap for a single run. */
  runCapUsd: doublePrecision('run_cap_usd').notNull().default(10),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
export type WorkspaceRow = typeof workspaces.$inferSelect;

export const memberships = pgTable(
  'memberships',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    role: text('role').$type<'owner' | 'member'>().notNull().default('member'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workspaceId] })],
);

/** Server-side sessions: the cookie holds a random token; only its hash is stored. */
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invites = pgTable('invites', {
  tokenHash: text('token_hash').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
});

/** Domains a workspace has proven it controls (HW-602). Runs may only target these. */
export const domains = pgTable(
  'domains',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    domain: text('domain').notNull(),
    token: text('token').notNull(),
    method: text('method').$type<'dns' | 'file' | 'meta'>(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.domain] })],
);
export type DomainRow = typeof domains.$inferSelect;
