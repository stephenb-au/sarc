import { describe, expect, it } from "vitest";
import { consistency, majorityVote } from "./consistency.ts";
import type { ScoredRecord } from "./metrics.ts";

const r = (pmid: string, decision: ScoredRecord["decision"], score: number | null): ScoredRecord => ({
  pmid,
  source: score === null ? "pass_through" : "model",
  decision,
  score,
  criteria: decision === "exclude" ? ["I2"] : [],
});

// Three runs, four records (hand-computed below).
const runs = [
  { runId: "a", records: [r("1", "include", 80), r("2", "exclude", 10), r("3", "include", 60), r("4", "include", null)] },
  { runId: "b", records: [r("1", "include", 90), r("2", "exclude", 10), r("3", "exclude", 20), r("4", "include", null)] },
  { runId: "c", records: [r("1", "include", 70), r("2", "exclude", 10), r("3", "unsure", 50), r("4", "include", null)] },
];

describe("consistency", () => {
  const c = consistency(runs, new Set(["1"]));
  it("same decision and same side: 3 of 4", () => {
    expect(c.sameDecisionAllRuns).toBe(0.75);
    expect(c.sameScreeningAllRuns).toBe(0.75);
    expect(c.flips).toEqual({ count: 1, pmids: ["3"] });
  });
  it("Fleiss' kappa on in/out: P-bar 10/12, Pe 5/9, kappa 0.625", () => {
    // Rows [3,0] [0,3] [2,1] [3,0]; P_i = 1, 1, 1/3, 1; in 8/12, out 4/12.
    expect(c.fleissKappa.po).toBeCloseTo(10 / 12, 10);
    expect(c.fleissKappa.pe).toBeCloseTo(5 / 9, 10);
    expect(c.fleissKappa.kappa).toBeCloseTo(0.625, 10);
  });
  it("score spread over records scored in every run: [20, 0, 40]", () => {
    expect(c.scoreSpread).toEqual({ records: 3, median: 20, p90: expect.closeTo(36, 10) });
  });
  it("recall and work saved across runs (the repeated-run headline: mean, min, max)", () => {
    expect(c.recall).toEqual({ mean: 1, min: 1, max: 1 });
    // Records left unread: run a 1 of 4, run b 2 of 4, run c 1 of 4.
    expect(c.workSavedAtDecisions).toEqual({ mean: expect.closeTo(1 / 3, 10), min: 0.25, max: 0.5 });
    // Precision: 1/3, 1/2, 1/3.
    expect(c.precisionLowerBound.max).toBe(0.5);
  });
  it("refuses runs on different records", () => {
    expect(() => consistency([runs[0]!, { runId: "x", records: runs[1]!.records.slice(1) }], new Set())).toThrow(/different record set/);
  });
});

describe("majorityVote", () => {
  const v = new Map(majorityVote(runs).map((x) => [x.pmid, x]));
  it("2 of 3 in -> include; mean score", () => {
    expect(v.get("3")!.decision).toBe("include");
    expect(v.get("3")!.score).toBeCloseTo(130 / 3, 10);
  });
  it("keeps pass-through as pass-through", () => {
    expect(v.get("4")).toMatchObject({ source: "pass_through", decision: "include", score: null });
  });
  it("a 1-1 tie counts as include", () => {
    const tie = majorityVote([
      { runId: "a", records: [r("9", "include", 60)] },
      { runId: "b", records: [r("9", "exclude", 20)] },
    ]);
    expect(tie[0]!.decision).toBe("include");
  });
});
