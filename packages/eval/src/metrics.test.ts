import { describe, expect, it } from "vitest";
import { evaluate, evaluateExcludingPassThrough, wss, type ScoredRecord } from "./metrics.ts";

const m = (pmid: string, decision: ScoredRecord["decision"], score: number | null, criteria: string[] = []): ScoredRecord => ({
  pmid,
  source: "model",
  decision,
  score,
  criteria,
});
const pt = (pmid: string): ScoredRecord => ({ pmid, source: "pass_through", decision: "include", score: null, criteria: [] });

describe("evaluate: recall, precision, work saved (hand-computed)", () => {
  // 10 records, gold g1-g4. Included: g1 g2 g3 (TP 3) and n1 n2 (FP 2); excluded: g4 (FN 1), n3-n6 (TN 4).
  const records = [
    m("1", "include", 90), m("2", "unsure", 60), pt("3"), m("4", "exclude", 5, ["I2"]),
    m("11", "include", 70), m("12", "unsure", 40),
    m("13", "exclude", 10, ["I2", "E3"]), m("14", "exclude", 5, ["I1"]), m("15", "exclude", 5, ["I2"]), m("16", "exclude", 1, ["E2"]),
  ];
  const gold = new Set(["1", "2", "3", "4"]);
  const e = evaluate(records, gold);

  it("counts unsure and pass-through as include", () => {
    expect(e.confusion).toEqual({ tp: 3, fp: 2, fn: 1, tn: 4 });
  });
  it("recall 3/4, precision 3/5, work saved 5/10", () => {
    expect(e.recall.value).toBe(0.75);
    expect(e.recall.ci95![0]).toBeCloseTo(0.3006, 4); // Wilson, 3/4
    expect(e.recall.ci95![1]).toBeCloseTo(0.9544, 4);
    expect(e.precisionLowerBound.value).toBe(0.6);
    expect(e.workSavedAtDecisions.value).toBe(0.5);
    expect(e.missedGold).toEqual(["4"]);
  });
  it("counts rule ids on exclusions", () => {
    expect(e.exclusionRuleIds).toEqual({ E2: 1, E3: 1, I1: 1, I2: 3 });
  });
  it("says recall is undefined when there is no gold, rather than 0%", () => {
    const u = evaluate(records, new Set());
    expect(u.recall.value).toBeNull();
    expect(u.recall.ci95).toBeNull();
    expect(u.wss95).toBeNull();
  });
});

describe("WSS@95", () => {
  it("tie at the cut: worst 45%, best 65%", () => {
    // N 10, gold A and C, so ceil(0.95 x 2) = 2 needed. Ranking: A 90, B 80, then C D E tied at 70.
    // Before the tie: 2 read, 1 gold. Best: C first -> read 3 -> 7/10 - 0.05 = 0.65.
    // Worst: C last of the three -> read 5 -> 5/10 - 0.05 = 0.45.
    const recs = [
      m("A", "include", 90), m("B", "include", 80), m("C", "unsure", 70), m("D", "unsure", 70), m("E", "unsure", 70),
      m("F", "exclude", 50), m("G", "exclude", 40), m("H", "exclude", 30), m("I", "exclude", 20), m("J", "exclude", 10),
    ];
    const w = wss(recs, new Set(["A", "C"]))!;
    expect(w.goldNeeded).toBe(2);
    expect(w.cut).toEqual({ score: 70, recordsWithThisScore: 3, goldWithThisScore: 1 });
    expect(w.best.read).toBe(3);
    expect(w.best.wss).toBeCloseTo(0.65, 10);
    expect(w.worst.read).toBe(5);
    expect(w.worst.wss).toBeCloseTo(0.45, 10);
  });

  it("pass-through records are read first even with a low-ranked gold record after them", () => {
    // N 10: P1 (pass-through, gold), P2 (pass-through), then S3 95, S4 60 (gold), S5-S10 lower.
    // Read P1 P2 S3 S4 = 4 -> 6/10 - 0.05 = 0.55, no tie.
    const recs = [pt("P1"), pt("P2"), m("S3", "include", 95), m("S4", "unsure", 60), m("S5", "exclude", 40), m("S6", "exclude", 30), m("S7", "exclude", 20), m("S8", "exclude", 10), m("S9", "exclude", 5), m("S10", "exclude", 1)];
    const gold = new Set(["P1", "S4"]);
    const w = wss(recs, gold)!;
    expect(w.unscoredReadFirst).toBe(2);
    expect(w.best.read).toBe(4);
    expect(w.worst.read).toBe(4);
    expect(w.best.wss).toBeCloseTo(0.55, 10);
    expect(w.best.recall).toBe(1);

    // Without pass-through: N 8, gold S4 only; read S3 S4 = 2 -> 6/8 - 0.05 = 0.70.
    const x = evaluateExcludingPassThrough(recs, gold);
    expect(x.passThroughRemoved).toBe(2);
    expect(x.goldAmongPassThrough).toBe(1);
    expect(x.records).toBe(8);
    expect(x.wss95!.best.wss).toBeCloseTo(0.7, 10);
  });

  it("when the always-read block already reaches 95%, the cut is the whole block", () => {
    // Gold P1 only: read P1 and P2 (never part of the block) -> 8/10 - 0.05 = 0.75.
    const recs = [pt("P1"), pt("P2"), ...Array.from({ length: 8 }, (_, i) => m(`S${i}`, "exclude", 50 - i))];
    const w = wss(recs, new Set(["P1"]))!;
    expect(w.cut.score).toBe("unscored");
    expect(w.best.read).toBe(2);
    expect(w.worst.wss).toBeCloseTo(0.75, 10);
  });

  it("needs ceil(0.95 x gold): 20 gold -> 19, 21 gold -> 20", () => {
    const mk = (g: number) => Array.from({ length: g }, (_, i) => m(`g${i}`, "include", 100 - i));
    expect(wss(mk(20), new Set(mk(20).map((r) => r.pmid)))!.goldNeeded).toBe(19);
    expect(wss(mk(21), new Set(mk(21).map((r) => r.pmid)))!.goldNeeded).toBe(20);
  });
});
