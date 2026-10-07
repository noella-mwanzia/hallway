import { z } from 'zod';
import type { ModelClient } from '@hallway/agent';
import type { Issue, MergedIssue } from '@hallway/shared';

/** What a merged issue is, for comparing runs: page, category and the gist of its title. */
export interface Fingerprint {
  route: string;
  category: string;
  words: string[];
  /** Stable key, e.g. `/signup|functional|button,click,sign,single`. */
  key: string;
}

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
  'its',
  'not',
  'no',
  'does',
  'do',
  'only',
  'my',
  'i',
  'can',
  'cannot',
  't',
  'be',
  'when',
  'after',
  'at',
  'this',
  'that',
  'page',
  'there',
  'has',
  'have',
  'nothing',
  'any',
]);
const STEM = (w: string) => w.replace(/(ing|ed|es|s)$/, '');

export function normalizeRoute(url: string | undefined): string {
  if (!url) return '';
  try {
    return (
      new URL(url).pathname
        .split('/')
        .map((seg) => (/^\d+$|^[0-9a-f-]{8,}$/i.test(seg) ? ':id' : seg.toLowerCase()))
        .join('/')
        .replace(/\/+$/, '') || '/'
    );
  } catch {
    return '';
  }
}

export function titleWords(title: string): string[] {
  return [
    ...new Set(
      title
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP.has(w))
        .map(STEM),
    ),
  ].sort();
}

export function fingerprint(
  issue: { title: string; category: string },
  url: string | undefined,
): Fingerprint {
  const route = normalizeRoute(url);
  const words = titleWords(issue.title);
  return {
    route,
    category: issue.category,
    words,
    key: `${route}|${issue.category}|${words.join(',')}`,
  };
}

export function similarity(a: Fingerprint, b: Fingerprint): number {
  const A = new Set(a.words);
  const B = new Set(b.words);
  let inter = 0;
  for (const w of A) if (B.has(w)) inter += 1;
  const jac = inter === 0 ? 0 : inter / (A.size + B.size - inter);
  // Same page counts; same category a little; title overlap most.
  return (
    0.6 * jac + (a.route && a.route === b.route ? 0.3 : 0) + (a.category === b.category ? 0.1 : 0)
  );
}

/** Decides unclear pairs. Live: an LLM; offline: a stricter word-overlap rule. */
export interface Tiebreaker {
  readonly kind: 'heuristic' | 'model';
  same(a: ComparableIssue, b: ComparableIssue): Promise<boolean>;
}

export interface ComparableIssue {
  id: string;
  title: string;
  detail: string;
  category: string;
  severity: string;
  url?: string;
  fp: Fingerprint;
  /** Where the first report of it happened (for replay links). */
  first?: { personaId: string; issueId: string; stepIdx: number };
}

export class HeuristicTiebreaker implements Tiebreaker {
  readonly kind = 'heuristic' as const;
  async same(a: ComparableIssue, b: ComparableIssue): Promise<boolean> {
    // Bring in the detail text too: two titles can word the same symptom differently.
    const wa = new Set(titleWords(`${a.title} ${a.detail}`));
    const wb = new Set(titleWords(`${b.title} ${b.detail}`));
    let inter = 0;
    for (const w of wa) if (wb.has(w)) inter += 1;
    return a.fp.route === b.fp.route && inter / Math.min(wa.size, wb.size) >= 0.5;
  }
}

const Same = z.strictObject({ same: z.boolean(), rationale: z.string() });

export class ModelTiebreaker implements Tiebreaker {
  readonly kind = 'model' as const;
  constructor(
    private readonly model: ModelClient,
    private readonly modelId = 'claude-opus-5-5',
  ) {}
  async same(a: ComparableIssue, b: ComparableIssue): Promise<boolean> {
    const res = await this.model.create({
      model: this.modelId,
      system:
        'Two usability reports come from two test runs of the same app. Answer whether they describe the same underlying problem (same place, same symptom). Answer with JSON only.',
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            a: { title: a.title, detail: a.detail, page: a.fp.route, category: a.category },
            b: { title: b.title, detail: b.detail, page: b.fp.route, category: b.category },
          }),
        },
      ],
      max_tokens: 400,
      effort: 'low',
      outputSchema: z.toJSONSchema(Same, { target: 'draft-7' }) as Record<string, unknown>,
    });
    try {
      return Same.parse(
        JSON.parse(res.content.map((c) => (c.type === 'text' ? c.text : '')).join('')),
      ).same;
    } catch {
      return false; // unclear stays "new": better a duplicate than a hidden regression
    }
  }
}

export type DiffStatus = 'new' | 'still_present' | 'fixed' | 'dismissed';

export interface DismissalLike {
  title: string;
  category: string;
  route: string;
  reason: 'wont_fix' | 'false_positive';
}

export interface DiffEntry {
  status: DiffStatus;
  /** The issue in the current run (absent for `fixed`). */
  current?: ComparableIssue;
  /** The matching issue in the baseline (absent for `new`). */
  baseline?: ComparableIssue;
  how?: 'fingerprint' | 'tiebreak';
  dismissal?: DismissalLike['reason'];
}

export const CLEAR_MATCH = 0.75;
export const UNCLEAR_FLOOR = 0.4;

export function comparable(m: MergedIssue, raw: readonly Issue[]): ComparableIssue {
  const url = raw.find((r) => r.id === m.evidence[0]?.issueId)?.url;
  return {
    id: m.id,
    title: m.title,
    detail: m.detail,
    category: m.category,
    severity: m.severity,
    ...(url ? { url } : {}),
    fp: fingerprint(m, url),
    ...(m.evidence[0]
      ? {
          first: {
            personaId: m.evidence[0].personaId,
            issueId: m.evidence[0].issueId,
            stepIdx: m.evidence[0].stepIdx,
          },
        }
      : {}),
  };
}

/**
 * Labels every issue of the current run `new` / `still_present` (or `dismissed`) and every
 * baseline issue nobody matched `fixed`. Matching is one-to-one, strongest pairs first: clear
 * fingerprint matches directly, unclear ones (same page and category, partly overlapping title)
 * through the tiebreaker.
 */
export async function compareRuns(
  baseline: ComparableIssue[],
  current: ComparableIssue[],
  tiebreaker: Tiebreaker,
  dismissals: DismissalLike[] = [],
): Promise<DiffEntry[]> {
  const pairs: { b: number; c: number; s: number }[] = [];
  baseline.forEach((b, bi) =>
    current.forEach((c, ci) => pairs.push({ b: bi, c: ci, s: similarity(b.fp, c.fp) })),
  );
  pairs.sort((x, y) => y.s - x.s);
  const usedB = new Set<number>();
  const usedC = new Set<number>();
  const out: DiffEntry[] = [];
  for (const p of pairs) {
    if (usedB.has(p.b) || usedC.has(p.c) || p.s < UNCLEAR_FLOOR) continue;
    const b = baseline[p.b]!;
    const c = current[p.c]!;
    let how: DiffEntry['how'];
    if (p.s >= CLEAR_MATCH) how = 'fingerprint';
    else if (
      b.fp.route === c.fp.route &&
      b.category === c.category &&
      (await tiebreaker.same(b, c))
    )
      how = 'tiebreak';
    if (!how) continue;
    usedB.add(p.b);
    usedC.add(p.c);
    out.push({ status: 'still_present', current: c, baseline: b, how });
  }
  current.forEach((c, i) => !usedC.has(i) && out.push({ status: 'new', current: c }));
  baseline.forEach((b, i) => !usedB.has(i) && out.push({ status: 'fixed', baseline: b }));
  // Dismissed issues stay dismissed in every later run.
  for (const e of out) {
    if (!e.current) continue;
    const d = dismissals.find(
      (x) => similarity(fingerprint(x, `http://x${x.route}`), e.current!.fp) >= CLEAR_MATCH,
    );
    if (d) {
      e.status = 'dismissed';
      e.dismissal = d.reason;
    }
  }
  const order: Record<DiffStatus, number> = { new: 0, still_present: 1, dismissed: 2, fixed: 3 };
  return out.sort((x, y) => order[x.status] - order[y.status]);
}
