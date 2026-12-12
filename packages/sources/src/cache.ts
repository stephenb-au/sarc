// Local cache of parsed PubMed records (SQLite via node:sqlite). Lives in data/cache/, which is git-ignored.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PARSER_VERSION } from "./pubmed-xml.ts";
import { PubmedRecord } from "./types.ts";

export interface CachedRecord {
  record: PubmedRecord;
  fetchedAt: string;
  parserVersion: number;
}

export class RecordCache {
  private readonly db: DatabaseSync;

  /** `path` is a file path, or ":memory:" for tests. */
  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pubmed_records (
        pmid TEXT PRIMARY KEY,
        fetched_at TEXT NOT NULL,
        parser_version INTEGER NOT NULL,
        record_json TEXT NOT NULL
      )`);
  }

  /** The cached record, or undefined if absent or written by a different parser version (a miss). */
  get(pmid: string): CachedRecord | undefined {
    const row = this.db
      .prepare("SELECT record_json, fetched_at, parser_version FROM pubmed_records WHERE pmid = ?")
      .get(pmid) as { record_json: string; fetched_at: string; parser_version: number } | undefined;
    if (!row || row.parser_version !== PARSER_VERSION) return undefined;
    return {
      record: PubmedRecord.parse(JSON.parse(row.record_json)),
      fetchedAt: row.fetched_at,
      parserVersion: row.parser_version,
    };
  }

  putMany(records: readonly PubmedRecord[], fetchedAt = new Date().toISOString()): void {
    const stmt = this.db.prepare(
      `INSERT INTO pubmed_records (pmid, fetched_at, parser_version, record_json) VALUES (?, ?, ?, ?)
       ON CONFLICT(pmid) DO UPDATE SET fetched_at = excluded.fetched_at,
         parser_version = excluded.parser_version, record_json = excluded.record_json`,
    );
    this.db.exec("BEGIN");
    try {
      for (const r of records) stmt.run(r.pmid, fetchedAt, PARSER_VERSION, JSON.stringify(r));
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }
}

export interface RecordFetcher {
  fetchRecords(
    pmids: readonly string[],
    onBatch?: (records: PubmedRecord[]) => void,
  ): Promise<{ records: PubmedRecord[]; missing: string[] }>;
}

export interface CachedFetchResult {
  /** Records in the order of the requested PMIDs (missing ones skipped). */
  records: PubmedRecord[];
  fromCache: number;
  fromNetwork: number;
  /** PMIDs PubMed did not return. */
  missing: string[];
}

/**
 * Get records from the cache, fetching only those not cached (or all of them with `refresh`).
 * Records cached by another parser version count as misses and are refetched.
 */
export async function fetchWithCache(
  client: RecordFetcher,
  cache: RecordCache,
  pmids: readonly string[],
  opts: { refresh?: boolean } = {},
): Promise<CachedFetchResult> {
  const wanted = [...new Set(pmids)];
  const have = new Map<string, PubmedRecord>();
  if (!opts.refresh) {
    for (const p of wanted) {
      const c = cache.get(p);
      if (c) have.set(p, c.record);
    }
  }
  const fromCache = have.size;
  const toFetch = wanted.filter((p) => !have.has(p));
  let missing: string[] = [];
  let fromNetwork = 0;
  if (toFetch.length) {
    // Save each batch as it arrives so an interrupted run keeps what it got.
    const res = await client.fetchRecords(toFetch, (batch) => cache.putMany(batch));
    for (const r of res.records) have.set(r.pmid, r);
    fromNetwork = res.records.length;
    missing = res.missing;
  }
  return { records: wanted.flatMap((p) => have.get(p) ?? []), fromCache, fromNetwork, missing };
}
