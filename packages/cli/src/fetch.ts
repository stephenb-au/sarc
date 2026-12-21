// `sarc fetch`: run a review's PubMed search (or take a PMID list), cache the records, and write
// committed facts only: the pool's PMIDs and a summary with counts. No abstract text leaves the cache.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  /** Allow `fetch --review` to overwrite a pinned pool file whose PMIDs have changed. */
  updatePool?: boolean;
  log: (msg: string) => void;
}

export function poolPath(root: string, name: string): string {
  return join(root, "gold", "pools", `${name}.pmids.txt`);
}

/** PMIDs in a pinned pool file (gold/pools/<name>.pmids.txt). */
export function readPool(root: string, name: string): string[] {
  const file = poolPath(root, name);
  if (!existsSync(file)) throw new Error(`No pinned pool ${file}`);
  return readPmidList(readFileSync(file, "utf8"));
}

export function readPmidList(text: string): string[] {
  const pmids = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const bad = pmids.filter((p) => !/^\d+$/.test(p));
  if (bad.length) throw new Error(`Not PMIDs: ${bad.slice(0, 5).join(", ")}`);
  return pmids;
}

const formatPool = (pmids: string[]) => [...pmids].sort(byNumber).join("\n") + "\n";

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

/**
 * Write the pool file and the fetch summary. A pinned pool whose PMIDs changed is only overwritten
 * with `updatePool`; otherwise it is left alone and the change is reported (an owner decision).
 * Returns whether the pool file was left unchanged because of a difference.
 */
function writeOutputs(
  root: string,
  name: string,
  pmids: string[],
  summary: Record<string, unknown>,
  updatePool = false,
): boolean {
  const resultDir = join(root, "results", "fetch");
  mkdirSync(join(root, "gold", "pools"), { recursive: true });
  mkdirSync(resultDir, { recursive: true });
  const file = poolPath(root, name);
  const next = formatPool(pmids);
  const pinned = existsSync(file) ? readFileSync(file, "utf8") : null;
  const blocked = pinned !== null && pinned !== next && !updatePool;
  if (!blocked) writeFileSync(file, next);
  const out = { ...summary, poolFile: `gold/pools/${name}.pmids.txt`, poolDiffersFromPinned: pinned !== null && pinned !== next, poolUpdated: !blocked };
  writeFileSync(join(resultDir, `${name}.json`), JSON.stringify(out, null, 2) + "\n");
  return blocked;
}

export async function fetchReview(reviewId: string, opts: FetchOptions) {
  const { root, log } = opts;
  const review: ReviewSearch = loadReviewSearch(root, reviewId);
  if (!existsSync(join(root, review.queryFile))) {
    throw new Error(`${review.queryFile} is not in this repository (see criteria/search/README.md). To fetch the pinned records instead: pnpm sarc fetch --pool ${reviewId}`);
  }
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
    if (writeOutputs(root, reviewId, search.pmids, summary, opts.updatePool)) {
      log(
        `WARNING: ${reviewId}: PubMed now returns a different set than the pinned pool ` +
          `gold/pools/${reviewId}.pmids.txt. The pool was NOT changed (owner decision; rerun with --update-pool to replace it).`,
      );
    }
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
    if (writeOutputs(root, name, fetched.records.map((r) => r.pmid), summary, opts.updatePool)) {
      log(`WARNING: ${name}: fetched set differs from the pinned pool; pool NOT changed (use --update-pool).`);
    }
    return summary;
  } finally {
    cache.close();
  }
}

/**
 * Make sure every record of a pinned pool is in the cache (current parser version), fetching
 * misses by PMID. Never searches and never changes the pool file.
 */
export async function refreshPool(name: string, opts: FetchOptions) {
  const { root, log } = opts;
  const pmids = readPool(root, name);
  const client = makeClient(log);
  const cache = new RecordCache(join(root, "data", "cache", "pubmed.sqlite"));
  try {
    const fetched = await fetchWithCache(client, cache, pmids, { refresh: opts.refresh });
    const stats = recordStats(fetched.records);
    return {
      name,
      pmids: pmids.length,
      fromCache: fetched.fromCache,
      fromNetwork: fetched.fromNetwork,
      notReturnedByPubmed: fetched.missing,
      withAbstract: stats.withAbstract,
      withoutAbstract: stats.withoutAbstract,
      fromOtherAbstract: fetched.records.filter((r) => r.abstractSource === "other_english").map((r) => r.pmid),
      withoutEntrezDate: fetched.records.filter((r) => r.entrezDate === null).map((r) => r.pmid),
      efetchCalls: client.requests.efetch,
    };
  } finally {
    cache.close();
  }
}
