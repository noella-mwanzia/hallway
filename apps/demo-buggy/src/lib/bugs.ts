/**
 * Planted bugs. Each id matches an entry in ../../bugs.json (the answer key).
 *
 * Which bugs are on is a "spec" string, from (first match wins):
 *   1. the `tasklet_bugs` cookie, set by visiting any page with `?clean=1` or `?bugs=<spec>`
 *   2. the BUGS env var
 *   3. "on" (every bug)
 *
 * Spec syntax: `on` | `off` | `-a,-b` (all but a and b) | `only:a,b`.
 */
export const BUG_IDS = [
  'double-click-signup',
  'late-password-rules',
  'offscreen-mobile-error',
  'modal-focus-trap',
  'unnamed-delete-button',
  'save-discards',
  'cta-below-fold',
  'date-format-locale',
  'slow-spinner',
  'onboarding-settings-404',
] as const;

export type BugId = (typeof BUG_IDS)[number];
export const BUGS_COOKIE = 'tasklet_bugs';

const known = new Set<string>(BUG_IDS);

export function parseBugSpec(spec: string | undefined | null): Set<BugId> {
  const s = (spec ?? 'on').trim().toLowerCase();
  if (s === '' || s === 'on' || s === 'all') return new Set(BUG_IDS);
  if (s === 'off' || s === 'none' || s === 'clean') return new Set();
  if (s.startsWith('only:')) {
    return new Set(
      s
        .slice(5)
        .split(',')
        .map((x) => x.trim())
        .filter((x): x is BugId => known.has(x)),
    );
  }
  const off = new Set(
    s
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x.startsWith('-'))
      .map((x) => x.slice(1)),
  );
  return new Set(BUG_IDS.filter((id) => !off.has(id)));
}

/** Turns `?clean=1` / `?bugs=...` into a spec, or undefined when the URL doesn't set one. */
export function specFromQuery(params: URLSearchParams): string | undefined {
  if (params.get('clean') === '1') return 'off';
  const bugs = params.get('bugs');
  return bugs === null ? undefined : bugs;
}
