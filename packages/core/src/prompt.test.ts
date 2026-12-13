import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import type { PubmedRecord } from "@sarc/sources";
import { Criteria, ruleIds } from "./criteria.ts";
import { renderRecord, renderSystemPrompt } from "./prompt.ts";

const root = join(import.meta.dirname, "..", "..", "..");
const template = readFileSync(join(root, "packages/core/prompts/screen-v1.md"), "utf8");
const load = (id: string) => Criteria.parse(parseYaml(readFileSync(join(root, "criteria", `${id}.yaml`), "utf8")));

describe("renderSystemPrompt", () => {
  for (const id of ["erj-2022", "jaha-2021"]) {
    const c = load(id);
    const raw = parseYaml(readFileSync(join(root, "criteria", `${id}.yaml`), "utf8"));
    const prompt = renderSystemPrompt(template, c);

    it(`${id}: contains every abstract-stage rule and no full-text rule`, () => {
      const all = [...c.criteria.include, ...c.criteria.exclude];
      for (const r of all.filter((r) => r.stage === "abstract")) expect(prompt).toContain(`- ${r.id}: `);
      for (const r of all.filter((r) => r.stage === "full_text")) {
        expect(prompt).not.toContain(`- ${r.id}: `);
        expect(prompt).not.toContain(r.rule.replace(/\s+/g, " ").trim());
      }
      expect(prompt).toContain(`Use only these ids: ${ruleIds(c, ["abstract"]).join(", ")}.`);
    });

    it(`${id}: never names the review`, () => {
      const forbidden = [raw.review.title, raw.review.journal, String(raw.review.pmid), raw.review.pmcid, raw.review.doi, id];
      for (const f of forbidden) expect(prompt.toLowerCase()).not.toContain(String(f).toLowerCase());
      expect(prompt).not.toMatch(/\{\{|\}\}/);
    });
  }

  it("rejects unknown placeholders", () => {
    expect(() => renderSystemPrompt("{{NOPE}}", load("erj-2022"))).toThrow(/Unknown placeholder/);
  });

  it("can add full-text rules for the ablation", () => {
    const c = load("erj-2022");
    expect(renderSystemPrompt(template, c, ["abstract", "full_text"])).toContain("- I5: ");
  });
});

const synthetic: PubmedRecord = {
  pmid: "90000001",
  kind: "article",
  title: "Synthetic title",
  abstract: "BACKGROUND: Placeholder.",
  abstractSections: [{ label: "BACKGROUND", text: "Placeholder." }],
  abstractSource: "main",
  hasAbstract: true,
  journal: "Journal of Synthetic Examples",
  year: 2015,
  publicationTypes: ["Journal Article"],
  languages: ["eng", "fre"],
  doi: "10.0000/synthetic.0001",
  entrezDate: null,
  meshHeadings: [{ descriptor: "Example Condition", major: true, qualifiers: ["drug therapy"] }],
  keywords: ["k"],
};

describe("renderRecord", () => {
  it("shows the record without PMID or DOI", () => {
    const m = renderRecord(synthetic);
    expect(m).toContain("Title: Synthetic title");
    expect(m).toContain("Language: English, French");
    expect(m).toContain("MeSH headings: Example Condition / drug therapy (major topic)");
    expect(m).toContain("Abstract:\nBACKGROUND: Placeholder.");
    expect(m).not.toContain("90000001");
    expect(m).not.toContain("10.0000");
  });

  it("withholds the abstract in title-only mode and marks missing abstracts", () => {
    expect(renderRecord(synthetic, "title_only")).toContain("Abstract: (no abstract available)");
    expect(renderRecord(synthetic, "title_only")).not.toContain("Placeholder.");
    expect(renderRecord({ ...synthetic, abstract: null, hasAbstract: false })).toContain("(no abstract available)");
  });
});
