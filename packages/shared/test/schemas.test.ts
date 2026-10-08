import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  AnswerKey,
  Bug,
  Credential,
  Evidence,
  FrustrationRule,
  Issue,
  MergedIssue,
  Persona,
  PersonaConstraints,
  PersonaOutcome,
  PersonaOutcomeRow,
  Report,
  RunConfig,
  RunLimits,
  Step,
  Usage,
} from '../src';

const constraints = { viewport: { width: 375, height: 812 }, isMobile: true, network: '4g' };
const persona = {
  id: 'impatient-mobile',
  name: 'Impatient mobile user',
  summary: 'Skims, taps fast, gives up quickly.',
  personality: 'You are on your phone between meetings and have no patience for long forms.',
  constraints,
};
const issue = {
  id: 'i1',
  personaId: 'impatient-mobile',
  stepIdx: 3,
  severity: 'major',
  category: 'functional',
  title: 'Sign-up button does nothing',
  detail: 'Tapped Sign up once; nothing happened.',
};
const outcome = { status: 'succeeded', reason: 'Created a task.' };
const bug = {
  id: 'double-click-signup',
  flag: 'double-click-signup',
  title: 'Sign-up button only responds to a double-click',
  category: 'functional',
  severity: 'blocker',
  route: '/signup',
  personas: ['impatient-mobile'],
  repro: ['Open /signup', 'Fill the form', 'Click Sign up once'],
  expected: 'Account is created',
  actual: 'Nothing happens',
};
const evidence = { personaId: 'impatient-mobile', issueId: 'i1', stepIdx: 3 };
const merged = {
  id: 'm1',
  severity: 'major',
  category: 'functional',
  title: 'Sign-up button does nothing',
  detail: 'Two personas could not sign up with a single click.',
  personas: ['impatient-mobile'],
  evidence: [evidence],
  score: 4,
};
const row = {
  personaId: 'impatient-mobile',
  name: 'Impatient mobile user',
  outcome,
  issueCount: 1,
  steps: 12,
  costUsd: 0.4,
};

type Case = { name: string; schema: z.ZodType; valid: unknown; invalid: unknown };

const cases: Case[] = [
  {
    name: 'PersonaConstraints',
    schema: PersonaConstraints,
    valid: constraints,
    invalid: { ...constraints, inputMode: 'telepathy' },
  },
  {
    name: 'FrustrationRule',
    schema: FrustrationRule,
    valid: { maxRetriesPerAction: 1 },
    invalid: { maxRetriesPerAction: -1 },
  },
  { name: 'Persona', schema: Persona, valid: persona, invalid: { ...persona, id: 'Not A Slug' } },
  { name: 'RunLimits', schema: RunLimits, valid: { maxSteps: 10 }, invalid: { maxSteps: 0 } },
  {
    name: 'Credential',
    schema: Credential,
    valid: { field: 'password', value: 'hunter2' },
    invalid: { field: 'Password!', value: '' },
  },
  {
    name: 'RunConfig',
    schema: RunConfig,
    valid: { url: 'http://localhost:4100', goal: 'Create a task', allowlist: ['localhost:4100'] },
    invalid: { url: 'not a url', goal: 'Create a task', allowlist: [] },
  },
  {
    name: 'Step',
    schema: Step,
    valid: {
      idx: 0,
      tool: 'click',
      input: { ref: 'e3' },
      resultSummary: 'ok',
      at: '2026-11-26T10:00:00Z',
    },
    invalid: { idx: 0, tool: 'teleport', input: {}, resultSummary: 'ok', at: 'yesterday' },
  },
  { name: 'Issue', schema: Issue, valid: issue, invalid: { ...issue, severity: 'catastrophic' } },
  {
    name: 'PersonaOutcome',
    schema: PersonaOutcome,
    valid: { status: 'blocked', reason: 'Ran out of steps', blockedBy: 'max_steps' },
    invalid: { status: 'blocked', reason: 'No reason given for the block' },
  },
  {
    name: 'Usage',
    schema: Usage,
    valid: {
      model: 'claude-opus-5-5',
      turns: 2,
      inputTokens: 10,
      outputTokens: 5,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      costUsd: 0.01,
    },
    invalid: { model: 'claude-opus-5-5', turns: -1 },
  },
  { name: 'Evidence', schema: Evidence, valid: evidence, invalid: { ...evidence, stepIdx: 1.5 } },
  { name: 'MergedIssue', schema: MergedIssue, valid: merged, invalid: { ...merged, evidence: [] } },
  {
    name: 'PersonaOutcomeRow',
    schema: PersonaOutcomeRow,
    valid: row,
    invalid: { ...row, costUsd: -1 },
  },
  {
    name: 'Report',
    schema: Report,
    valid: { summary: 'One major issue.', issues: [merged], personaOutcomes: [row] },
    invalid: { summary: 'Nothing ran.', issues: [], personaOutcomes: [] },
  },
  { name: 'Bug', schema: Bug, valid: bug, invalid: { ...bug, route: 'signup' } },
  {
    name: 'AnswerKey',
    schema: AnswerKey,
    valid: { app: 'demo-buggy', bugs: [bug] },
    invalid: { app: 'demo-buggy', bugs: [bug, bug] },
  },
];

describe.each(cases)('$name', ({ schema, valid, invalid }) => {
  it('accepts the valid fixture', () => {
    const r = schema.safeParse(valid);
    expect(r.error?.issues ?? []).toEqual([]);
  });
  it('rejects the invalid fixture', () => {
    expect(schema.safeParse(invalid).success).toBe(false);
  });
});

describe('defaults', () => {
  it('fills persona and run defaults', () => {
    const p = Persona.parse(persona);
    expect(p.constraints.inputMode).toBe('mouse');
    expect(p.constraints.locale).toBe('en-US');
    expect(p.frustration.maxRetriesPerAction).toBe(2);
    const r = RunConfig.parse({
      url: 'http://localhost:4100',
      goal: 'Sign up',
      allowlist: ['localhost'],
    });
    expect(r.limits.maxSteps).toBe(40);
    expect(r.blockPaymentUrls).toBe(true);
  });
  it('rejects unknown keys so typos surface', () => {
    expect(Persona.safeParse({ ...persona, personallity: 'x' }).success).toBe(false);
  });
});

describe('scenarios', () => {
  it('renders the URL template and refuses unfilled placeholders', async () => {
    const { Scenario, renderTemplate, ScenarioTemplateError } = await import('../src');
    const s = Scenario.parse({
      name: 'signup-flow',
      url: '{{preview_url}}/signup',
      goal: 'Sign up',
      personas: ['keyboard-only'],
    });
    expect(renderTemplate(s.url, { preview_url: 'https://pr-12.example.app' })).toBe(
      'https://pr-12.example.app/signup',
    );
    expect(() => renderTemplate(s.url, {})).toThrow(ScenarioTemplateError);
    expect(Scenario.safeParse({ ...s, personas: [] }).success).toBe(false);
  });
});
