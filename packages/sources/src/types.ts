import { z } from "zod";

/** One labelled part of a structured abstract (label is null for unstructured abstracts). */
export const AbstractSection = z.object({
  label: z.string().nullable(),
  text: z.string(),
});
export type AbstractSection = z.infer<typeof AbstractSection>;

/** Where the abstract text came from: the main <Abstract>, or an English <OtherAbstract> fallback. */
export const AbstractSource = z.enum(["main", "other_english"]).nullable();
export type AbstractSource = z.infer<typeof AbstractSource>;

export const MeshHeading = z.object({
  descriptor: z.string(),
  major: z.boolean(),
  qualifiers: z.array(z.string()),
});
export type MeshHeading = z.infer<typeof MeshHeading>;

/** A PubMed record as parsed from efetch XML. Contains abstract text: never commit it. */
export const PubmedRecord = z.object({
  pmid: z.string().regex(/^\d+$/),
  kind: z.enum(["article", "book"]),
  title: z.string(),
  /** Abstract with section labels kept ("LABEL: text" paragraphs), or null if none. */
  abstract: z.string().nullable(),
  abstractSections: z.array(AbstractSection),
  abstractSource: AbstractSource,
  hasAbstract: z.boolean(),
  journal: z.string().nullable(),
  year: z.number().int().nullable(),
  publicationTypes: z.array(z.string()),
  /** ISO 639-2 codes as PubMed gives them, e.g. "eng". */
  languages: z.array(z.string()),
  doi: z.string().nullable(),
  /** Date the record entered PubMed (History, PubStatus "entrez"), YYYY-MM-DD; null if not given. */
  entrezDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  meshHeadings: z.array(MeshHeading),
  keywords: z.array(z.string()),
});
export type PubmedRecord = z.infer<typeof PubmedRecord>;

export interface SearchResult {
  count: number;
  pmids: string[];
  /** Search terms PubMed could not match (esearch errorlist.phrasesnotfound). Not an error. */
  phrasesNotFound: string[];
  /** Other non-fatal messages from esearch (errorlist fields other than phrasesnotfound, warninglist). */
  warnings: string[];
  /** PubMed's own translation of the query, from the first page. */
  queryTranslation: string | null;
}
