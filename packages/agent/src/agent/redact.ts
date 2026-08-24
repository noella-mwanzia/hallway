import type { Credential } from '@hallway/shared';

/** Replaces every secret credential value in a string with a placeholder. */
export function makeRedactor(credentials: readonly Credential[]): (text: string) => string {
  const secrets = credentials
    .filter((c) => c.secret && c.value.length > 0)
    .sort((a, b) => b.value.length - a.value.length);
  if (secrets.length === 0) return (t) => t;
  return (text) => {
    let out = text;
    for (const c of secrets) out = out.split(c.value).join(`[redacted:${c.field}]`);
    return out;
  };
}

/** Deep-redacts every string inside a JSON-like value. */
export function redactDeep<T>(value: T, redact: (t: string) => string): T {
  if (typeof value === 'string') return redact(value) as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v, redact)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, redactDeep(v, redact)]),
    ) as T;
  }
  return value;
}
