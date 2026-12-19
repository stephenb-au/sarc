// Thinking-on side test: choose the records, and compare five arms on them: (a) the original thinking-off
// runs (selected on), (b) fresh thinking-off runs (the control, brief 007), (c) thinking-on runs, and
// (d) thinking off and (e) thinking on, submitted alternately at the same time (brief 007 follow-up).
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
  /** The response holds a thinking block. */
  thought: boolean;
}

/** One arm: repeated runs over the same records, with each response's usage. */
export interface ThinkingArm {
  runs: RunRecords[];
  usage: Map<string, RecordUsage>[];
}

export interface ThinkingArms {
  off: ThinkingArm;
  control: ThinkingArm;
  on: ThinkingArm;
  pairedOff: ThinkingArm;
  pairedOn: ThinkingArm;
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
  /** Responses (runs x records) that hold a thinking block. */
  responsesWithThinking: { count: number; of: number };
}

/** Records whose majority-vote side (in/out) differs between a thinking-off arm and the thinking-on arm. */
export interface VoteChange {
  count: number;
  offInOnOut: number;
  offOutOnIn: number;
}

export interface ThinkingComparison {
  records: number;
  /** (a) The original thinking-off runs: the records were chosen because these runs disagreed on them. */
  off: ArmSummary;
  /** (b) Fresh thinking-off runs on the same records. */
  control: ArmSummary;
  /** (c) Thinking-on runs. */
  on: ArmSummary;
  /** (d) Thinking-off runs submitted alternately with (e). */
  pairedOff: ArmSummary;
  /** (e) Thinking-on runs submitted alternately with (d). */
  pairedOn: ArmSummary;
  /** (a) vs (c): mixes the setting with the way the records were chosen. */
  voteChanged: VoteChange;
  /** (b) vs (c): free of the selection, but the arms ran on different dates. */
  voteChangedFromControl: VoteChange;
  /** (d) vs (e): the comparison that isolates the setting. */
  voteChangedPaired: VoteChange;
  /** Gold records among the selected ones: runs (of 5) that included them, per arm. */
  gold: { pmid: string; offIncluded: number; controlIncluded: number; onIncluded: number; pairedOffIncluded: number; pairedOnIncluded: number; runs: number }[];
}

function arm({ runs, usage }: ThinkingArm, gold: ReadonlySet<string>): ArmSummary {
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
    responsesWithThinking: { count: u.filter((x) => x.thought).length, of: u.length },
  };
}

const voteSides = (a: ThinkingArm) => new Map(majorityVote(a.runs).map((r) => [r.pmid, isIncluded(r)]));

function voteChange(off: Map<string, boolean>, on: Map<string, boolean>): VoteChange {
  if (off.size !== on.size || [...off.keys()].some((p) => !on.has(p))) throw new Error("compareThinking: arms hold different records");
  let offInOnOut = 0;
  let offOutOnIn = 0;
  for (const [p, inOff] of off) {
    const inOn = on.get(p)!;
    if (inOff && !inOn) offInOnOut++;
    if (!inOff && inOn) offOutOnIn++;
  }
  return { count: offInOnOut + offOutOnIn, offInOnOut, offOutOnIn };
}

/** Compare the five arms on the same records (each arm: runs with identical record sets). */
export function compareThinking(arms: ThinkingArms, gold: ReadonlySet<string>): ThinkingComparison {
  const { off, control, on, pairedOff, pairedOn } = arms;
  const onVote = voteSides(on);
  const voteChanged = voteChange(voteSides(off), onVote);
  const voteChangedFromControl = voteChange(voteSides(control), onVote);
  const pairedOffVote = voteSides(pairedOff);
  const voteChangedPaired = voteChange(pairedOffVote, voteSides(pairedOn));
  voteChange(pairedOffVote, onVote); // throws if the paired arms hold other records than (a)-(c)
  const count = (a: ThinkingArm, p: string) => a.runs.filter((r) => isIncluded(r.records.find((x) => x.pmid === p)!)).length;
  const goldHere = [...onVote.keys()].filter((p) => gold.has(p)).sort();
  return {
    records: onVote.size,
    off: arm(off, gold),
    control: arm(control, gold),
    on: arm(on, gold),
    pairedOff: arm(pairedOff, gold),
    pairedOn: arm(pairedOn, gold),
    voteChanged,
    voteChangedFromControl,
    voteChangedPaired,
    gold: goldHere.map((p) => ({ pmid: p, offIncluded: count(off, p), controlIncluded: count(control, p), onIncluded: count(on, p), pairedOffIncluded: count(pairedOff, p), pairedOnIncluded: count(pairedOn, p), runs: on.runs.length })),
  };
}
