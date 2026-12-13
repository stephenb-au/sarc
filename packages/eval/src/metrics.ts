// Per-run screening metrics: confusion counts, recall, precision (a lower bound), work saved, WSS@95.
import type { Decision } from "@sarc/core";
import { proportion, type Proportion } from "./stats.ts";

/** One record's final screening decision, as the metrics need it (no reason text). */
export interface ScoredRecord {
  pmid: string;
  source: "model" | "pass_through" | "failed";
  decision: Decision;
  /** inclusion_score 0-100; null for pass-through and failed records. */
  score: number | null;
  criteria: string[];
}

/** Recall-first rule: include, unsure, failed (scored unsure) and pass-through all count as include. */
export const isIncluded = (r: Pick<ScoredRecord, "decision">) => r.decision !== "exclude";

export interface Confusion {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

export function confusion(records: readonly ScoredRecord[], gold: ReadonlySet<string>): Confusion {
  const c: Confusion = { tp: 0, fp: 0, fn: 0, tn: 0 };
  for (const r of records) {
    const g = gold.has(r.pmid);
    if (isIncluded(r)) g ? c.tp++ : c.fp++;
    else g ? c.fn++ : c.tn++;
  }
  return c;
}

export interface WssCase {
  /** Records read (top of the ranking down to the cut). */
  read: number;
  /** Gold records among those read, over all gold records. */
  recall: number;
  /** (TN + FN) / N - (1 - target) at the cut. */
  wss: number;
}

export interface Wss {
  target: number;
  goldTotal: number;
  /** Gold records needed to reach the target: ceil(target x goldTotal). */
  goldNeeded: number;
  /** Records with no score (pass-through, failed), always read and ranked first. */
  unscoredReadFirst: number;
  /** The score group where the target is reached ("unscored" if the always-read block reaches it). */
  cut: { score: number | "unscored"; recordsWithThisScore: number; goldWithThisScore: number };
  /** Tied records at the cut ordered gold-last. */
  worst: WssCase;
  /** Tied records at the cut ordered gold-first. */
  best: WssCase;
}

/**
 * Work saved over sampling at 95% recall. Ranking: records with no score (pass-through and failed)
 * first, always read; then by inclusion_score, highest first. The cut is the smallest prefix whose
 * gold count reaches ceil(target x gold). Ties at the cut are resolved both ways (worst and best).
 * Null when there are no gold records.
 */
export function wss(records: readonly ScoredRecord[], gold: ReadonlySet<string>, target = 0.95): Wss | null {
  const n = records.length;
  const goldTotal = records.filter((r) => gold.has(r.pmid)).length;
  if (n === 0 || goldTotal === 0) return null;
  const goldNeeded = Math.ceil(target * goldTotal - 1e-9);
  const caseAt = (read: number, tp: number): WssCase => ({ read, recall: tp / goldTotal, wss: (n - read) / n - (1 - target) });

  const unscored = records.filter((r) => r.score === null);
  const unscoredGold = unscored.filter((r) => gold.has(r.pmid)).length;
  if (unscoredGold >= goldNeeded) {
    const c = caseAt(unscored.length, unscoredGold);
    return {
      target,
      goldTotal,
      goldNeeded,
      unscoredReadFirst: unscored.length,
      cut: { score: "unscored", recordsWithThisScore: unscored.length, goldWithThisScore: unscoredGold },
      worst: c,
      best: c,
    };
  }

  const groups = new Map<number, { size: number; gold: number }>();
  for (const r of records) {
    if (r.score === null) continue;
    const g = groups.get(r.score) ?? { size: 0, gold: 0 };
    g.size++;
    if (gold.has(r.pmid)) g.gold++;
    groups.set(r.score, g);
  }
  let before = unscored.length;
  let goldBefore = unscoredGold;
  for (const score of [...groups.keys()].sort((a, b) => b - a)) {
    const g = groups.get(score)!;
    if (goldBefore + g.gold >= goldNeeded) {
      const want = goldNeeded - goldBefore;
      return {
        target,
        goldTotal,
        goldNeeded,
        unscoredReadFirst: unscored.length,
        cut: { score, recordsWithThisScore: g.size, goldWithThisScore: g.gold },
        best: caseAt(before + want, goldNeeded),
        worst: caseAt(before + g.size - (g.gold - want), goldNeeded),
      };
    }
    before += g.size;
    goldBefore += g.gold;
  }
  throw new Error("wss: target not reached (unreachable)");
}

export interface Evaluation {
  records: number;
  gold: number;
  screenedIn: number;
  screenedOut: number;
  confusion: Confusion;
  /** TP / (TP + FN); value null (undefined) when there are no gold records. */
  recall: Proportion;
  /** TP / (TP + FP). A lower bound: gold lists hold full-text decisions, not abstract-stage ones. */
  precisionLowerBound: Proportion;
  /** (TN + FN) / N: share of records a person would not read, at the run's own decisions. */
  workSavedAtDecisions: Proportion;
  wss95: Wss | null;
  missedGold: string[];
  /** Rule ids cited on "exclude" decisions, with counts. */
  exclusionRuleIds: Record<string, number>;
}

export function exclusionRuleCounts(records: readonly ScoredRecord[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of records) if (r.decision === "exclude") for (const id of r.criteria) counts[id] = (counts[id] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
}

export function evaluate(records: readonly ScoredRecord[], gold: ReadonlySet<string>): Evaluation {
  const c = confusion(records, gold);
  const n = records.length;
  return {
    records: n,
    gold: c.tp + c.fn,
    screenedIn: c.tp + c.fp,
    screenedOut: c.tn + c.fn,
    confusion: c,
    recall: proportion(c.tp, c.tp + c.fn),
    precisionLowerBound: proportion(c.tp, c.tp + c.fp),
    workSavedAtDecisions: proportion(c.tn + c.fn, n),
    wss95: wss(records, gold),
    missedGold: records.filter((r) => gold.has(r.pmid) && !isIncluded(r)).map((r) => r.pmid).sort((a, b) => Number(a) - Number(b)),
    exclusionRuleIds: exclusionRuleCounts(records),
  };
}

/** The same metrics on the records Claude actually read (pass-through records removed). */
export function evaluateExcludingPassThrough(records: readonly ScoredRecord[], gold: ReadonlySet<string>) {
  const passed = records.filter((r) => r.source === "pass_through");
  return {
    passThroughRemoved: passed.length,
    goldAmongPassThrough: passed.filter((r) => gold.has(r.pmid)).length,
    ...evaluate(records.filter((r) => r.source !== "pass_through"), gold),
  };
}
