// End-to-end test of `sarc score` on a synthetic repo folder (synthetic PMIDs, no network, no API).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DecisionRecord } from "@sarc/core";
import { RecordCache, type PubmedRecord } from "@sarc/sources";
import { sha256File } from "@sarc/core";
import { parse as parseYaml } from "yaml";
import { criteriaVersions, scoreRun, scoreRuns } from "./score.ts";

let root: string;
const ctx = () => ({ root, log: () => {} });
const P = (i: number) => String(90000100 + i);
const POOL = Array.from({ length: 20 }, (_, i) => P(i)); // gold: P(0), P(1)
const goldCsv = (pmids: string[], notes = "") =>
  "review_id,pmid,notes\n" + pmids.map((p) => `x,${p},${notes}`).join("\n") + "\n";

function record(pmid: string, i: number): PubmedRecord {
  return {
    pmid, kind: "article", title: `SYNTHETIC TITLE ${pmid}`, abstract: i === 19 ? null : "synthetic", abstractSections: [], abstractSource: i === 19 ? null : "main",
    hasAbstract: i !== 19, journal: null, year: 2015, publicationTypes: ["Journal Article"], languages: ["eng"], doi: null,
    entrezDate: i < 10 ? "2015-01-01" : "2020-01-01", meshHeadings: [], keywords: [],
  };
}

function writeRun(id: string, model: string, decide: (i: number) => [DecisionRecord["decision"], number]) {
  const decisions: DecisionRecord[] = POOL.map((pmid, i) =>
    i === 19
      ? { pmid, source: "pass_through", decision: "include", criteria: [], reason: "no_abstract", inclusion_score: null, round: null }
      : { pmid, source: "model", decision: decide(i)[0], criteria: decide(i)[0] === "exclude" ? ["I2"] : [], reason: "SYNTHETIC REASON", inclusion_score: decide(i)[1], round: 1 },
  );
  mkdirSync(join(root, "results", "raw", id), { recursive: true });
  writeFileSync(join(root, "results", "raw", id, "decisions.jsonl"), decisions.map((d) => JSON.stringify(d)).join("\n") + "\n");
  const manifest = {
    runId: id, review: "erj-2022", mode: "abstract", model, settings: { thinking: "off", effort: "medium" },
    selection: { selectedSha256: "same", poolFile: "gold/pools/erj-2022.pmids.txt" }, prompt: { templateSha256: "t", systemPromptSha256: "s" }, criteria: { sha256: "c" },
    records: { selected: 20, sent: 19, passedThrough: 1 }, cost: { actualUsd: 0.01 },
  };
  writeFileSync(join(root, "results", "runs", `${id}.json`), JSON.stringify(manifest));
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "sarc-score-"));
  for (const d of ["gold/pools", "results/runs"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "gold", "pools", "erj-2022.pmids.txt"), POOL.join("\n") + "\n");
  writeFileSync(join(root, "gold", "erj-2022.csv"), goldCsv([P(0), P(1)]));
  writeFileSync(join(root, "gold", "jaha-2021.csv"), goldCsv([P(0)]));
  const cache = new RecordCache(join(root, "data", "cache", "pubmed.sqlite"));
  cache.putMany(POOL.map(record));
  cache.close();
  // Run a: gold P0 scored 90, P1 excluded (score 30). Run b: P1 unsure at 60. Run c: same as a.
  const base = (i: number): [DecisionRecord["decision"], number] => (i === 0 ? ["include", 90] : i === 1 ? ["exclude", 30] : i < 4 ? ["unsure", 50] : ["exclude", 10]);
  writeRun("run-a", "claude-haiku-5-5", base);
  writeRun("run-b", "claude-haiku-5-5", (i) => (i === 1 ? ["unsure", 60] : base(i)));
  writeRun("run-c", "claude-haiku-5-5", base);
  writeRun("run-s", "claude-sonnet-5-5", base);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("criteria versions", () => {
  const repo = join(import.meta.dirname, "..", "..", "..");
  for (const id of ["erj-2022", "jaha-2021"]) {
    it(`${id}: the current criteria file is listed in criteria/versions.json under its own version`, () => {
      const file = join(repo, "criteria", `${id}.yaml`);
      expect(criteriaVersions(repo).get(sha256File(file))).toBe((parseYaml(readFileSync(file, "utf8")) as { version: number }).version);
    });
  }
});

describe("sarc score", () => {
  it("--run: confusion counts, missed gold, error files without text", () => {
    const f = scoreRun(ctx(), "run-a");
    const e = f.metrics.all;
    // Included: P0 (TP), P2 P3 (FP), P19 pass-through (FP). Excluded: P1 (FN), 15 others (TN).
    expect(e.confusion).toEqual({ tp: 1, fp: 3, fn: 1, tn: 15 });
    expect(e.missedGold).toEqual([P(1)]);
    expect(f.cost.usdPer1000Records).toBeCloseTo(0.5, 10);
    const committed = readFileSync(join(root, "results", "error-analysis", "run-a.csv"), "utf8");
    expect(committed).not.toMatch(/SYNTHETIC (TITLE|REASON)/);
    expect(readFileSync(join(root, "results", "raw", "error-analysis", "run-a.csv"), "utf8")).toMatch(/SYNTHETIC REASON/);
    const json = readFileSync(join(root, "results", "metrics", "run-a.json"), "utf8");
    expect(json).not.toMatch(/SYNTHETIC/);
    expect(readFileSync(join(root, "results", "metrics", "SUMMARY.md"), "utf8")).toContain("`run-a`");
  });

  it("--runs: consistency and majority vote", () => {
    const f = scoreRuns(ctx(), ["run-a", "run-b", "run-c"]);
    expect(f.consistency.flips).toEqual({ count: 1, pmids: [P(1)] });
    expect(f.consistency.recall).toEqual({ mean: (0.5 + 1 + 0.5) / 3, min: 0.5, max: 1 });
    // Vote: P1 in by 1 of 3 runs -> excluded, so the vote misses it.
    expect(f.vote.all.missedGold).toEqual([P(1)]);
    expect(f.id).toMatch(/^erj-2022-haiku-5-5-abs-vote3-[0-9a-f]{8}$/);
    // Claude vs team per run: run a and c include P0 P2 P3 P19 (team P0 P1) -> 1/5; run b adds P1 -> 2/5.
    expect(f.agreementMeanOfRuns.allRecords.overlap).toEqual({ mean: expect.closeTo((0.2 + 0.4 + 0.2) / 3, 10), min: 0.2, max: 0.4 });
    const summary = readFileSync(join(root, "results", "metrics", "SUMMARY.md"), "utf8");
    expect(summary).toContain("## Headline: mean over repeated runs");
    expect(summary).toContain("| erj-2022 | c | haiku-5-5 | abstract | 3 | 20 | 2 | 66.7% (50.0%-100.0%)");
  });

  it("--runs refuses runs from different models", () => {
    expect(() => scoreRuns(ctx(), ["run-a", "run-s"])).toThrow(/differs .* in model/);
  });

  describe("owner categories", () => {
    const file = (name: string) => join(root, "results", "error-analysis", name);
    const read = (name: string) => readFileSync(file(name), "utf8");
    const scoreLogged = (id: string) => {
      const logged: string[] = [];
      scoreRun({ root, log: (m) => logged.push(m) }, id);
      return logged;
    };
    const HEAD = "run_id,pmid,error_type,category,note\n";

    it("re-scoring keeps categories and notes already in the per-run file", () => {
      writeRun("run-k", "claude-haiku-5-5", (i) => (i === 0 ? ["include", 90] : i === 2 ? ["unsure", 50] : ["exclude", 10]));
      scoreRun(ctx(), "run-k");
      const blank = read("run-k.csv");
      const filled = blank.replace(new RegExp(`^(${P(2)},.*,FP),,$`, "m"), '$1,mixed population,"synthetic note, with comma"');
      expect(filled).not.toBe(blank);
      writeFileSync(file("run-k.csv"), filled);
      expect(scoreLogged("run-k")).toEqual([]);
      expect(read("run-k.csv")).toBe(filled);
    });

    it("the master files fill a blank per-run file; the later file wins; SUMMARY.md counts them", () => {
      writeRun("run-m", "claude-haiku-5-5", (i) => (i === 0 ? ["include", 90] : i === 2 ? ["unsure", 50] : ["exclude", 10]));
      scoreRun(ctx(), "run-m");
      writeFileSync(file("categories-2030-01-02.csv"), `# later\n${HEAD}run-m,${P(2)},FP,model error,later note\n`);
      writeFileSync(file("categories-2030-01-01.csv"), `# earlier\n${HEAD}run-m,${P(1)},FN,criteria ambiguous,\nrun-m,${P(2)},FP,other,earlier note\nrun-other,${P(19)},FP,other,\n`);
      expect(scoreLogged("run-m")).toEqual([]);
      const csv = read("run-m.csv");
      expect(csv).toContain("# category (owner decided 2030-01-02;");
      expect(csv).toMatch(new RegExp(`^${P(1)},.*,FN,criteria ambiguous,$`, "m"));
      expect(csv).toMatch(new RegExp(`^${P(2)},.*,FP,model error,later note$`, "m"));
      expect(csv).toMatch(new RegExp(`^${P(19)},.*,FP,,$`, "m"));
      const summary = readFileSync(join(root, "results", "metrics", "SUMMARY.md"), "utf8");
      expect(summary).toContain("## Error categories");
      // Rows, the nine categories in order, not categorised yet, no abstract.
      expect(summary).toContain("| `run-m` | FN | 1 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |");
      expect(summary).toContain("| `run-m` | FP | 2 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 |");
    });

    it("reports categorised rows that disappear, naming the run and PMIDs", () => {
      const decide = (extra: number) => (i: number): [DecisionRecord["decision"], number] => (i === 0 ? ["include", 90] : i === extra ? ["unsure", 50] : ["exclude", 10]);
      writeRun("run-d", "claude-haiku-5-5", decide(5));
      scoreRun(ctx(), "run-d");
      writeFileSync(file("run-d.csv"), read("run-d.csv").replace(new RegExp(`^(${P(5)},.*,FP),,$`, "m"), "$1,other,"));
      writeFileSync(file("categories-2030-01-03.csv"), `${HEAD}run-d,${P(7)},FP,other,\n`);
      writeRun("run-d", "claude-haiku-5-5", decide(6));
      const logged = scoreLogged("run-d");
      expect(logged).toHaveLength(2);
      expect(logged[0]).toMatch(new RegExp(`WARNING: run-d: 1 categorised row.*${P(7)} \\(FP\\).*still in the master`));
      expect(logged[1]).toMatch(new RegExp(`WARNING: run-d: 1 categorised row.*${P(5)} \\(FP\\).*recover them from git`));
    });
  });
});
