import { readFileSync } from 'node:fs';
import { AnswerKey } from '@hallway/shared';
import { labelledToIssue, loadLabelledSet, type LabelledItem } from './labelled';
import { matchIssues, type Judge } from './matcher';

export interface AgreementResult {
  judge: Judge['kind'];
  total: number;
  agree: number;
  agreement: number;
  misses: { id: string; got: string | null; want: string | null; rationale: string }[];
}

/** How often the judge agrees with the hand labels (HW-201's check). */
export async function judgeAgreement(
  judge: Judge,
  key: AnswerKey,
  items: LabelledItem[] = loadLabelledSet(),
): Promise<AgreementResult> {
  const matches = await matchIssues(
    items.map((i) => ({ issue: labelledToIssue(i) })),
    key,
    judge,
  );
  const misses = matches
    .map((m, i) => ({
      id: m.issueId,
      got: m.bug_id,
      want: items[i]!.label,
      rationale: m.rationale,
    }))
    .filter((m) => m.got !== m.want);
  return {
    judge: judge.kind,
    total: matches.length,
    agree: matches.length - misses.length,
    agreement: (matches.length - misses.length) / matches.length,
    misses,
  };
}

export function loadAnswerKey(path: string): AnswerKey {
  return AnswerKey.parse(JSON.parse(readFileSync(path, 'utf8')));
}
