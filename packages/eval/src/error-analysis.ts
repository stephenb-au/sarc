// Error-analysis rows: every missed gold record (FN) and a reproducible sample of false positives.
import { samplePmids } from "@sarc/core";
import { csvLine } from "./csv.ts";
import { isIncluded, type ScoredRecord } from "./metrics.ts";

export const ERROR_CATEGORIES = [
  "abstract lacks detail",
  "criteria ambiguous",
  "study design mislabelled",
  "mixed population",
  "not in English",
  "model error",
  "reviewer judgement",
  "other",
] as const;

export const FP_SAMPLE_SIZE = 40;
export const FP_SAMPLE_SEED = 20261213;

export interface RecordMeta {
  year: number | null;
  publicationTypes: string[];
  /** Local export only. */
  title: string;
}

export interface ErrorRow {
  pmid: string;
  year: number | null;
  publicationTypes: string[];
  decision: string;
  source: ScoredRecord["source"];
  score: number | null;
  ruleIds: string[];
  gold: boolean;
  errorType: "FN" | "FP";
}

export function errorRows(records: readonly ScoredRecord[], gold: ReadonlySet<string>, meta: (pmid: string) => RecordMeta, seed = FP_SAMPLE_SEED) {
  const fn = records.filter((r) => gold.has(r.pmid) && !isIncluded(r));
  const fpAll = records.filter((r) => !gold.has(r.pmid) && isIncluded(r));
  const fpPick = new Set(samplePmids(fpAll.map((r) => r.pmid).sort((a, b) => Number(a) - Number(b)), FP_SAMPLE_SIZE, seed));
  const fp = fpAll.filter((r) => fpPick.has(r.pmid));
  const row = (r: ScoredRecord, errorType: "FN" | "FP"): ErrorRow => {
    const m = meta(r.pmid);
    return {
      pmid: r.pmid,
      year: m.year,
      publicationTypes: m.publicationTypes,
      decision: r.source === "pass_through" ? "include (pass-through)" : r.source === "failed" ? "unsure (no valid response)" : r.decision,
      source: r.source,
      score: r.score,
      ruleIds: r.criteria,
      gold: gold.has(r.pmid),
      errorType,
    };
  };
  return {
    rows: [...fn.map((r) => row(r, "FN")), ...fp.map((r) => row(r, "FP"))],
    falseNegatives: fn.length,
    falsePositives: fpAll.length,
    falsePositivesExported: fp.length,
    seed,
  };
}

const HEADER = ["pmid", "year", "publication_types", "decision", "score", "rule_ids", "gold", "error_type", "category"];

function commentLines(id: string): string[] {
  return [
    `# Error analysis for ${id}. All false negatives (FN); false positives (FP) as a random sample of up to ${FP_SAMPLE_SIZE} (seed ${FP_SAMPLE_SEED}).`,
    `# category (owner fills in): ${ERROR_CATEGORIES.join("; ")}`,
  ];
}

/** Committed CSV: identifiers, metadata and decisions only (no titles, abstracts or reasons). */
export function errorCsv(id: string, rows: readonly ErrorRow[]): string {
  const lines = rows.map((r) =>
    csvLine([r.pmid, r.year, r.publicationTypes.join("; "), r.decision, r.score === null ? "" : Math.round(r.score * 10) / 10, r.ruleIds.join(" "), r.gold ? "yes" : "no", r.errorType, ""]),
  );
  return [...commentLines(id), csvLine(HEADER), ...lines].join("\n") + "\n";
}

/** Local CSV (git-ignored): the same rows plus Claude's reason and the record title. */
export function errorCsvLocal(id: string, rows: readonly ErrorRow[], extra: (pmid: string) => { reason: string; title: string }): string {
  const lines = rows.map((r) => {
    const e = extra(r.pmid);
    return csvLine([r.pmid, r.year, r.publicationTypes.join("; "), r.decision, r.score === null ? "" : Math.round(r.score * 10) / 10, r.ruleIds.join(" "), r.gold ? "yes" : "no", r.errorType, "", e.reason, e.title]);
  });
  return [...commentLines(id), "# LOCAL ONLY: contains titles and model reasons. Never commit.", csvLine([...HEADER, "reason", "title"]), ...lines].join("\n") + "\n";
}
