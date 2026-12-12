// Final per-record decisions (recall-first rules) and the counts that go in the run manifest.
import type { Outcome } from "./batch.ts";
import type { Decision } from "./schema.ts";

export interface DecisionRecord {
  pmid: string;
  /** model: Claude's answer; pass_through: no abstract, included unscreened; failed: no valid answer after retry. */
  source: "model" | "pass_through" | "failed";
  decision: Decision;
  criteria: string[];
  /** Model's one-sentence reason (may echo abstract text: raw output, never committed). */
  reason: string;
  inclusion_score: number | null;
  round: number | null;
  error?: string;
}

/** Recall-first: unsure counts as include. */
export const screenedIn = (d: Pick<DecisionRecord, "decision">) => d.decision !== "exclude";

export function buildDecisions(outcomes: readonly Outcome[], passThroughPmids: readonly string[]): DecisionRecord[] {
  const out: DecisionRecord[] = outcomes.map((o) =>
    o.source === "model"
      ? {
          pmid: o.pmid,
          source: "model",
          decision: o.output.decision,
          criteria: o.output.criteria,
          reason: o.output.reason,
          inclusion_score: o.output.inclusion_score,
          round: o.round,
        }
      : {
          pmid: o.pmid,
          source: "failed",
          decision: "unsure",
          criteria: [],
          reason: "no_valid_response",
          inclusion_score: null,
          round: o.round,
          error: o.error,
        },
  );
  for (const pmid of passThroughPmids) {
    out.push({ pmid, source: "pass_through", decision: "include", criteria: [], reason: "no_abstract", inclusion_score: null, round: null });
  }
  return out.sort((a, b) => Number(a.pmid) - Number(b.pmid));
}

export function countDecisions(ds: readonly DecisionRecord[]) {
  const model = ds.filter((d) => d.source === "model");
  return {
    include: model.filter((d) => d.decision === "include").length,
    exclude: model.filter((d) => d.decision === "exclude").length,
    unsure: model.filter((d) => d.decision === "unsure").length,
    passThroughInclude: ds.filter((d) => d.source === "pass_through").length,
    failedAsUnsure: ds.filter((d) => d.source === "failed").length,
    /** include + unsure + pass-through + failed: everything a human would read. */
    screenedIn: ds.filter(screenedIn).length,
    screenedOut: ds.filter((d) => !screenedIn(d)).length,
  };
}
