// Run-to-run consistency across repeated runs of the same set-up, and a majority-vote decision.
import { evaluate, isIncluded, type ScoredRecord } from "./metrics.ts";
import { fleissKappa, median, quantile, spread, type KappaResult, type Spread } from "./stats.ts";

export interface RunRecords {
  runId: string;
  records: readonly ScoredRecord[];
}

export interface Consistency {
  runs: number;
  records: number;
  /** Share of records with the same include / unsure / exclude answer in every run. */
  sameDecisionAllRuns: number;
  /** Share of records on the same side (screened in or out) in every run. */
  sameScreeningAllRuns: number;
  /** Fleiss' kappa on screened in vs out, runs as raters. */
  fleissKappa: KappaResult;
  /** Records screened in by some runs and out by others. */
  flips: { count: number; pmids: string[] };
  /** Per-record (max - min) inclusion_score, over records scored in every run. */
  scoreSpread: { records: number; median: number | null; p90: number | null };
  perRun: { runId: string; recall: number | null; precisionLowerBound: number | null; workSavedAtDecisions: number | null; wss95Worst: number | null; wss95Best: number | null }[];
  /** Headline for repeated runs (owner decision 2026-12-13): mean over runs, with min and max. */
  recall: Spread;
  precisionLowerBound: Spread;
  workSavedAtDecisions: Spread;
  wss95Worst: Spread;
  wss95Best: Spread;
}

function checkSameRecords(runs: readonly RunRecords[]): string[] {
  if (runs.length < 2) throw new Error("Consistency needs at least 2 runs.");
  const ids = runs[0]!.records.map((r) => r.pmid).sort();
  for (const r of runs.slice(1)) {
    const other = r.records.map((x) => x.pmid).sort();
    if (other.length !== ids.length || other.some((p, i) => p !== ids[i])) {
      throw new Error(`Run ${r.runId} has a different record set from ${runs[0]!.runId}.`);
    }
  }
  return ids;
}

export function consistency(runs: readonly RunRecords[], gold: ReadonlySet<string>): Consistency {
  const pmids = checkSameRecords(runs);
  const maps = runs.map((r) => new Map(r.records.map((x) => [x.pmid, x])));
  let sameDecision = 0;
  let sameScreening = 0;
  const counts: number[][] = [];
  const flips: string[] = [];
  const spreads: number[] = [];
  for (const p of pmids) {
    const rs = maps.map((m) => m.get(p)!);
    if (rs.every((r) => r.decision === rs[0]!.decision)) sameDecision++;
    const nIn = rs.filter(isIncluded).length;
    counts.push([nIn, rs.length - nIn]);
    if (nIn === 0 || nIn === rs.length) sameScreening++;
    else flips.push(p);
    const scores = rs.map((r) => r.score);
    if (scores.every((s) => s !== null)) spreads.push(Math.max(...(scores as number[])) - Math.min(...(scores as number[])));
  }
  const perRun = runs.map((r) => {
    const e = evaluate(r.records, gold);
    return {
      runId: r.runId,
      recall: e.recall.value,
      precisionLowerBound: e.precisionLowerBound.value,
      workSavedAtDecisions: e.workSavedAtDecisions.value,
      wss95Worst: e.wss95?.worst.wss ?? null, wss95Best: e.wss95?.best.wss ?? null };
  });
  const n = pmids.length;
  return {
    runs: runs.length,
    records: n,
    sameDecisionAllRuns: n ? sameDecision / n : 0,
    sameScreeningAllRuns: n ? sameScreening / n : 0,
    fleissKappa: fleissKappa(counts),
    flips: { count: flips.length, pmids: flips.sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)) },
    scoreSpread: { records: spreads.length, median: median(spreads), p90: quantile(spreads, 0.9) },
    perRun,
    recall: spread(perRun.map((r) => r.recall)),
    precisionLowerBound: spread(perRun.map((r) => r.precisionLowerBound)),
    workSavedAtDecisions: spread(perRun.map((r) => r.workSavedAtDecisions)),
    wss95Worst: spread(perRun.map((r) => r.wss95Worst)),
    wss95Best: spread(perRun.map((r) => r.wss95Best)),
  };
}

/**
 * Majority vote per record: screened in when at least half the runs screened it in (a tie counts as
 * include, recall first). Score for ranking: mean of the runs' scores (null if no run scored it).
 * Rule ids: those cited by runs that agree with the vote.
 */
export function majorityVote(runs: readonly RunRecords[]): ScoredRecord[] {
  const pmids = checkSameRecords(runs);
  const maps = runs.map((r) => new Map(r.records.map((x) => [x.pmid, x])));
  return pmids
    .map((p): ScoredRecord => {
      const rs = maps.map((m) => m.get(p)!);
      const nIn = rs.filter(isIncluded).length;
      const include = nIn * 2 >= rs.length;
      const scores = rs.map((r) => r.score).filter((s): s is number => s !== null);
      const agreeing = rs.filter((r) => isIncluded(r) === include);
      const source = rs.every((r) => r.source === "pass_through") ? "pass_through" : rs.every((r) => r.source === "failed") ? "failed" : "model";
      return {
        pmid: p,
        source,
        decision: include ? (source === "pass_through" ? "include" : agreeing.some((r) => r.decision === "include") ? "include" : "unsure") : "exclude",
        score: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
        criteria: [...new Set(agreeing.flatMap((r) => r.criteria))].sort(),
      };
    })
    .sort((a, b) => Number(a.pmid) - Number(b.pmid) || a.pmid.localeCompare(b.pmid));
}
