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
