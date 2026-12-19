import { describe, expect, it } from "vitest";
import { annotationKey, countCategories, countStudies, ERROR_CATEGORIES, errorCsv, errorCsvLocal, errorRows, mergeAnnotations, NO_ABSTRACT_NOTE, parseAnnotations } from "./error-analysis.ts";
import type { ScoredRecord } from "./metrics.ts";

const rec = (pmid: string, decision: ScoredRecord["decision"]): ScoredRecord => ({ pmid, source: "model", decision, score: 42.5, criteria: ["I2", "E1"] });
const meta = () => ({ year: 2015, publicationTypes: ["Journal Article", "Case Reports"], title: "SYNTHETIC TITLE, with comma" });

describe("error analysis export", () => {
  const records = [rec("1", "exclude"), rec("2", "exclude"), ...Array.from({ length: 60 }, (_, i) => rec(String(100 + i), "unsure"))];
  const gold = new Set(["1", "2", "100"]);
  const out = errorRows(records, gold, meta);

  it("keeps every FN and a reproducible sample of at most 40 FPs", () => {
    expect(out.falseNegatives).toBe(2);
    expect(out.falsePositives).toBe(59);
    expect(out.falsePositivesExported).toBe(40);
    expect(out.rows.filter((r) => r.errorType === "FN").map((r) => r.pmid)).toEqual(["1", "2"]);
    expect(errorRows(records, gold, meta).rows).toEqual(out.rows);
  });

  it("committed CSV has no title or reason; local CSV adds them", () => {
    const csv = errorCsv("x", out.rows);
    expect(csv).not.toContain("SYNTHETIC TITLE");
    expect(csv).toContain("pmid,year,publication_types,decision,score,rule_ids,gold,error_type,category,note\n");
    expect(csv).toContain(`# category (owner fills in): ${ERROR_CATEGORIES.join("; ")}`);
    expect(csv).toContain("1,2015,Journal Article; Case Reports,exclude,42.5,I2 E1,yes,FN,,\n");
    const local = errorCsvLocal("x", out.rows, () => ({ reason: "synthetic reason", title: meta().title }));
    expect(local).toContain('"SYNTHETIC TITLE, with comma"');
    expect(local).toContain("LOCAL ONLY");
  });
});

describe("owner categories and notes", () => {
  const ann = (pmid: string, errorType: string, category: "" | "other" | "model error", note = "") => ({ runId: "", pmid, errorType, category, note });

  it("round-trips through the CSV, including quotes and commas in a note", () => {
    const { rows } = errorRows([rec("1", "exclude")], new Set(["1"]), meta);
    const annotations = new Map([[annotationKey("1", "FN"), { category: "model error" as const, note: 'a "quoted", note' }]]);
    const csv = errorCsv("x", rows, { annotations, decidedOn: "2030-01-02" });
    expect(csv).toContain("# category (owner decided 2030-01-02;");
    expect(parseAnnotations(csv, "x.csv")).toEqual([ann("1", "FN", "model error", 'a "quoted", note')]);
  });

  it("refuses a category that is not in the list", () => {
    expect(() => parseAnnotations("# c\npmid,error_type,category\n1,FP,modle error\n", "x.csv")).toThrow(/x\.csv: unknown category "modle error" for PMID 1/);
  });

  it("later sources win, blanks never erase, and the error type is part of the match", () => {
    const rows = ["1", "2", "3"].map((pmid) => ({ pmid, errorType: "FP" as const }));
    const m = mergeAnnotations(rows, [ann("1", "FP", "other", "old"), ann("2", "FP", "other", "kept"), ann("3", "FN", "other")], [ann("1", "FP", "model error", "new"), ann("2", "FP", "")]);
    expect([...m.annotations]).toEqual([
      ["1 FP", { category: "model error", note: "new" }],
      ["2 FP", { category: "other", note: "kept" }],
    ]);
    expect(m.overridden).toEqual([{ pmid: "1", errorType: "FP" }]);
    expect(m.dropped).toEqual([{ pmid: "3", errorType: "FN", inMaster: false }]);
  });

  it("counts by error type, with no-abstract records separately", () => {
    const lacks = (pmid: string, note: string) => ({ ...ann(pmid, "FP", ""), category: "abstract lacks detail" as const, note });
    const c = countCategories("x", [ann("1", "FN", "other"), lacks("2", NO_ABSTRACT_NOTE), lacks("3", "title-only run; no abstract"), ann("4", "FP", "")])!;
    expect(c.byType.FN).toMatchObject({ rows: 1, uncategorised: 0, noAbstract: 0 });
    expect(c.byType.FN.categories.other).toBe(1);
    expect(c.byType.FP).toMatchObject({ rows: 3, uncategorised: 1, noAbstract: 1 });
    expect(c.byType.FP.categories["abstract lacks detail"]).toBe(2);
    expect(countCategories("y", [ann("1", "FP", "")])).toBeNull();
  });

  it("distinct studies: a study in several runs counts once, and once under each category it was given", () => {
    const c = countStudies([ann("1", "FP", "other"), ann("1", "FP", "other"), ann("2", "FP", "other"), ann("2", "FP", "model error"), ann("1", "FN", "other")]);
    expect(c.rows).toBe(2);
    expect(c.categories.other).toBe(2);
    expect(c.categories["model error"]).toBe(1);
  });
});
