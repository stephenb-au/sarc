import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mkdirSync } from "node:fs";
import { checkBudget, readInFlight, readSpend, spentThisMonth } from "./budget.ts";
import { estimateRunCost } from "./estimate.ts";
import { costUsd } from "./pricing.ts";
import { sha256Pmids, stableStringify } from "./hash.ts";
import { samplePmids } from "./sample.ts";

describe("budget guard", () => {
  it("refuses when spend plus estimate exceeds the cap", () => {
    expect(checkBudget(1, 0.5, 0.6).ok).toBe(false);
    expect(checkBudget(1, 0.5, 0.6).message).toMatch(/^REFUSED/);
    expect(checkBudget(1, 0.5, 0.5).ok).toBe(true);
    expect(checkBudget(Number("x"), 0, 0).ok).toBe(false);
  });

  it("sums only this month's manifests", () => {
    const dir = mkdtempSync(join(tmpdir(), "sarc-runs-"));
    writeFileSync(join(dir, "a.json"), JSON.stringify({ runId: "a", createdAt: "2026-12-01T00:00:00Z", cost: { actualUsd: 1.25 } }));
    writeFileSync(join(dir, "b.json"), JSON.stringify({ runId: "b", createdAt: "2026-12-11T00:00:00Z", cost: { actualUsd: 0.5 } }));
    writeFileSync(join(dir, "c.json"), JSON.stringify({ runId: "c", createdAt: "2026-11-30T23:00:00Z", cost: { actualUsd: 9 } }));
    writeFileSync(join(dir, "d.json"), JSON.stringify({ runId: "d", createdAt: "2026-12-02T00:00:00Z" }));
    expect(spentThisMonth(readSpend(dir), new Date("2026-12-12T00:00:00Z"))).toBeCloseTo(1.75);
    expect(readSpend(join(dir, "missing"))).toEqual([]);
  });

  it("counts started-but-unfinished runs at their no-cache estimate", () => {
    const root = mkdtempSync(join(tmpdir(), "sarc-inflight-"));
    const runs = join(root, "runs");
    const raw = join(root, "raw");
    mkdirSync(runs);
    for (const [id, est] of [["done", 1], ["running", 2.5]] as const) {
      mkdirSync(join(raw, id), { recursive: true });
      writeFileSync(join(raw, id, "config.json"), JSON.stringify({ runId: id, createdAt: "2026-12-13T00:00:00Z", estimate: { noCacheUsd: est } }));
    }
    mkdirSync(join(raw, "error-analysis"));
    writeFileSync(join(runs, "done.json"), JSON.stringify({ runId: "done", createdAt: "2026-12-13T00:00:00Z", cost: { actualUsd: 0.4 } }));
    expect(readInFlight(raw, runs)).toEqual([{ runId: "running", createdAt: "2026-12-13T00:00:00Z", costUsd: 2.5 }]);
    expect(readInFlight(join(root, "nope"), runs)).toEqual([]);
  });
});

describe("cost arithmetic", () => {
  it("applies batch discount and cache prices", () => {
    // Sonnet: 1M input $2, 1M output $10, 1M cache read $0.10, 1M 1h write $4; halved for batch.
    expect(costUsd("claude-sonnet-5-5", { input: 1e6, cacheWrite5m: 0, cacheWrite1h: 1e6, cacheRead: 1e6, output: 1e6 })).toBeCloseTo((2 + 4 + 0.1 + 10) / 2);
    expect(costUsd("claude-haiku-5-5", { input: 1e6, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0 }, false)).toBeCloseTo(0.1);
  });

  it("estimates with and without cache hits", () => {
    const e = estimateRunCost({ model: "claude-sonnet-5-5", records: 10, meanInputTokens: 1000, prefixTokens: 800, outputTokensPerRecord: 100, cacheTtl: "1h" });
    expect(e.noCacheUsd).toBeCloseTo(((10 * 1000 * 2 + 10 * 100 * 10) / 1e6) / 2);
    expect(e.fullCacheUsd).toBeCloseTo(((10 * 200 * 2 + 800 * 4 + 9 * 800 * 0.1 + 1000 * 10) / 1e6) / 2);
    expect(e.fullCacheUsd).toBeLessThan(e.noCacheUsd);
  });
});

describe("hashing and sampling", () => {
  it("hashes PMID lists independent of order and duplicates", () => {
    expect(sha256Pmids(["3", "1", "2", "1"])).toBe(sha256Pmids(["1", "2", "3"]));
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}');
  });

  it("samples reproducibly", () => {
    const pool = Array.from({ length: 100 }, (_, i) => String(i + 1));
    const a = samplePmids(pool, 10, 42);
    expect(a).toHaveLength(10);
    expect(samplePmids([...pool].reverse(), 10, 42)).toEqual(a);
    expect(samplePmids(pool, 10, 43)).not.toEqual(a);
    expect(samplePmids(pool, 500, 1)).toHaveLength(100);
  });
});
