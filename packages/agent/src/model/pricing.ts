import type { ModelUsage } from './types';

/** $ per million tokens. Source: Anthropic price list cached 2026-10-06. Cache writes are 1.25× input (5-minute TTL). */
export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export function priceFor(model: string): Price {
  const p = PRICES[model];
  if (!p)
    throw new Error(
      `No price for model "${model}". Add it to packages/agent/src/model/pricing.ts.`,
    );
  return p;
}

export function costUsd(model: string, u: ModelUsage): number {
  const p = priceFor(model);
  const dollars =
    (u.input_tokens * p.input +
      u.output_tokens * p.output +
      u.cache_read_input_tokens * p.cacheRead +
      u.cache_creation_input_tokens * p.cacheWrite) /
    1_000_000;
  return Math.round(dollars * 1e6) / 1e6;
}
