import type { AnswerKey, Issue, Persona, PersonaOutcome } from '@hallway/shared';
import type { Match } from './matcher';

export type EvalMode = 'buggy' | 'clean';

/** One persona run inside an eval, with its issues already matched to bugs. */
export interface EvalRun {
  personaId: string;
  repeat: number;
  mode: EvalMode;
  outcome: PersonaOutcome;
  issues: Issue[];
  matches: Match[];
  costUsd: number;
  durationMs: number;
  dir?: string;
}

export interface PersonaMetrics {
  personaId: string;
  expected: string[];
  /** Mean over buggy runs of |found ∩ expected| / |expected|; null when nothing is expected. */
  recall: number | null;
  /** Matched issues / all issues, buggy and clean runs together (clean issues are all false positives). */
  precision: number | null;
  successBuggy: number;
  successClean: number;
  costPerRun: number;
  secondsPerRun: number;
  issuesPerRun: number;
}

export interface BugMetrics {
  bugId: string;
  /** Fraction of buggy runs by personas that expect this bug that found it. */
  hitRateExpected: number | null;
  /** In how many of the K repeats any persona found it. */
  repeatsFound: number;
  foundBy: string[];
}

export interface EvalMetrics {
  repeats: number;
  /** Mean over repeats of |bugs found by any persona| / |all bugs|. The gate number. */
  castRecall: number;
  /** All matched issues / all issues (clean-mode issues count as false positives). The gate number. */
  precision: number | null;
  falsePositivesClean: number;
  unmatchedBuggy: number;
  totalIssues: number;
  goalSuccessBuggy: number;
  goalSuccessClean: number;
  totalCostUsd: number;
  costPerBugFound: number | null;
  personas: PersonaMetrics[];
  bugs: BugMetrics[];
  /** The synthesized report scored the same way (HW-305), when the eval synthesizes. */
  report?: ReportMetrics;
}

export interface ReportMetrics {
  synthesizer: 'heuristic' | 'model';
  /** Mean over repeats of distinct bugs among the merged issues / all bugs. */
  recall: number;
  /** Merged issues matched to a bug / all merged issues. */
  precision: number | null;
  rawIssuesPerRepeat: number;
  mergedIssuesPerRepeat: number;
  /** Merged issues matched to a bug that another merged issue in the same report also matched. */
  duplicatesLeft: number;
}

const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

export function expectedBugs(
  key: AnswerKey,
  persona: Pick<Persona, 'id' | 'expectedBugs'>,
): string[] {
  const ids = new Set(key.bugs.map((b) => b.id));
  return [
    ...new Set([
      ...key.bugs.filter((b) => b.personas.includes(persona.id)).map((b) => b.id),
      ...persona.expectedBugs.filter((b) => ids.has(b)),
    ]),
  ].sort();
}

export const foundBugs = (run: EvalRun) =>
  new Set(run.matches.map((m) => m.bug_id).filter((b): b is string => b !== null));

export function computeMetrics(
  runs: readonly EvalRun[],
  key: AnswerKey,
  personas: readonly Pick<Persona, 'id' | 'expectedBugs'>[],
): EvalMetrics {
  const buggy = runs.filter((r) => r.mode === 'buggy');
  const clean = runs.filter((r) => r.mode === 'clean');
  const repeats = [...new Set(runs.map((r) => r.repeat))].sort((a, b) => a - b);

  const castRecall = mean(
    repeats.map((rep) => {
      const found = new Set(
        buggy.filter((r) => r.repeat === rep).flatMap((r) => [...foundBugs(r)]),
      );
      return found.size / key.bugs.length;
    }),
  );
  const matchedBuggy = buggy.reduce(
    (n, r) => n + r.matches.filter((m) => m.bug_id !== null).length,
    0,
  );
  const issuesBuggy = buggy.reduce((n, r) => n + r.issues.length, 0);
  const issuesClean = clean.reduce((n, r) => n + r.issues.length, 0);
  const finds = repeats.reduce(
    (n, rep) =>
      n + new Set(buggy.filter((r) => r.repeat === rep).flatMap((r) => [...foundBugs(r)])).size,
    0,
  );
  const totalCostUsd = runs.reduce((n, r) => n + r.costUsd, 0);

  const personaMetrics: PersonaMetrics[] = personas.map((p) => {
    const expected = expectedBugs(key, p);
    const pb = buggy.filter((r) => r.personaId === p.id);
    const pc = clean.filter((r) => r.personaId === p.id);
    const all = [...pb, ...pc];
    const tp = pb.reduce((n, r) => n + r.matches.filter((m) => m.bug_id !== null).length, 0);
    const issues = all.reduce((n, r) => n + r.issues.length, 0);
    return {
      personaId: p.id,
      expected,
      recall:
        expected.length === 0 || pb.length === 0
          ? null
          : mean(
              pb.map(
                (r) =>
                  [...foundBugs(r)].filter((b) => expected.includes(b)).length / expected.length,
              ),
            ),
      precision: ratio(tp, issues),
      successBuggy: mean(pb.map((r) => (r.outcome.status === 'succeeded' ? 1 : 0))),
      successClean: mean(pc.map((r) => (r.outcome.status === 'succeeded' ? 1 : 0))),
      costPerRun: mean(all.map((r) => r.costUsd)),
      secondsPerRun: mean(all.map((r) => r.durationMs / 1000)),
      issuesPerRun: mean(all.map((r) => r.issues.length)),
    };
  });

  const bugMetrics: BugMetrics[] = key.bugs.map((b) => {
    const relevant = buggy.filter(
      (r) =>
        b.personas.includes(r.personaId) ||
        personas.find((p) => p.id === r.personaId)?.expectedBugs.includes(b.id),
    );
    return {
      bugId: b.id,
      hitRateExpected:
        relevant.length === 0 ? null : mean(relevant.map((r) => (foundBugs(r).has(b.id) ? 1 : 0))),
      repeatsFound: repeats.filter((rep) =>
        buggy.some((r) => r.repeat === rep && foundBugs(r).has(b.id)),
      ).length,
      foundBy: [
        ...new Set(buggy.filter((r) => foundBugs(r).has(b.id)).map((r) => r.personaId)),
      ].sort(),
    };
  });

  return {
    repeats: repeats.length,
    castRecall,
    precision: ratio(matchedBuggy, issuesBuggy + issuesClean),
    falsePositivesClean: issuesClean,
    unmatchedBuggy: issuesBuggy - matchedBuggy,
    totalIssues: issuesBuggy + issuesClean,
    goalSuccessBuggy: mean(buggy.map((r) => (r.outcome.status === 'succeeded' ? 1 : 0))),
    goalSuccessClean: mean(clean.map((r) => (r.outcome.status === 'succeeded' ? 1 : 0))),
    totalCostUsd: Math.round(totalCostUsd * 1e6) / 1e6,
    costPerBugFound: finds === 0 ? null : totalCostUsd / finds,
    personas: personaMetrics,
    bugs: bugMetrics,
  };
}
