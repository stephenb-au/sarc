// `sarc fetch`: run a review's PubMed search (or take a PMID list), cache the records, and write
// committed facts only: the pool's PMIDs and a summary with counts. No abstract text leaves the cache.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  fetchWithCache,
  parseQueryFile,
  PubmedClient,
  RecordCache,
  type PubmedRecord,
  type SearchResult,
} from "@sarc/sources";
import { byNumber, goldCoverage, loadGoldPmids, loadReviewSearch, type ReviewSearch } from "./review.ts";

export interface FetchOptions {
  root: string;
  refresh: boolean;
  log: (msg: string) => void;
}

function makeClient(log: (m: string) => void): PubmedClient {
  const apiKey = process.env["NCBI_API_KEY"] || undefined;
  if (!apiKey) log("NCBI_API_KEY not set: limited to 3 requests/second.");
  return new PubmedClient({ apiKey, email: process.env["NCBI_EMAIL"] || undefined, tool: "sarc", log });
}

function recordStats(records: PubmedRecord[]) {
  const languages: Record<string, number> = {};
  for (const r of records) {
    const key = r.languages.length ? r.languages.join("+") : "unknown";
    languages[key] = (languages[key] ?? 0) + 1;
  }
  const without = records.filter((r) => !r.hasAbstract).map((r) => r.pmid).sort(byNumber);
  return {
    withAbstract: records.length - without.length,
    withoutAbstract: without.length,
    withoutAbstractPmids: without,
    languages: Object.fromEntries(Object.entries(languages).sort((a, b) => b[1] - a[1])),
    bookRecords: records.filter((r) => r.kind === "book").length,
  };
}

function writeOutputs(root: string, name: string, pmids: string[], summary: object): void {
  const poolDir = join(root, "gold", "pools");
  const resultDir = join(root, "results", "fetch");
  mkdirSync(poolDir, { recursive: true });
  mkdirSync(resultDir, { recursive: true });
  writeFileSync(join(poolDir, `${name}.pmids.txt`), [...pmids].sort(byNumber).join("\n") + "\n");
  writeFileSync(join(resultDir, `${name}.json`), JSON.stringify(summary, null, 2) + "\n");
}

export async function fetchReview(reviewId: string, opts: FetchOptions) {
  const { root, log } = opts;
  const review: ReviewSearch = loadReviewSearch(root, reviewId);
  const queryText = readFileSync(join(root, review.queryFile), "utf8");
  const query = parseQueryFile(queryText);
  const client = makeClient(log);
  const cache = new RecordCache(join(root, "data", "cache", "pubmed.sqlite"));
  try {
    log(`${reviewId}: searching PubMed (${query.length} characters + date limit)`);
    const search: SearchResult = await client.search(query, review.dateLimit);
    log(`${reviewId}: ${search.count} records`);
    const fetched = await fetchWithCache(client, cache, search.pmids, { refresh: opts.refresh });
    const goldPmids = loadGoldPmids(root, reviewId);
    const gold = goldCoverage(goldPmids, search.pmids);
    const stats = recordStats(fetched.records);
    const goldWithoutAbstract = stats.withoutAbstractPmids.filter((p) => goldPmids.includes(p));

    const summary = {
      name: reviewId,
      review: reviewId,
      runAt: new Date().toISOString(),
      source: "PubMed E-utilities (esearch + efetch)",
      search: {
        queryFile: review.queryFile,
        queryFileSha256: createHash("sha256").update(queryText).digest("hex"),
        queryCharacters: query.length,
        dateLimit: review.dateLimit,
        count: search.count,
        previousCount: review.previous,
        countChanged: review.previous ? review.previous.records !== search.count : null,
        phrasesNotFound: search.phrasesNotFound,
        otherWarnings: search.warnings,
      },
      records: {
        requested: search.pmids.length,
        fetched: fetched.records.length,
        fromCache: fetched.fromCache,
        fromNetwork: fetched.fromNetwork,
        notReturnedByPubmed: fetched.missing,
        ...stats,
      },
      gold: {
        file: `gold/${reviewId}.csv`,
        includedTotal: gold.total,
        found: gold.found,
        missing: gold.missing,
        foundWithoutAbstract: goldWithoutAbstract,
      },
      requests: { ...client.requests },
    };
    writeOutputs(root, reviewId, search.pmids, summary);
    return summary;
  } finally {
    cache.close();
  }
}

export async function fetchPmidSet(name: string, pmids: string[], opts: FetchOptions) {
  const { root, log } = opts;
  const client = makeClient(log);
  const cache = new RecordCache(join(root, "data", "cache", "pubmed.sqlite"));
  try {
    const fetched = await fetchWithCache(client, cache, pmids, { refresh: opts.refresh });
    const summary = {
      name,
      review: null,
      runAt: new Date().toISOString(),
      source: "PubMed E-utilities (efetch)",
      search: null,
      records: {
        requested: [...new Set(pmids)].length,
        fetched: fetched.records.length,
        fromCache: fetched.fromCache,
        fromNetwork: fetched.fromNetwork,
        notReturnedByPubmed: fetched.missing,
        ...recordStats(fetched.records),
        perRecord: [...fetched.records]
          .sort((a, b) => byNumber(a.pmid, b.pmid))
          .map((r) => ({
            pmid: r.pmid,
            hasAbstract: r.hasAbstract,
            year: r.year,
            publicationTypes: r.publicationTypes,
            meshHeadingCount: r.meshHeadings.length,
          })),
      },
      gold: null,
      requests: { ...client.requests },
    };
    writeOutputs(root, name, fetched.records.map((r) => r.pmid), summary);
    return summary;
  } finally {
    cache.close();
  }
}
