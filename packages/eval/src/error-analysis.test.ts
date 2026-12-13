import { describe, expect, it } from "vitest";
import { ERROR_CATEGORIES, errorCsv, errorCsvLocal, errorRows } from "./error-analysis.ts";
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
    expect(csv).toContain("pmid,year,publication_types,decision,score,rule_ids,gold,error_type,category\n");
    expect(csv).toContain(`# category (owner fills in): ${ERROR_CATEGORIES.join("; ")}`);
    expect(csv).toContain("1,2015,Journal Article; Case Reports,exclude,42.5,I2 E1,yes,FN,\n");
    const local = errorCsvLocal("x", out.rows, () => ({ reason: "synthetic reason", title: meta().title }));
    expect(local).toContain('"SYNTHETIC TITLE, with comma"');
    expect(local).toContain("LOCAL ONLY");
  });
});
