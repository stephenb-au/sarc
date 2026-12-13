// Parse PubMed efetch XML (PubmedArticleSet) into PubmedRecord objects.
import { XMLParser } from "fast-xml-parser";
import type { AbstractSection, AbstractSource, MeshHeading, PubmedRecord } from "./types.ts";

/** Bump when parsing changes, so cached records can be told apart. */
export const PARSER_VERSION = 3;

const ARRAY_TAGS = new Set([
  "PubmedArticle",
  "PubmedBookArticle",
  "AbstractText",
  "Abstract",
  "OtherAbstract",
  "PublicationType",
  "MeshHeading",
  "QualifierName",
  "KeywordList",
  "Keyword",
  "ArticleId",
  "ELocationID",
  "Language",
  "PubMedPubDate",
]);

// Elements that can hold inline markup (<i>, <sup>, <b>, ...). Taken as raw text so the words stay in order.
const RAW_TAGS = ["ArticleTitle", "VernacularTitle", "BookTitle", "AbstractText", "Keyword"];

// One-pass decoder for the five XML entities and numeric character references. The parser's own
// default leaves numeric references (e.g. "&#x3b2;") undecoded; PubMed XML uses them.
const entityDecoder = {
  decode: (text: string) => decodeEntities(text),
  setExternalEntities: () => {},
  addInputEntities: () => {},
  reset: () => {},
  setXmlVersion: () => {},
};

const parser = new XMLParser({
  ignoreAttributes: false,
  entityDecoder,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  stopNodes: RAW_TAGS.map((t) => `*.${t}`),
  isArray: (tagName) => ARRAY_TAGS.has(tagName),
});

type Node = Record<string, unknown>;

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, ent: string) => {
    if (ent.startsWith("#x")) return String.fromCodePoint(parseInt(ent.slice(2), 16));
    if (ent.startsWith("#")) return String.fromCodePoint(parseInt(ent.slice(1), 10));
    return NAMED_ENTITIES[ent] ?? whole;
  });
}

/** Text of a raw (stop-node) element: drop inline tags, decode entities, collapse whitespace. */
export function cleanMarkup(raw: string): string {
  return decodeEntities(raw.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

/** The string inside a parsed node: a string, or an object with #text (when it has attributes). */
function inner(node: unknown): string {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (typeof node === "object" && "#text" in (node as Node)) return inner((node as Node)["#text"]);
  return "";
}

/** Text of an ordinary node: the XML parser has already decoded entities, so only tidy whitespace. */
function text(node: unknown): string {
  return inner(node).replace(/\s+/g, " ").trim();
}

/** Text of a raw (stop-node) element: strip inline tags and decode entities. */
function rawText(node: unknown): string {
  return cleanMarkup(inner(node));
}

function attr(node: unknown, name: string): string | undefined {
  if (node && typeof node === "object") {
    const v = (node as Node)[`@_${name}`];
    if (typeof v === "string") return v;
  }
  return undefined;
}

function obj(node: unknown): Node {
  return node && typeof node === "object" && !Array.isArray(node) ? (node as Node) : {};
}

function arr(node: unknown): unknown[] {
  if (node == null) return [];
  return Array.isArray(node) ? node : [node];
}

function sectionsOf(abstractNode: unknown): AbstractSection[] {
  return arr(obj(abstractNode)["AbstractText"])
    .map((n) => {
      const label = attr(n, "Label") ?? null;
      return { label: label && label.trim() !== "" ? label.trim() : null, text: rawText(n) };
    })
    .filter((s) => s.text !== "");
}

/**
 * The main <Abstract>; if it is missing or empty, the first English <OtherAbstract>
 * (owner decision 2026-12-12).
 */
function parseAbstract(
  abstractNodes: unknown,
  otherAbstractNodes: unknown,
): { sections: AbstractSection[]; source: AbstractSource } {
  const main = sectionsOf(arr(abstractNodes)[0]);
  if (main.length) return { sections: main, source: "main" };
  for (const other of arr(otherAbstractNodes)) {
    if ((attr(other, "Language") ?? "").toLowerCase() !== "eng") continue;
    const sections = sectionsOf(other);
    if (sections.length) return { sections, source: "other_english" };
  }
  return { sections: [], source: null };
}

export function formatAbstract(sections: AbstractSection[]): string | null {
  if (sections.length === 0) return null;
  return sections.map((s) => (s.label ? `${s.label}: ${s.text}` : s.text)).join("\n\n");
}

function parseYear(...candidates: unknown[]): number | null {
  for (const c of candidates) {
    const m = /\b(\d{4})\b/.exec(text(c));
    if (m) return Number(m[1]);
  }
  return null;
}

function parseMesh(list: unknown): MeshHeading[] {
  return arr(obj(list)["MeshHeading"]).map((h) => {
    const desc = obj(h)["DescriptorName"];
    return {
      descriptor: text(desc),
      major: attr(desc, "MajorTopicYN") === "Y",
      qualifiers: arr(obj(h)["QualifierName"]).map(text).filter(Boolean),
    };
  });
}

function parseKeywords(lists: unknown): string[] {
  return arr(lists).flatMap((l) => arr(obj(l)["Keyword"]).map(rawText)).filter(Boolean);
}

function findDoi(articleIds: unknown, elocationIds: unknown): string | null {
  const fromIds = arr(obj(articleIds)["ArticleId"]).find((n) => attr(n, "IdType") === "doi");
  if (fromIds) return text(fromIds) || null;
  const fromEloc = arr(elocationIds).find((n) => attr(n, "EIdType") === "doi");
  return fromEloc ? text(fromEloc) || null : null;
}

/** Date the record entered PubMed (History/PubMedPubDate[@PubStatus="entrez"]) as YYYY-MM-DD, or null. */
function parseEntrezDate(history: unknown): string | null {
  const node = arr(obj(history)["PubMedPubDate"]).find((n) => attr(n, "PubStatus") === "entrez");
  if (!node) return null;
  const d = obj(node);
  const [y, m, day] = [text(d["Year"]), text(d["Month"]), text(d["Day"])];
  if (!/^\d{4}$/.test(y) || !/^\d{1,2}$/.test(m) || !/^\d{1,2}$/.test(day)) return null;
  return `${y}-${m.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function finish(
  r: Omit<PubmedRecord, "abstract" | "hasAbstract" | "abstractSections" | "abstractSource">,
  parsed: { sections: AbstractSection[]; source: AbstractSource },
): PubmedRecord {
  const abstract = formatAbstract(parsed.sections);
  return {
    ...r,
    abstract,
    abstractSections: parsed.sections,
    abstractSource: abstract === null ? null : parsed.source,
    hasAbstract: abstract !== null,
  };
}

function parseArticle(node: unknown): PubmedRecord {
  const citation = obj(obj(node)["MedlineCitation"]);
  const article = obj(citation["Article"]);
  const journal = obj(article["Journal"]);
  const issue = obj(journal["JournalIssue"]);
  const pubDate = obj(issue["PubDate"]);
  const articleDate = obj(arr(article["ArticleDate"])[0]);
  const pubmedData = obj(obj(node)["PubmedData"]);

  const title = rawText(article["ArticleTitle"]) || rawText(article["VernacularTitle"]);
  return finish({
    pmid: text(citation["PMID"]),
    kind: "article",
    title,
    journal: text(journal["Title"]) || text(journal["ISOAbbreviation"]) || null,
    year: parseYear(pubDate["Year"], pubDate["MedlineDate"], articleDate["Year"]),
    publicationTypes: arr(obj(article["PublicationTypeList"])["PublicationType"]).map(text).filter(Boolean),
    languages: arr(article["Language"]).map(text).filter(Boolean),
    doi: findDoi(pubmedData["ArticleIdList"], article["ELocationID"]),
    entrezDate: parseEntrezDate(pubmedData["History"]),
    meshHeadings: parseMesh(citation["MeshHeadingList"]),
    keywords: parseKeywords(citation["KeywordList"]),
  }, parseAbstract(article["Abstract"], citation["OtherAbstract"]));
}

function parseBook(node: unknown): PubmedRecord {
  const doc = obj(obj(node)["BookDocument"]);
  const book = obj(doc["Book"]);
  const pubDate = obj(book["PubDate"]);
  return finish({
    pmid: text(doc["PMID"]),
    kind: "book",
    title: rawText(doc["ArticleTitle"]) || rawText(book["BookTitle"]),
    journal: null,
    year: parseYear(pubDate["Year"], pubDate["MedlineDate"]),
    publicationTypes: arr(doc["PublicationType"]).map(text).filter(Boolean),
    languages: arr(doc["Language"]).map(text).filter(Boolean),
    doi: findDoi(obj(obj(node)["PubmedBookData"])["ArticleIdList"], doc["ELocationID"]),
    entrezDate: parseEntrezDate(obj(obj(node)["PubmedBookData"])["History"]),
    meshHeadings: [],
    keywords: parseKeywords(doc["KeywordList"]),
  }, parseAbstract(doc["Abstract"], doc["OtherAbstract"]));
}

/** Parse an efetch response (db=pubmed, retmode=xml). Throws if it is not a PubmedArticleSet. */
export function parsePubmedXml(xml: string): PubmedRecord[] {
  const doc = parser.parse(xml) as Node;
  if (!("PubmedArticleSet" in doc)) {
    throw new Error(`efetch response is not a PubmedArticleSet: ${xml.slice(0, 200)}`);
  }
  const set = obj(doc["PubmedArticleSet"]);
  return [...arr(set["PubmedArticle"]).map(parseArticle), ...arr(set["PubmedBookArticle"]).map(parseBook)];
}
