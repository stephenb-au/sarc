// PubMed E-utilities client: esearch (POST, paged) and efetch (XML, batched).
import { PoliteHttp, RetryableHttpError, type FetchLike, type Sleep } from "./http.ts";
import { parsePubmedXml } from "./pubmed-xml.ts";
import type { PubmedRecord, SearchResult } from "./types.ts";

export const EUTILS_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

/** PubMed's esearch returns at most the first 10,000 PMIDs of any query (retstart + retmax <= 10,000). */
export const ESEARCH_MAX_RETRIEVABLE = 10_000;

export interface PubmedClientOptions {
  apiKey?: string | undefined;
  email?: string | undefined;
  tool?: string;
  /** PMIDs per esearch page. Default 9,999. */
  searchPageSize?: number;
  /** PMIDs per efetch request. Default 200. */
  fetchBatchSize?: number;
  fetchImpl?: FetchLike;
  sleep?: Sleep;
  log?: (msg: string) => void;
  baseUrl?: string;
}

/** Combine a query with a date-limit clause, e.g. ("1980/01/01"[dp] : "2019/06/30"[dp]). */
export function withDateLimit(query: string, dateLimit?: string | null): string {
  return dateLimit ? `(${query}) AND ${dateLimit}` : query;
}

interface EsearchJson {
  error?: string;
  esearchresult?: {
    ERROR?: string;
    count?: string;
    idlist?: string[];
    querytranslation?: string;
    errorlist?: Record<string, string[] | undefined>;
    warninglist?: Record<string, string[] | undefined>;
  };
}

export class PubmedClient {
  readonly requests = { esearch: 0, efetch: 0 };
  private readonly http: PoliteHttp;
  private readonly common: Record<string, string>;
  private readonly searchPageSize: number;
  private readonly fetchBatchSize: number;
  private readonly baseUrl: string;
  private readonly log: (msg: string) => void;

  constructor(opts: PubmedClientOptions = {}) {
    this.log = opts.log ?? (() => {});
    this.http = new PoliteHttp({
      maxPerSecond: opts.apiKey ? 10 : 3,
      log: this.log,
      ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
      ...(opts.sleep ? { sleep: opts.sleep } : {}),
    });
    this.common = { db: "pubmed", tool: opts.tool ?? "sarc" };
    if (opts.apiKey) this.common["api_key"] = opts.apiKey;
    if (opts.email) this.common["email"] = opts.email;
    this.searchPageSize = Math.min(opts.searchPageSize ?? 9_999, ESEARCH_MAX_RETRIEVABLE);
    this.fetchBatchSize = opts.fetchBatchSize ?? 200;
    this.baseUrl = opts.baseUrl ?? EUTILS_BASE;
  }

  private async esearchPage(term: string, retstart: number): Promise<NonNullable<EsearchJson["esearchresult"]>> {
    this.requests.esearch++;
    const body = await this.http.postForm(
      `${this.baseUrl}/esearch.fcgi`,
      { ...this.common, term, retmode: "json", retstart: String(retstart), retmax: String(this.searchPageSize) },
      (b) => {
        let j: EsearchJson;
        try {
          j = JSON.parse(b) as EsearchJson;
        } catch {
          throw new RetryableHttpError(`esearch returned non-JSON: ${b.slice(0, 200)}`);
        }
        if (j.error) throw new RetryableHttpError(`esearch error: ${j.error}`);
      },
    );
    const json = JSON.parse(body) as EsearchJson;
    const r = json.esearchresult;
    if (!r || r.ERROR || r.count === undefined) {
      throw new Error(`esearch failed: ${r?.ERROR ?? body.slice(0, 500)}`);
    }
    return r;
  }

  /** Run a search; returns every PMID (paging when needed) plus PubMed's warnings. */
  async search(query: string, dateLimit?: string | null): Promise<SearchResult> {
    const term = withDateLimit(query, dateLimit);
    const first = await this.esearchPage(term, 0);
    const count = Number(first.count);
    if (count > ESEARCH_MAX_RETRIEVABLE) {
      throw new Error(
        `Search matches ${count} records; PubMed esearch returns at most ${ESEARCH_MAX_RETRIEVABLE}. ` +
          `Split the search by date range.`,
      );
    }

    const phrasesNotFound = first.errorlist?.["phrasesnotfound"] ?? [];
    const warnings: string[] = [];
    for (const [k, v] of Object.entries(first.errorlist ?? {})) {
      if (k !== "phrasesnotfound" && v?.length) warnings.push(`${k}: ${v.join("; ")}`);
    }
    for (const [k, v] of Object.entries(first.warninglist ?? {})) {
      if (v?.length) warnings.push(`${k}: ${v.join("; ")}`);
    }
    if (phrasesNotFound.length) {
      this.log(`warning: PubMed did not find ${phrasesNotFound.length} phrase(s): ${phrasesNotFound.join("; ")}`);
    }
    for (const w of warnings) this.log(`warning: ${w}`);

    const ids = [...(first.idlist ?? [])];
    for (let start = ids.length; start < count; start += this.searchPageSize) {
      const page = await this.esearchPage(term, start);
      if (Number(page.count) !== count) {
        throw new Error(`Result count changed while paging (${count} -> ${page.count}); rerun the search.`);
      }
      const got = page.idlist ?? [];
      if (got.length === 0) break;
      ids.push(...got);
    }
    const pmids = [...new Set(ids)];
    if (pmids.length !== count) {
      throw new Error(`esearch reported ${count} records but returned ${pmids.length} distinct PMIDs.`);
    }
    return { count, pmids, phrasesNotFound, warnings, queryTranslation: first.querytranslation ?? null };
  }

  private async efetchBatch(pmids: string[]): Promise<PubmedRecord[]> {
    this.requests.efetch++;
    const xml = await this.http.postForm(
      `${this.baseUrl}/efetch.fcgi`,
      { ...this.common, id: pmids.join(","), retmode: "xml" },
      (b) => {
        if (!b.includes("<PubmedArticleSet")) {
          throw new RetryableHttpError(`efetch returned no PubmedArticleSet: ${b.slice(0, 200)}`);
        }
      },
    );
    return parsePubmedXml(xml);
  }

  /**
   * Fetch and parse records in batches. PMIDs PubMed does not return (e.g. deleted records) are
   * retried once, then listed in `missing`.
   */
  async fetchRecords(
    pmids: readonly string[],
    onBatch?: (records: PubmedRecord[]) => void,
  ): Promise<{ records: PubmedRecord[]; missing: string[] }> {
    const wanted = [...new Set(pmids)];
    const got = new Map<string, PubmedRecord>();
    const run = async (list: string[]) => {
      for (let i = 0; i < list.length; i += this.fetchBatchSize) {
        const batch = list.slice(i, i + this.fetchBatchSize);
        const recs = (await this.efetchBatch(batch)).filter((r) => batch.includes(r.pmid));
        for (const r of recs) got.set(r.pmid, r);
        onBatch?.(recs);
        this.log(`efetch: ${got.size}/${wanted.length}`);
      }
    };
    await run(wanted);
    const firstMissing = wanted.filter((p) => !got.has(p));
    if (firstMissing.length) await run(firstMissing);
    const missing = wanted.filter((p) => !got.has(p));
    return { records: wanted.flatMap((p) => got.get(p) ?? []), missing };
  }
}
