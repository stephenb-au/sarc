// Read a review's criteria YAML (search settings) and its gold list of included PMIDs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { isTnfFlagged, parseCsv } from "@sarc/eval";
import { z } from "zod";

/** Walk up from `start` to the folder holding pnpm-workspace.yaml. */
export function findRepoRoot(start = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const up = dirname(dir);
    if (up === dir) throw new Error(`No pnpm-workspace.yaml above ${start}`);
    dir = up;
  }
}

const ReviewYaml = z.object({
  id: z.string(),
  search: z
    .object({
      pubmed_query: z.string().optional(),
      pubmed_translation: z.string().optional(),
      pubmed_date_limit: z.string().optional(),
    })
    .loose(),
});

export interface ReviewSearch {
  id: string;
  /** Repo-relative path of the query file. */
  queryFile: string;
  dateLimit: string | null;
  /** Last recorded count from the criteria file (search.coverage_<date>.records), if any. */
  previous: { date: string; records: number } | null;
}

export function loadReviewSearch(root: string, id: string): ReviewSearch {
  const file = join(root, "criteria", `${id}.yaml`);
  if (!existsSync(file)) throw new Error(`No criteria file for review "${id}" (${file})`);
  const y = ReviewYaml.parse(parseYaml(readFileSync(file, "utf8")));
  const queryFile = y.search.pubmed_query ?? y.search.pubmed_translation;
  if (!queryFile) throw new Error(`${file}: search.pubmed_query or search.pubmed_translation is required`);

  let previous: ReviewSearch["previous"] = null;
  for (const [k, v] of Object.entries(y.search)) {
    const m = /^coverage_(\d{4})_(\d{2})_(\d{2})$/.exec(k);
    const records = (v as { records?: unknown } | null)?.records;
    if (m && typeof records === "number") previous = { date: `${m[1]}-${m[2]}-${m[3]}`, records };
  }
  return { id: y.id, queryFile, dateLimit: y.search.pubmed_date_limit ?? null, previous };
}

/** Review ids that have a PubMed search in criteria/. */
export function listReviewsWithSearch(root: string): string[] {
  return readdirSync(join(root, "criteria"))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => f.slice(0, -".yaml".length))
    .filter((id) => {
      try {
        loadReviewSearch(root, id);
        return true;
      } catch {
        return false;
      }
    })
    .sort();
}

export { parseCsv };

/** Included-study PMIDs from gold/<id>.csv. */
export function loadGoldPmids(root: string, id: string): string[] {
  const file = join(root, "gold", `${id}.csv`);
  return parseCsv(readFileSync(file, "utf8"))
    .map((r) => r["pmid"] ?? "")
    .filter((p) => /^\d+$/.test(p));
}

/** Included studies from gold/<id>.csv with the TNF-alpha inhibitor flag from the notes column. */
export function loadGoldStudies(root: string, id: string): { pmid: string; tnf: boolean }[] {
  return parseCsv(readFileSync(join(root, "gold", `${id}.csv`), "utf8"))
    .filter((r) => /^\d+$/.test(r["pmid"] ?? ""))
    .map((r) => ({ pmid: r["pmid"]!, tnf: isTnfFlagged(r["notes"] ?? "") }));
}

export interface GoldCoverage {
  total: number;
  found: number;
  missing: string[];
}

/** How many gold PMIDs are in the pool, and which are not. */
export function goldCoverage(gold: readonly string[], pool: Iterable<string>): GoldCoverage {
  const inPool = new Set(pool);
  const unique = [...new Set(gold)];
  const missing = unique.filter((p) => !inPool.has(p)).sort(byNumber);
  return { total: unique.length, found: unique.length - missing.length, missing };
}

export const byNumber = (a: string, b: string) => Number(a) - Number(b);
