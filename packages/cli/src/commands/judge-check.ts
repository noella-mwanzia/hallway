import { createModelClient } from '@hallway/agent';
import {
  HeuristicJudge,
  judgeAgreement,
  loadAnswerKey,
  ModelJudge,
  type AgreementResult,
  type Judge,
} from '@hallway/eval';

/** The judge `hallway eval` and `judge-check` use: the LLM judge live, the heuristic judge offline. */
export function chooseJudge(env: NodeJS.ProcessEnv = process.env): Judge {
  return env.HALLWAY_LIVE === '1'
    ? new ModelJudge(createModelClient({ env }))
    : new HeuristicJudge();
}

export async function judgeCheckCommand(
  opts: { key: string },
  write: (s: string) => void = (s) => process.stdout.write(`${s}\n`),
): Promise<AgreementResult> {
  const judge = chooseJudge();
  const r = await judgeAgreement(judge, loadAnswerKey(opts.key));
  write(
    `${judge.kind === 'model' ? 'LLM judge (live)' : 'Heuristic judge (offline)'}: agrees on ${r.agree}/${r.total} (${(r.agreement * 100).toFixed(1)}%). Target: 90%.`,
  );
  for (const m of r.misses)
    write(`  ${m.id}: got ${m.got ?? 'null'}, label ${m.want ?? 'null'} (${m.rationale})`);
  return r;
}
