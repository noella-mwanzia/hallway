/** Returns an ISO date (YYYY-MM-DD) or null. */
function iso(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
    return null;
  return date.toISOString().slice(0, 10);
}

/** Buggy parser: US format only (MM/DD/YYYY). */
export function parseDueDateUsOnly(input: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input.trim());
  return m ? iso(Number(m[3]), Number(m[1]), Number(m[2])) : null;
}

/** Clean parser: ISO (2026-12-31), European (31.12.2026) and US (12/31/2026). */
export function parseDueDate(input: string): string | null {
  const s = input.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  return parseDueDateUsOnly(s);
}

export const DATE_FORMAT_HINT = 'Use 2026-12-31, 31.12.2026 or 12/31/2026.';
