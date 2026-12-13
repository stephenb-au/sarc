import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { humanAgreement, inSharedScope, isTnfFlagged, overlap, setKappa, teamAgreement } from "./agreement.ts";
import { parseCsv } from "./csv.ts";
import type { ScoredRecord } from "./metrics.ts";

// Real gold lists (PMIDs and notes only) and their PubMed entry dates, fixed in a fixture.
const gold = (id: string) =>
  parseCsv(readFileSync(new URL(`../../../gold/${id}.csv`, import.meta.url), "utf8")).map((r) => ({ pmid: r["pmid"]!, tnf: isTnfFlagged(r["notes"] ?? "") }));
const dates = JSON.parse(readFileSync(new URL("../test-fixtures/gold-entrez-dates.json", import.meta.url), "utf8")) as Record<string, string>;

describe("shared scope (owner decision 2026-12-12)", () => {
  it("entry on 30 June 2019 is in; 1 July is out; TNF-alpha studies are out", () => {
    expect(inSharedScope("2019-06-30", false)).toBe(true);
    expect(inSharedScope("2019-07-01", false)).toBe(false);
    expect(inSharedScope("2010-01-01", true)).toBe(false);
    expect(() => inSharedScope(null, false)).toThrow(/missing/);
  });

  it("reproduces gold/overlap.md from the real gold CSVs: 33 in scope, 15 both, overlap 0.45", () => {
    const a = gold("jaha-2021");
    const b = gold("erj-2022");
    expect(a.filter((s) => s.tnf).map((s) => s.pmid).sort()).toEqual(["31500815", "32889044"]);
    const r = humanAgreement({ a: { id: "jaha-2021", studies: a }, b: { id: "erj-2022", studies: b }, entrez: new Map(Object.entries(dates)), universe: [] });
    expect(r.goldStudies).toBe(40);
    expect(r.overlap).toEqual({ either: 33, both: 15, onlyA: 12, onlyB: 6, jaccard: 15 / 33 });
    expect(r.overlap.jaccard!.toFixed(2)).toBe("0.45");
    // With only gold records in the universe, no record is "neither".
    expect(r.approximateKappa.table).toEqual({ both: 15, onlyA: 12, onlyB: 6, neither: 0 });
  });
});

describe("overlap and setKappa", () => {
  it("counts a record missing from a list as excluded by it", () => {
    const a = new Set(["1", "2", "3"]);
    const b = new Set(["2", "3", "4"]);
    expect(overlap(a, b)).toEqual({ either: 4, both: 2, onlyA: 1, onlyB: 1, jaccard: 0.5 });
    const k = setKappa(["1", "2", "3", "4", "5", "6"], a, b);
    // po = 4/6; a-yes 3/6, b-yes 3/6 -> pe 0.5; kappa = (2/3 - 1/2) / (1/2) = 1/3.
    expect(k.table).toEqual({ both: 2, onlyA: 1, onlyB: 1, neither: 2 });
    expect(k.kappa).toBeCloseTo(1 / 3, 10);
  });

  it("Claude vs team uses screened-in records as Claude's list", () => {
    const rec = (pmid: string, decision: ScoredRecord["decision"]): ScoredRecord => ({ pmid, source: "model", decision, score: 50, criteria: [] });
    const t = teamAgreement([rec("1", "include"), rec("2", "unsure"), rec("3", "exclude"), rec("4", "exclude")], new Set(["1", "3"]), (p) => p !== "4");
    expect(t.allRecords.overlap).toEqual({ either: 3, both: 1, onlyA: 1, onlyB: 1, jaccard: 1 / 3 });
    expect(t.sharedScope.records).toBe(3);
  });
});
