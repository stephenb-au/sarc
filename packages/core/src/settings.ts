// Per-model request settings for screening. Thinking is off where the model allows it (a short
// classification), and effort is set explicitly so runs don't drift if API defaults change.
import type { ModelId } from "./pricing.ts";

export type ThinkingSetting = "off" | "adaptive";
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface ScreenSettings {
  model: ModelId;
  thinking: ThinkingSetting;
  effort: Effort;
  maxTokens: number;
  cacheTtl: "5m" | "1h";
}

/**
 * Defaults (agent proposal, owner to confirm):
 * - Haiku 5.5: thinking disabled, effort medium (its API default; disabled needs effort <= high).
 * - Sonnet 5.5: thinking off via `between_tools` (`disabled` is rejected), effort high (its default).
 * - Opus 5.5: thinking cannot be turned off; adaptive at effort low.
 * - 1-hour cache: batches can run longer than 5 minutes (Batch API docs).
 */
export function defaultSettings(model: ModelId): ScreenSettings {
  switch (model) {
    case "claude-haiku-5-5":
      return { model, thinking: "off", effort: "medium", maxTokens: 1024, cacheTtl: "1h" };
    case "claude-sonnet-5-5":
      return { model, thinking: "off", effort: "high", maxTokens: 1024, cacheTtl: "1h" };
    case "claude-opus-5-5":
      return { model, thinking: "adaptive", effort: "low", maxTokens: 8192, cacheTtl: "1h" };
  }
}

/** The `thinking` request field for a setting. */
export function thinkingParam(s: ScreenSettings): { type: "disabled" } | { type: "between_tools" } | { type: "adaptive" } {
  if (s.thinking === "adaptive") return { type: "adaptive" };
  if (s.model === "claude-opus-5-5") throw new Error("Thinking cannot be turned off on claude-opus-5-5.");
  return s.model === "claude-sonnet-5-5" ? { type: "between_tools" } : { type: "disabled" };
}

/** Default output tokens per record for estimates when no earlier run of this model exists. */
export function defaultOutputTokens(s: ScreenSettings): number {
  return s.thinking === "adaptive" ? 800 : 150;
}
