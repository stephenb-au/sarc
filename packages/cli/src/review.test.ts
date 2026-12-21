import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fetchReview } from "./fetch.ts";
import { findRepoRoot, goldCoverage, listReviewsWithSearch, loadGoldPmids, loadReviewSearch, parseCsv } from "./review.ts";

describe("goldCoverage", () => {
  it("counts gold PMIDs found in the pool and lists the missing ones in numeric order", () => {
    const cov = goldCoverage(["30", "4", "100", "4", "7"], ["7", "4", "999"]);
    expect(cov).toEqual({ total: 4, found: 2, missing: ["30", "100"] });
  });

  it("handles an empty pool and empty gold list", () => {
    expect(goldCoverage(["1"], [])).toEqual({ total: 1, found: 0, missing: ["1"] });
    expect(goldCoverage([], ["1"])).toEqual({ total: 0, found: 0, missing: [] });
  });
});

describe("parseCsv", () => {
  it("handles quoted fields with commas, quotes and newlines", () => {
    const csv = 'a,b,c\n1,"x, y","say ""hi"""\r\n2,,"two\nlines"\n';
    expect(parseCsv(csv)).toEqual([
      { a: "1", b: "x, y", c: 'say "hi"' },
      { a: "2", b: "", c: "two\nlines" },
    ]);
  });
});

describe("a review whose search file is not in the repo", () => {
  it("points to the pinned records instead", async () => {
    const root = mkdtempSync(join(tmpdir(), "sarc-review-"));
    try {
      mkdirSync(join(root, "criteria"));
      writeFileSync(join(root, "criteria", "x.yaml"), "id: x\nsearch:\n  pubmed_query: criteria/search/x.pubmed.txt\n");
      await expect(fetchReview("x", { root, refresh: false, updatePool: false, log: () => {} })).rejects.toThrow(/not in this repository.*fetch --pool x/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("repo criteria and gold files", () => {
  const root = findRepoRoot();

  it("finds both reviews' searches", () => {
    expect(listReviewsWithSearch(root)).toEqual(expect.arrayContaining(["erj-2022", "jaha-2021"]));
    expect(loadReviewSearch(root, "erj-2022")).toMatchObject({
      queryFile: "criteria/search/erj-2022.pubmed.txt",
      dateLimit: '("1980/01/01"[dp] : "2019/06/30"[dp])',
      previous: { date: "2026-12-07", records: 1421 },
    });
    expect(loadReviewSearch(root, "jaha-2021").queryFile).toBe("criteria/search/jaha-2021.pubmed.txt");
  });

  it("reads the gold PMID lists", () => {
    expect(loadGoldPmids(root, "erj-2022")).toHaveLength(21);
    expect(loadGoldPmids(root, "jaha-2021")).toHaveLength(34);
  });
});
