import { z } from 'zod';
import { IssueCategory, Severity as SeveritySchema } from '@hallway/shared';
import type { ModelClient } from '../model';
import {
  Report,
  SEVERITY_WEIGHT,
  type Issue,
  type PersonaOutcome,
  type Severity,
} from '@hallway/shared';

export interface SynthesisInput {
  goal: string;
  personas: {
    personaId: string;
    name: string;
    outcome: PersonaOutcome;
    steps: number;
    costUsd: number;
  }[];
  issues: Issue[];
}

/** Turns every persona's raw issues into one ranked report (`Report` schema). */
export interface Synthesizer {
  readonly kind: 'heuristic' | 'model';
  synthesize(input: SynthesisInput): Promise<Report>;
}

const SEVERITY_ORDER: Severity[] = ['blocker', 'major', 'minor', 'nit'];
const STOP = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'to',
  'of',
  'on',
  'in',
  'and',
  'or',
  'with',
  'for',
  'it',
  'not',
  'no',
  'does',
  'only',
  'my',
  'i',
  'can',
  't',
  'be',
]);
const tokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w)),
  );
function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter === 0 ? 0 : inter / (a.size + b.size - inter);
}
const pathOf = (u?: string) => {
  try {
    return u ? new URL(u).pathname : '';
  } catch {
    return '';
  }
};

export function rankScore(severity: Severity, personaCount: number): number {
  return SEVERITY_WEIGHT[severity] * personaCount;
}

/**
 * Offline synthesizer (no model): merges issues on the same page whose titles share most of
 * their words, ranks by severity × personas, and writes a plain summary. The model synthesizer
 * (HW-305) does the same job with judgment.
 */
export class HeuristicSynthesizer implements Synthesizer {
  readonly kind = 'heuristic' as const;

  async synthesize(input: SynthesisInput): Promise<Report> {
    const groups: Issue[][] = [];
    for (const issue of input.issues) {
      const t = tokens(`${issue.title}`);
      const g = groups.find((grp) =>
        grp.some((o) => pathOf(o.url) === pathOf(issue.url) && jaccard(tokens(o.title), t) >= 0.4),
      );
      if (g) g.push(issue);
      else groups.push([issue]);
    }
    const merged = groups.map((g, n) => {
      const severity = SEVERITY_ORDER.find((s) => g.some((i) => i.severity === s))!;
      const lead = g.find((i) => i.severity === severity)!;
      const personas = [...new Set(g.map((i) => i.personaId))].sort();
      return {
        id: `m${n + 1}`,
        severity,
        category: lead.category,
        title: lead.title,
        detail: lead.detail,
        personas,
        evidence: g.map((i) => ({ personaId: i.personaId, issueId: i.id, stepIdx: i.stepIdx })),
        score: rankScore(severity, personas.length),
      };
    });
    merged.sort(
      (a, b) =>
        b.score - a.score ||
        SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
    );
    merged.forEach((m, i) => (m.id = `m${i + 1}`));
    const ok = input.personas.filter((p) => p.outcome.status === 'succeeded').length;
    const top = merged[0];
    const summary = `${ok} of ${input.personas.length} personas reached the goal ("${input.goal}"). ${merged.length} distinct issue${merged.length === 1 ? '' : 's'} from ${input.issues.length} report${input.issues.length === 1 ? '' : 's'}${top ? `; the most serious: ${top.title} (${top.severity}, hit by ${top.personas.length}).` : '.'}`;
    return Report.parse({
      summary,
      issues: merged,
      personaOutcomes: input.personas.map((p) => ({
        personaId: p.personaId,
        name: p.name,
        outcome: p.outcome,
        issueCount: input.issues.filter((i) => i.personaId === p.personaId).length,
        steps: p.steps,
        costUsd: p.costUsd,
      })),
    });
  }
}

// ---------------------------------------------------------------- model synthesizer (HW-305)

export const SYNTH_SYSTEM = `You merge usability-test findings into one report. Several personas used the same web app and each reported issues. Group reports that describe the same underlying problem (same place, same symptom), even when worded differently. Don't merge different problems that happen to be on the same page.

For each group give a clear title, a detail that combines what the personas saw, the most fitting category and the highest justified severity. Then write a one-paragraph summary for the product team: did the personas reach the goal, and what matters most. Answer with JSON only.`;

const ModelSynthesis = z.strictObject({
  summary: z.string().min(1).max(3000),
  groups: z
    .array(
      z.strictObject({
        issue_ids: z.array(z.string().min(1)).min(1),
        title: z.string().min(3).max(200),
        detail: z.string().min(1).max(4000),
        category: IssueCategory,
        severity: SeveritySchema,
      }),
    )
    .min(0),
});

/**
 * One structured-output call (Opus in live runs, FakeModel offline). The model decides grouping,
 * wording and the summary; the code keeps the bookkeeping honest: every evidence link comes from
 * the issue ids, every issue lands in exactly one group, scores are computed, and persona outcomes
 * come from the data. Invalid output falls back to the heuristic synthesizer.
 */
export class ModelSynthesizer implements Synthesizer {
  readonly kind = 'model' as const;
  lastFallbackReason: string | undefined;

  constructor(
    private readonly model: ModelClient,
    private readonly modelId = 'claude-opus-5-5',
  ) {}

  async synthesize(input: SynthesisInput): Promise<Report> {
    this.lastFallbackReason = undefined;
    const fallback = async (why: string) => {
      this.lastFallbackReason = why;
      return new HeuristicSynthesizer().synthesize(input);
    };
    if (input.issues.length === 0) return new HeuristicSynthesizer().synthesize(input);
    const res = await this.model.create({
      model: this.modelId,
      system: SYNTH_SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Goal: ${input.goal}\n\nPersona outcomes:\n${JSON.stringify(
            input.personas.map((p) => ({
              persona: p.personaId,
              outcome: p.outcome.status,
              reason: p.outcome.reason,
            })),
            null,
            2,
          )}\n\nReported issues:\n${JSON.stringify(
            input.issues.map((i) => ({
              id: i.id,
              persona: i.personaId,
              severity: i.severity,
              category: i.category,
              title: i.title,
              detail: i.detail,
              page: pathOf(i.url),
            })),
            null,
            2,
          )}`,
        },
      ],
      max_tokens: 8000,
      effort: 'medium',
      outputSchema: z.toJSONSchema(ModelSynthesis, { target: 'draft-7' }) as Record<
        string,
        unknown
      >,
    });
    const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    let parsed;
    try {
      parsed = ModelSynthesis.safeParse(JSON.parse(text));
    } catch {
      return fallback('not JSON');
    }
    if (!parsed.success) return fallback('wrong shape');
    const byId = new Map(input.issues.map((i) => [i.id, i]));
    const seen = new Set<string>();
    for (const g of parsed.data.groups) {
      for (const id of g.issue_ids) {
        if (!byId.has(id)) return fallback(`unknown issue id ${id}`);
        if (seen.has(id)) return fallback(`issue ${id} in two groups`);
        seen.add(id);
      }
    }
    const groups = [...parsed.data.groups];
    // Anything the model left out still appears, on its own.
    for (const i of input.issues)
      if (!seen.has(i.id))
        groups.push({
          issue_ids: [i.id],
          title: i.title,
          detail: i.detail,
          category: i.category,
          severity: i.severity,
        });
    const merged = groups.map((g) => {
      const members = g.issue_ids.map((id) => byId.get(id)!);
      const personas = [...new Set(members.map((m) => m.personaId))].sort();
      return {
        id: '',
        severity: g.severity,
        category: g.category,
        title: g.title,
        detail: g.detail,
        personas,
        evidence: members.map((m) => ({
          personaId: m.personaId,
          issueId: m.id,
          stepIdx: m.stepIdx,
        })),
        score: rankScore(g.severity, personas.length),
      };
    });
    merged.sort(
      (a, b) =>
        b.score - a.score ||
        SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
    );
    merged.forEach((m, i) => (m.id = `m${i + 1}`));
    return Report.parse({
      summary: parsed.data.summary,
      issues: merged,
      personaOutcomes: input.personas.map((p) => ({
        personaId: p.personaId,
        name: p.name,
        outcome: p.outcome,
        issueCount: input.issues.filter((i) => i.personaId === p.personaId).length,
        steps: p.steps,
        costUsd: p.costUsd,
      })),
    });
  }
}
