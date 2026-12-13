import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanMarkup, parsePubmedXml } from "./pubmed-xml.ts";

// Synthetic fixture only: never put real abstracts in tests.
const xml = readFileSync(new URL("../test-fixtures/efetch-synthetic.xml", import.meta.url), "utf8");

describe("parsePubmedXml", () => {
  const records = parsePubmedXml(xml);
  const byPmid = new Map(records.map((r) => [r.pmid, r]));

  it("parses every article and book record", () => {
    expect(records.map((r) => r.pmid).sort()).toEqual(["90000001", "90000002", "90000003", "90000004", "90000005"]);
  });

  it("keeps structured abstract labels, strips inline markup and decodes entities", () => {
    const r = byPmid.get("90000001")!;
    expect(r.title).toBe("Synthetic record one: placeholder drug A & drug B in condition X.");
    expect(r.abstractSections).toEqual([
      { label: "BACKGROUND", text: "Placeholder background sentence with a 2 marker." },
      { label: "METHODS", text: "Placeholder methods sentence; dose <10 mg and β symbol." },
      { label: "RESULTS", text: "Placeholder results sentence." },
    ]);
    expect(r.abstract).toBe(
      "BACKGROUND: Placeholder background sentence with a 2 marker.\n\n" +
        "METHODS: Placeholder methods sentence; dose <10 mg and β symbol.\n\n" +
        "RESULTS: Placeholder results sentence.",
    );
    expect(r.hasAbstract).toBe(true);
  });

  it("reads metadata fields", () => {
    const r = byPmid.get("90000001")!;
    expect(r).toMatchObject({
      kind: "article",
      journal: "Journal of Synthetic Examples",
      year: 2015,
      publicationTypes: ["Journal Article", "Observational Study"],
      languages: ["eng"],
      doi: "10.0000/synthetic.0001",
      keywords: ["placeholder keyword", "synthetic"],
    });
    expect(r.meshHeadings).toEqual([
      { descriptor: "Example Condition", major: true, qualifiers: ["drug therapy", "diagnosis"] },
      { descriptor: "Humans", major: false, qualifiers: [] },
    ]);
  });

  it("handles no abstract, MedlineDate, vernacular title and ELocationID DOI", () => {
    const r = byPmid.get("90000002")!;
    expect(r.hasAbstract).toBe(false);
    expect(r.abstract).toBeNull();
    expect(r.abstractSections).toEqual([]);
    expect(r.year).toBe(1998);
    expect(r.title).toBe("Synthetischer Datensatz zwei.");
    expect(r.doi).toBe("10.0000/synthetic.0002");
    expect(r.languages).toEqual(["ger"]);
    expect(r.meshHeadings).toEqual([]);
    expect(r.abstractSource).toBeNull();
  });

  it("reads the PubMed entry date (entrez) from History, for articles and books", () => {
    expect(byPmid.get("90000001")!.entrezDate).toBe("2019-06-30");
    expect(byPmid.get("90000004")!.entrezDate).toBe("2022-11-05");
    // No History block: null, not a guess from another date.
    expect(byPmid.get("90000002")!.entrezDate).toBeNull();
  });

  it("does not double-decode or strip text in ordinary fields", () => {
    // XML "&amp;lt;Studies&amp;gt;" is the literal text "&lt;Studies&gt;"; it must stay that way.
    expect(byPmid.get("90000002")!.journal).toBe("Archives of Placeholder &lt;Studies&gt; \u03b2");
  });

  it("falls back to an English OtherAbstract only when there is no main abstract", () => {
    const r = byPmid.get("90000005")!;
    expect(r.hasAbstract).toBe(true);
    expect(r.abstractSource).toBe("other_english");
    expect(r.abstract).toBe("AIM: Placeholder English other abstract.");
    expect(byPmid.get("90000001")!.abstractSource).toBe("main");
    // A non-English OtherAbstract is not used.
    expect(byPmid.get("90000002")!.hasAbstract).toBe(false);
  });

  it("handles an unlabelled abstract and a missing PubmedData block", () => {
    const r = byPmid.get("90000003")!;
    expect(r.abstract).toBe("One placeholder paragraph without a label.");
    expect(r.abstractSections).toEqual([{ label: null, text: "One placeholder paragraph without a label." }]);
    expect(r.doi).toBeNull();
  });

  it("parses book records", () => {
    const r = byPmid.get("90000004")!;
    expect(r).toMatchObject({ kind: "book", title: "Synthetic book chapter.", year: 2022, hasAbstract: true });
    expect(r.abstract).toBe("SUMMARY: Placeholder chapter summary.");
  });

  it("returns no records for an empty set and rejects non-PubMed XML", () => {
    expect(parsePubmedXml("<?xml version=\"1.0\"?><PubmedArticleSet></PubmedArticleSet>")).toEqual([]);
    expect(() => parsePubmedXml("<eFetchResult><ERROR>bad</ERROR></eFetchResult>")).toThrow(/not a PubmedArticleSet/);
  });
});

describe("cleanMarkup", () => {
  it("decodes numeric and named entities and collapses whitespace (incl. non-breaking)", () => {
    expect(cleanMarkup("a&#160;b &#x2265; c\n  &quot;d&quot;")).toBe("a b \u2265 c \"d\"");
  });
});
