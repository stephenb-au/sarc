// Cost estimates for a run, from token counts (count_tokens endpoint) and an output-token figure.
import { costUsd, type ModelId } from "./pricing.ts";

export interface EstimateInput {
  model: ModelId;
  records: number;
  /** Mean input tokens of one full request (system prompt + record), from count_tokens. */
  meanInputTokens: number;
  /** Tokens of the shared, cacheable prefix (system prompt and schema). */
  prefixTokens: number;
  /** Output tokens per record: measured from earlier runs of this model, or a default. */
  outputTokensPerRecord: number;
  cacheTtl: "5m" | "1h";
}

export interface Estimate {
  /** No cache hits at all (batch caching is best-effort). The budget guard uses this. */
  noCacheUsd: number;
  /** One cache write, every later request reads the prefix from cache (the best case). */
  fullCacheUsd: number;
  inputTokens: number;
  outputTokens: number;
}

export function estimateRunCost(e: EstimateInput): Estimate {
  const n = e.records;
  if (n === 0) return { noCacheUsd: 0, fullCacheUsd: 0, inputTokens: 0, outputTokens: 0 };
  const prefix = Math.min(e.prefixTokens, e.meanInputTokens);
  const rest = e.meanInputTokens - prefix;
  const output = n * e.outputTokensPerRecord;
  const noCacheUsd = costUsd(e.model, { input: n * e.meanInputTokens, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output });
  const write = e.cacheTtl === "1h" ? { cacheWrite1h: prefix, cacheWrite5m: 0 } : { cacheWrite5m: prefix, cacheWrite1h: 0 };
  const fullCacheUsd = costUsd(e.model, { input: n * rest, ...write, cacheRead: (n - 1) * prefix, output });
  return { noCacheUsd, fullCacheUsd, inputTokens: n * e.meanInputTokens, outputTokens: output };
}
