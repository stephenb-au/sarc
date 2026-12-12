// Token prices and cost arithmetic. Prices from https://platform.claude.com/docs/en/about-claude/pricing,
// checked 2026-12-12. Recheck before quoting costs in the write-up.

export const PRICES_CHECKED = "2026-12-12";

/** US$ per million tokens. Haiku prices are for prompts up to 100,000 tokens (ours are far smaller). */
export const PRICES = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2 },
} as const;
export type ModelId = keyof typeof PRICES;
export const MODELS = Object.keys(PRICES) as ModelId[];

/** The Message Batches API halves every token price; caching multipliers stack with it. */
export const BATCH_DISCOUNT = 0.5;

export function isModelId(m: string): m is ModelId {
  return m in PRICES;
}

export interface TokenCounts {
  /** Uncached input tokens. */
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

export const zeroTokens = (): TokenCounts => ({ input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0 });

export function addTokens(a: TokenCounts, b: TokenCounts): TokenCounts {
  return {
    input: a.input + b.input,
    cacheWrite5m: a.cacheWrite5m + b.cacheWrite5m,
    cacheWrite1h: a.cacheWrite1h + b.cacheWrite1h,
    cacheRead: a.cacheRead + b.cacheRead,
    output: a.output + b.output,
  };
}

/** Token counts from an API `usage` object. */
export function tokensFromUsage(u: {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens: number; ephemeral_1h_input_tokens: number } | null;
}): TokenCounts {
  const created = u.cache_creation_input_tokens ?? 0;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const w5m = u.cache_creation ? u.cache_creation.ephemeral_5m_input_tokens : created;
  return { input: u.input_tokens, cacheWrite5m: w5m, cacheWrite1h: w1h, cacheRead: u.cache_read_input_tokens ?? 0, output: u.output_tokens };
}

export function costUsd(model: ModelId, t: TokenCounts, batch = true): number {
  const p = PRICES[model];
  const dollars =
    (t.input * p.input + t.cacheWrite5m * p.cacheWrite5m + t.cacheWrite1h * p.cacheWrite1h + t.cacheRead * p.cacheRead + t.output * p.output) /
    1e6;
  return dollars * (batch ? BATCH_DISCOUNT : 1);
}
