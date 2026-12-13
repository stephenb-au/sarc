import { describe, expect, it } from "vitest";
import { fetchWithCache, RecordCache, type RecordFetcher } from "./cache.ts";
import type { PubmedRecord } from "./types.ts";

function rec(pmid: string): PubmedRecord {
  return {
    pmid,
    kind: "article",
    title: `Synthetic ${pmid}`,
    abstract: null,
    abstractSections: [],
    abstractSource: null,
    hasAbstract: false,
    journal: null,
    year: 2000,
    publicationTypes: [],
    languages: ["eng"],
    doi: null,
    entrezDate: null,
    meshHeadings: [],
    keywords: [],
  };
}

function fakeFetcher(unavailable: string[] = []) {
  const requested: string[][] = [];
  const fetcher: RecordFetcher = {
    async fetchRecords(pmids, onBatch) {
      requested.push([...pmids]);
      const records = pmids.filter((p) => !unavailable.includes(p)).map(rec);
      onBatch?.(records);
      return { records, missing: pmids.filter((p) => unavailable.includes(p)) };
    },
  };
  return { fetcher, requested };
}

describe("fetchWithCache", () => {
  it("fetches only what is not cached, and nothing on a repeat run", async () => {
    const cache = new RecordCache(":memory:");
    const { fetcher, requested } = fakeFetcher();
    const first = await fetchWithCache(fetcher, cache, ["1", "2"]);
    expect(first).toMatchObject({ fromCache: 0, fromNetwork: 2, missing: [] });

    const second = await fetchWithCache(fetcher, cache, ["2", "1", "3"]);
    expect(second).toMatchObject({ fromCache: 2, fromNetwork: 1 });
    expect(second.records.map((r) => r.pmid)).toEqual(["2", "1", "3"]);

    const third = await fetchWithCache(fetcher, cache, ["1", "2", "3"]);
    expect(third).toMatchObject({ fromCache: 3, fromNetwork: 0 });
    expect(requested).toEqual([["1", "2"], ["3"]]);
  });

  it("refetches everything with refresh", async () => {
    const cache = new RecordCache(":memory:");
    const { fetcher, requested } = fakeFetcher();
    await fetchWithCache(fetcher, cache, ["1", "2"]);
    const r = await fetchWithCache(fetcher, cache, ["1", "2"], { refresh: true });
    expect(r).toMatchObject({ fromCache: 0, fromNetwork: 2 });
    expect(requested).toEqual([["1", "2"], ["1", "2"]]);
    expect(cache.get("1")?.record).toEqual(rec("1"));
  });

  it("reports PMIDs PubMed does not return", async () => {
    const cache = new RecordCache(":memory:");
    const { fetcher } = fakeFetcher(["2"]);
    const r = await fetchWithCache(fetcher, cache, ["1", "2"]);
    expect(r.missing).toEqual(["2"]);
    expect(r.records.map((x) => x.pmid)).toEqual(["1"]);
    expect(cache.get("2")).toBeUndefined();
  });
});
