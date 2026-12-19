// Error-analysis rows: every missed gold record (FN) and a reproducible sample of false positives.
import { samplePmids } from "@sarc/core";
import { csvLine, parseCsv } from "./csv.ts";
import { isIncluded, type ScoredRecord } from "./metrics.ts";

export const ERROR_CATEGORIES = [
  "abstract lacks detail",
  "criteria ambiguous",
  "study design mislabelled",
  "mixed population",
  "not in English",
  "model error",
  "reviewer judgement",
  "would pass a human first screen",
  "other",
] as const;
export type ErrorCategory = (typeof ERROR_CATEGORIES)[number];

/** Notes starting with this mark no-abstract records that passed through unscreened. */
export const NO_ABSTRACT_NOTE = "no abstract; kept automatically by design";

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

// ---------- Categories and notes (decided by the owner) ----------

/** What the owner decided about one error row. Blank strings mean "nothing recorded". */
export interface Annotation {
  category: ErrorCategory | "";
  note: string;
}

/** One row of a per-run export or of a master file (results/error-analysis/categories-<date>.csv). */
export interface AnnotatedRow extends Annotation {
  /** Master files only; "" in a per-run export. */
  runId: string;
  pmid: string;
  errorType: string;
}

export type Annotations = ReadonlyMap<string, Annotation>;

export const annotationKey = (pmid: string, errorType: string) => `${pmid} ${errorType}`;

/** Read the category and note columns of an export or master file. Throws on a category that is not in the list. */
export function parseAnnotations(text: string, file: string): AnnotatedRow[] {
  const body = text.replace(/^(?:#.*(?:\r?\n|$))+/, "");
  return parseCsv(body).map((r) => {
    const category = r.category ?? "";
    if (!r.pmid || !r.error_type) throw new Error(`${file}: a row has no pmid or error_type.`);
    if (category !== "" && !(ERROR_CATEGORIES as readonly string[]).includes(category)) {
      throw new Error(`${file}: unknown category "${category}" for PMID ${r.pmid}. Use one of: ${ERROR_CATEGORIES.join("; ")}.`);
    }
    return { runId: r.run_id ?? "", pmid: r.pmid, errorType: r.error_type, category: category as ErrorCategory | "", note: r.note ?? "" };
  });
}

export interface MergedAnnotations {
  annotations: Map<string, Annotation>;
  /** Annotated rows that are not among the new rows, so the export can no longer hold them. */
  dropped: { pmid: string; errorType: string; inMaster: boolean }[];
  /** Rows where the master replaced a different, non-blank value in the per-run file. */
  overridden: { pmid: string; errorType: string }[];
}

/**
 * Categories and notes for a new export. Sources are applied in order: the existing per-run file, then
 * the master rows for this run (oldest first). A later value wins; a blank never erases a value.
 */
export function mergeAnnotations(rows: readonly Pick<ErrorRow, "pmid" | "errorType">[], existing: readonly AnnotatedRow[], master: readonly AnnotatedRow[]): MergedAnnotations {
  const all = new Map<string, Annotation & { pmid: string; errorType: string; inMaster: boolean }>();
  const apply = (source: readonly AnnotatedRow[], inMaster: boolean) => {
    for (const r of source) {
      if (!r.category && !r.note) continue;
      const key = annotationKey(r.pmid, r.errorType);
      const old = all.get(key);
      all.set(key, { pmid: r.pmid, errorType: r.errorType, category: r.category || (old?.category ?? ""), note: r.note || (old?.note ?? ""), inMaster });
    }
  };
  apply(existing, false);
  const before = new Map(all);
  apply(master, true);

  const current = new Set(rows.map((r) => annotationKey(r.pmid, r.errorType)));
  const out: MergedAnnotations = { annotations: new Map(), dropped: [], overridden: [] };
  for (const [key, { pmid, errorType, category, note, inMaster }] of all) {
    if (!current.has(key)) {
      out.dropped.push({ pmid, errorType, inMaster });
      continue;
    }
    out.annotations.set(key, { category, note });
    const old = before.get(key);
    if (old && ((old.category && old.category !== category) || (old.note && old.note !== note))) out.overridden.push({ pmid, errorType });
  }
  return out;
}

/** Rows (or distinct studies) per category, still uncategorised, and the no-abstract part of "abstract lacks detail". */
export interface Counts {
  rows: number;
  categories: Record<ErrorCategory, number>;
  uncategorised: number;
  noAbstract: number;
}

export interface CategoryCounts {
  id: string;
  annotated: readonly AnnotatedRow[];
  byType: Record<"FN" | "FP", Counts>;
}

function countBy(rows: readonly AnnotatedRow[], size: (rows: readonly AnnotatedRow[]) => number): Counts {
  return {
    rows: size(rows),
    categories: Object.fromEntries(ERROR_CATEGORIES.map((c) => [c, size(rows.filter((r) => r.category === c))])) as Record<ErrorCategory, number>,
    uncategorised: size(rows.filter((r) => !r.category)),
    noAbstract: size(rows.filter((r) => r.category === "abstract lacks detail" && r.note.startsWith(NO_ABSTRACT_NOTE))),
  };
}

/** Count categories in one run's export. Null when no row has a category yet. */
export function countCategories(id: string, rows: readonly AnnotatedRow[]): CategoryCounts | null {
  if (!rows.some((r) => r.category)) return null;
  const count = (errorType: "FN" | "FP") => countBy(rows.filter((r) => r.errorType === errorType), (x) => x.length);
  return { id, annotated: rows, byType: { FN: count("FN"), FP: count("FP") } };
}

/** The same counts over distinct PMIDs: a study counts once per cell, however many runs it appears in. */
export const countStudies = (rows: readonly AnnotatedRow[]): Counts => countBy(rows, (x) => new Set(x.map((r) => r.pmid)).size);

// ---------- CSV exports ----------

const HEADER = ["pmid", "year", "publication_types", "decision", "score", "rule_ids", "gold", "error_type", "category", "note"];

/** Owner input for an export: categories and notes by row, and the date of the master file they came from. */
export interface OwnerInput {
  annotations: Annotations;
  decidedOn: string | null;
}
const NO_INPUT: OwnerInput = { annotations: new Map(), decidedOn: null };

function commentLines(id: string, decidedOn: string | null): string[] {
  const who = decidedOn ? `owner decided ${decidedOn}; proposed by Claude chat, see docs/decisions.md` : "owner fills in";
  return [
    `# Error analysis for ${id}. All false negatives (FN); false positives (FP) as a random sample of up to ${FP_SAMPLE_SIZE} (seed ${FP_SAMPLE_SEED}).`,
    `# category (${who}): ${ERROR_CATEGORIES.join("; ")}`,
  ];
}

function rowFields(r: ErrorRow, annotations: Annotations) {
  const a = annotations.get(annotationKey(r.pmid, r.errorType));
  return [r.pmid, r.year, r.publicationTypes.join("; "), r.decision, r.score === null ? "" : Math.round(r.score * 10) / 10, r.ruleIds.join(" "), r.gold ? "yes" : "no", r.errorType, a?.category, a?.note];
}

/** Committed CSV: identifiers, metadata, decisions and the owner's categories (no titles, abstracts or reasons). */
export function errorCsv(id: string, rows: readonly ErrorRow[], owner: OwnerInput = NO_INPUT): string {
  return [...commentLines(id, owner.decidedOn), csvLine(HEADER), ...rows.map((r) => csvLine(rowFields(r, owner.annotations)))].join("\n") + "\n";
}

/** Local CSV (git-ignored): the same rows plus Claude's reason and the record title. */
export function errorCsvLocal(id: string, rows: readonly ErrorRow[], extra: (pmid: string) => { reason: string; title: string }, owner: OwnerInput = NO_INPUT): string {
  const lines = rows.map((r) => {
    const e = extra(r.pmid);
    return csvLine([...rowFields(r, owner.annotations), e.reason, e.title]);
  });
  return [...commentLines(id, owner.decidedOn), "# LOCAL ONLY: contains titles and model reasons. Never commit.", csvLine([...HEADER, "reason", "title"]), ...lines].join("\n") + "\n";
}
