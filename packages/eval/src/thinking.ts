// Thinking-on side test: choose the records, and compare thinking-off with thinking-on runs on them.
import { samplePmids } from "@sarc/core";
import { consistency, majorityVote, type RunRecords } from "./consistency.ts";
import { isIncluded } from "./metrics.ts";
import type { KappaResult } from "./stats.ts";

/** Split n across groups in proportion to weights (largest remainder; ties go to the earlier group). */
export function allocate(n: number, weights: Record<string, number>): Record<string, number> {
  const keys = Object.keys(weights);
  const total = keys.reduce((s, k) => s + weights[k]!, 0);
  if (total === 0) return Object.fromEntries(keys.map((k) => [k, 0]));
  const exact = keys.map((k) => (n * weights[k]!) / total);
  const out = exact.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  const order = keys.map((_, i) => i).sort((a, b) => exact[b]! - out[b]! - (exact[a]! - out[a]!) || a - b);
  for (const i of order) {
    if (left <= 0) break;
    out[i]!++;
    left--;
  }
  return Object.fromEntries(keys.map((k, i) => [k, out[i]!]));
}

export interface ThinkingSelection {
  seed: number;
  size: number;
  perReview: Record<string, { candidates: number; fromCandidates: number; topUp: number; pmids: string[] }>;
}

/**
 * Up to `size` records per model: candidates (records whose in/out decision was not the same in all
 * thinking-off runs) sampled with `seed` and allocated to reviews in proportion to candidate counts.
 * If there are fewer candidates than `size`, all are taken and the rest is a random top-up from the
 * screened, non-candidate records, allocated in the same proportion.
 */
export function selectThinkingSample(
  candidates: Record<string, string[]>,
  nonCandidates: Record<string, string[]>,
  size: number,
  seed: number,
): ThinkingSelection {
  const weights = Object.fromEntries(Object.entries(candidates).map(([r, c]) => [r, c.length]));
  const totalCand = Object.values(weights).reduce((a, b) => a + b, 0);
  const fromCand = allocate(Math.min(size, totalCand), weights);
  const topUp = allocate(Math.max(0, size - totalCand), weights);
  const byNum = (a: string, b: string) => Number(a) - Number(b);
  const perReview: ThinkingSelection["perReview"] = {};
  for (const r of Object.keys(candidates)) {
    const picked = samplePmids([...candidates[r]!].sort(byNum), fromCand[r]!, seed);
    const extra = samplePmids([...(nonCandidates[r] ?? [])].sort(byNum), topUp[r]!, seed);
    perReview[r] = { candidates: candidates[r]!.length, fromCandidates: picked.length, topUp: extra.length, pmids: [...picked, ...extra].sort(byNum) };
  }
  return { seed, size, perReview };
}

export interface RecordUsage {
  outputTokens: number;
  costUsd: number;
}

export interface ArmSummary {
  runs: number;
  records: number;
  sameDecisionAllRuns: number;
  sameScreeningAllRuns: number;
  flips: number;
  fleissKappa: KappaResult;
  /** Records screened in by the majority vote. */
  voteScreenedIn: number;
  /** Mean over runs x records of output tokens and cost (Batch prices) per record. */
  meanOutputTokensPerRecord: number | null;
  meanCostUsdPerRecord: number | null;
}

export interface ThinkingComparison {
  records: number;
  off: ArmSummary;
  on: ArmSummary;
  /** Records whose majority-vote side (in/out) differs between thinking off and on. */
  voteChanged: { count: number; offInOnOut: number; offOutOnIn: number };
  /** Gold records among the selected ones: runs (of 5) that included them, per arm. */
  gold: { pmid: string; offIncluded: number; onIncluded: number; runs: number }[];
}

function arm(runs: readonly RunRecords[], usage: readonly Map<string, RecordUsage>[], gold: ReadonlySet<string>): ArmSummary {
  const c = consistency(runs, gold);
  const vote = majorityVote(runs);
  const u = usage.flatMap((m, i) => runs[i]!.records.map((r) => m.get(r.pmid)).filter((x): x is RecordUsage => !!x));
  return {
    runs: c.runs,
    records: c.records,
    sameDecisionAllRuns: c.sameDecisionAllRuns,
    sameScreeningAllRuns: c.sameScreeningAllRuns,
    flips: c.flips.count,
    fleissKappa: c.fleissKappa,
    voteScreenedIn: vote.filter(isIncluded).length,
    meanOutputTokensPerRecord: u.length ? u.reduce((s, x) => s + x.outputTokens, 0) / u.length : null,
    meanCostUsdPerRecord: u.length ? u.reduce((s, x) => s + x.costUsd, 0) / u.length : null,
  };
}

/** Thinking-off vs thinking-on runs on the same records (each arm: runs with identical record sets). */
export function compareThinking(
  off: { runs: RunRecords[]; usage: Map<string, RecordUsage>[] },
  on: { runs: RunRecords[]; usage: Map<string, RecordUsage>[] },
  gold: ReadonlySet<string>,
): ThinkingComparison {
  const a = arm(off.runs, off.usage, gold);
  const b = arm(on.runs, on.usage, gold);
  const offVote = new Map(majorityVote(off.runs).map((r) => [r.pmid, isIncluded(r)]));
  const onVote = new Map(majorityVote(on.runs).map((r) => [r.pmid, isIncluded(r)]));
  if (offVote.size !== onVote.size || [...offVote.keys()].some((p) => !onVote.has(p))) throw new Error("compareThinking: arms hold different records");
  let offInOnOut = 0;
  let offOutOnIn = 0;
  for (const [p, inOff] of offVote) {
    const inOn = onVote.get(p)!;
    if (inOff && !inOn) offInOnOut++;
    if (!inOff && inOn) offOutOnIn++;
  }
  const count = (runs: RunRecords[], p: string) => runs.filter((r) => isIncluded(r.records.find((x) => x.pmid === p)!)).length;
  const goldHere = [...offVote.keys()].filter((p) => gold.has(p)).sort((x, y) => Number(x) - Number(y));
  return {
    records: offVote.size,
    off: a,
    on: b,
    voteChanged: { count: offInOnOut + offOutOnIn, offInOnOut, offOutOnIn },
    gold: goldHere.map((p) => ({ pmid: p, offIncluded: count(off.runs, p), onIncluded: count(on.runs, p), runs: off.runs.length })),
  };
}
