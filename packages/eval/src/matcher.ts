import { z } from 'zod';
import type { ModelClient } from '@hallway/agent';
import type { AnswerKey, Bug, Issue, Step } from '@hallway/shared';

/** One reported issue plus where it happened. */
export interface MatchInput {
  issue: Issue;
  /** The step the issue was reported at, for its URL. */
  step?: Step;
}

export const JudgeVerdict = z.strictObject({
  bug_id: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1).max(1000),
});
export type JudgeVerdict = z.infer<typeof JudgeVerdict>;

export interface Judge {
  readonly kind: 'heuristic' | 'model';
  judge(issue: Issue, candidates: readonly Bug[]): Promise<JudgeVerdict>;
}

export interface Match extends JudgeVerdict {
  issueId: string;
  personaId: string;
  judge: Judge['kind'];
  candidates: string[];
}

export function pathOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).pathname.replace(/\/+$/, '') || '/';
  } catch {
    return undefined;
  }
}

/**
 * Location first: bugs on the route where the issue was reported. If the route has no planted
 * bug (or the URL is unknown), every bug is a candidate and the judge decides on content alone.
 */
export function candidatesFor(key: AnswerKey, input: MatchInput): Bug[] {
  const path = pathOf(input.issue.url) ?? pathOf(input.step?.url);
  if (!path) return [...key.bugs];
  const onRoute = key.bugs.filter((b) => b.route === path);
  return onRoute.length > 0 ? onRoute : [...key.bugs];
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');

/** Offline judge: counts answer-key hint phrases in the issue text. Deterministic, free. */
export class HeuristicJudge implements Judge {
  readonly kind = 'heuristic' as const;

  async judge(issue: Issue, candidates: readonly Bug[]): Promise<JudgeVerdict> {
    const text = norm(`${issue.title} ${issue.detail}`);
    const scored = candidates
      .map((b) => {
        const hits = b.hints.filter((h) => text.includes(norm(h)));
        return { bug: b, hits, score: hits.length + (b.category === issue.category ? 1 : 0) };
      })
      .sort((a, b) => b.score - a.score);
    const best = scored[0];
    const second = scored[1];
    if (!best || best.hits.length < 2 || (second && second.score === best.score)) {
      return {
        bug_id: null,
        confidence: best ? Math.min(0.5, best.score / 6) : 0,
        rationale: best
          ? `No clear match (best: ${best.bug.id}, ${best.hits.length} hint(s)).`
          : 'No candidates.',
      };
    }
    return {
      bug_id: best.bug.id,
      confidence: Math.min(1, best.score / 5),
      rationale: `Matched hints ${best.hits.map((h) => `"${h}"`).join(', ')}${best.bug.category === issue.category ? ' and category' : ''}.`,
    };
  }
}

export const JUDGE_SYSTEM = `You score a usability test. A test persona reported an issue in a web app. You decide which known, planted bug (if any) the report is about.

Rules
- Pick a bug only if the report describes that bug's actual symptom. Being on the same page is not enough.
- If the report is about something else, or too vague to tell, answer null.
- A report can match at most one bug. Answer with JSON only.`;

const JUDGE_SCHEMA = (ids: string[]) => ({
  type: 'object',
  additionalProperties: false,
  required: ['bug_id', 'confidence', 'rationale'],
  properties: {
    bug_id: { anyOf: [{ type: 'string', enum: ids }, { type: 'null' }] },
    confidence: { type: 'number' },
    rationale: { type: 'string' },
  },
});

/** LLM judge with structured output. Goes through ModelClient, so it is FakeModel offline (Rule 1). */
export class ModelJudge implements Judge {
  readonly kind = 'model' as const;

  constructor(
    private readonly model: ModelClient,
    private readonly modelId = 'claude-opus-5-5',
  ) {}

  async judge(issue: Issue, candidates: readonly Bug[]): Promise<JudgeVerdict> {
    const bugs = candidates.map((b) => ({
      id: b.id,
      title: b.title,
      category: b.category,
      route: b.route,
      actual: b.actual,
      expected: b.expected,
    }));
    const report = {
      title: issue.title,
      detail: issue.detail,
      category: issue.category,
      severity: issue.severity,
      url: issue.url ?? null,
    };
    const res = await this.model.create({
      model: this.modelId,
      system: JUDGE_SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Reported issue:\n${JSON.stringify(report, null, 2)}\n\nKnown bugs:\n${JSON.stringify(bugs, null, 2)}`,
        },
      ],
      max_tokens: 1024,
      effort: 'low',
      outputSchema: JUDGE_SCHEMA(candidates.map((b) => b.id)),
    });
    const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { bug_id: null, confidence: 0, rationale: 'Judge returned no valid JSON.' };
    }
    const v = JudgeVerdict.safeParse(parsed);
    if (!v.success)
      return { bug_id: null, confidence: 0, rationale: 'Judge output did not match the schema.' };
    if (v.data.bug_id !== null && !candidates.some((b) => b.id === v.data.bug_id)) {
      return {
        bug_id: null,
        confidence: 0,
        rationale: `Judge picked ${v.data.bug_id}, which was not a candidate.`,
      };
    }
    return v.data;
  }
}

export async function matchIssues(
  inputs: readonly MatchInput[],
  key: AnswerKey,
  judge: Judge,
): Promise<Match[]> {
  const out: Match[] = [];
  for (const input of inputs) {
    const candidates = candidatesFor(key, input);
    const v = await judge.judge(input.issue, candidates);
    out.push({
      ...v,
      issueId: input.issue.id,
      personaId: input.issue.personaId,
      judge: judge.kind,
      candidates: candidates.map((b) => b.id),
    });
  }
  return out;
}
