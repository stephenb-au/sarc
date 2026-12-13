import { describe, expect, it } from "vitest";
import type { ScoredRecord } from "./metrics.ts";
import { allocate, compareThinking, selectThinkingSample } from "./thinking.ts";

describe("thinking-test selection", () => {
  it("allocates in proportion, largest remainder", () => {
    expect(allocate(40, { erj: 144, jaha: 64 })).toEqual({ erj: 28, jaha: 12 }); // 27.69 / 12.31
    expect(allocate(3, { erj: 25, jaha: 12 })).toEqual({ erj: 2, jaha: 1 }); // 2.03 / 0.97
    expect(allocate(0, { a: 1 })).toEqual({ a: 0 });
  });

  it("takes all candidates when there are fewer than the sample size, then tops up", () => {
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i));
    const s = selectThinkingSample({ erj: ids(1000, 25), jaha: ids(2000, 12) }, { erj: ids(3000, 50), jaha: ids(4000, 50) }, 40, 7);
    expect(s.perReview["erj"]).toMatchObject({ candidates: 25, fromCandidates: 25, topUp: 2 });
    expect(s.perReview["jaha"]).toMatchObject({ candidates: 12, fromCandidates: 12, topUp: 1 });
    expect(s.perReview["erj"]!.pmids).toHaveLength(27);
    // Reproducible.
    expect(selectThinkingSample({ erj: ids(1000, 25), jaha: ids(2000, 12) }, { erj: ids(3000, 50), jaha: ids(4000, 50) }, 40, 7)).toEqual(s);
  });

  it("samples candidates when there are more than the sample size", () => {
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i));
    const s = selectThinkingSample({ erj: ids(1000, 144), jaha: ids(2000, 64) }, { erj: [], jaha: [] }, 40, 7);
    expect(s.perReview["erj"]!.pmids).toHaveLength(28);
    expect(s.perReview["jaha"]!.pmids).toHaveLength(12);
    expect(s.perReview["erj"]!.topUp).toBe(0);
  });
});

describe("compareThinking", () => {
  const r = (pmid: string, d: ScoredRecord["decision"]): ScoredRecord => ({ pmid, source: "model", decision: d, score: 50, criteria: [] });
  // Two records, 3 runs per arm. Off: A flips (in, out, out) -> vote out; B in, in, in.
  // On: A in, in, out -> vote in; B in, in, in.
  const off = [["include", "include"], ["exclude", "include"], ["exclude", "unsure"]] as const;
  const on = [["include", "include"], ["unsure", "include"], ["exclude", "include"]] as const;
  const runs = (arms: typeof off | typeof on) => arms.map((d, i) => ({ runId: `r${i}`, records: [r("A", d[0]), r("B", d[1])] }));
  const usage = (out: number) => [0, 1, 2].map(() => new Map([["A", { outputTokens: out, costUsd: 0.001 }], ["B", { outputTokens: out + 10, costUsd: 0.003 }]]));
  const c = compareThinking({ runs: runs(off), usage: usage(100) }, { runs: runs(on), usage: usage(300) }, new Set(["A"]));

  it("counts vote changes and gold inclusions per arm", () => {
    expect(c.voteChanged).toEqual({ count: 1, offInOnOut: 0, offOutOnIn: 1 });
    expect(c.gold).toEqual([{ pmid: "A", offIncluded: 1, onIncluded: 2, runs: 3 }]);
    expect(c.off.flips).toBe(1);
    expect(c.on.flips).toBe(1);
    expect(c.off.sameDecisionAllRuns).toBe(0); // B: include, include, unsure
  });

  it("averages output tokens and cost per record over runs x records", () => {
    expect(c.off.meanOutputTokensPerRecord).toBe(105);
    expect(c.on.meanOutputTokensPerRecord).toBe(305);
    expect(c.on.meanCostUsdPerRecord).toBeCloseTo(0.002, 10);
  });
});
