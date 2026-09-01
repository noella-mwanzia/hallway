import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { IssueCategory, Severity, Slug, type Issue } from '@hallway/shared';

export const LabelledItem = z.strictObject({
  id: z.string().min(1),
  persona: Slug,
  path: z.string().startsWith('/'),
  category: IssueCategory,
  severity: Severity,
  title: z.string().min(3),
  detail: z.string().min(1),
  label: Slug.nullable(),
});
export const LabelledSet = z.strictObject({
  description: z.string(),
  items: z.array(LabelledItem).min(1),
});
export type LabelledItem = z.infer<typeof LabelledItem>;

export function loadLabelledSet(
  path = new URL('../fixtures/labelled-issues.json', import.meta.url),
): LabelledItem[] {
  return LabelledSet.parse(JSON.parse(readFileSync(path, 'utf8'))).items;
}

export function labelledToIssue(item: LabelledItem, base = 'http://localhost:4100'): Issue {
  return {
    id: item.id,
    personaId: item.persona,
    stepIdx: 1,
    severity: item.severity,
    category: item.category,
    title: item.title,
    detail: item.detail,
    url: `${base}${item.path}`,
  };
}
