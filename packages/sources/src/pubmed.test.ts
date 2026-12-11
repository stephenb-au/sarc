import { describe, expect, it } from "vitest";
import type { FetchLike } from "./http.ts";
import { PubmedClient } from "./pubmed.ts";

const noSleep = async () => {};

interface Call {
  url: string;
  form: URLSearchParams;
}

/** A fake E-utilities server: `handler` returns [status, body] for each call. */
function fakeServer(handler: (call: Call, n: number) => [number, string]) {
  const calls: Call[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const call = { url, form: new URLSearchParams(String(init.body)) };
    calls.push(call);
    const [status, body] = handler(call, calls.length);
    return new Response(body, { status });
  };
  return { calls, fetchImpl };
}

const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i));

function esearchBody(count: number, idlist: string[], extra: object = {}) {
  return JSON.stringify({ esearchresult: { count: String(count), idlist, querytranslation: "qt", ...extra } });
}

/** Synthetic efetch XML with minimal records for the given PMIDs. */
function efetchBody(pmids: string[]) {
  const arts = pmids
    .map(
      (p) =>
        `<PubmedArticle><MedlineCitation><PMID>${p}</PMID><Article><Journal><Title>J</Title></Journal>` +
        `<ArticleTitle>Synthetic ${p}</ArticleTitle><Language>eng</Language></Article></MedlineCitation></PubmedArticle>`,
    )
    .join("");
  return `<?xml version="1.0"?><PubmedArticleSet>${arts}</PubmedArticleSet>`;
}

describe("PubmedClient.search", () => {
  it("POSTs the query with date limit, tool, email and api_key", async () => {
    const s = fakeServer(() => [200, esearchBody(2, ["2", "1"])]);
    const c = new PubmedClient({ apiKey: "k", email: "e@example.org", fetchImpl: s.fetchImpl, sleep: noSleep });
    const r = await c.search("a OR b", '("2000"[dp] : "2001"[dp])');
    expect(r).toMatchObject({ count: 2, pmids: ["2", "1"], phrasesNotFound: [], warnings: [] });
    const f = s.calls[0]!.form;
    expect(s.calls[0]!.url).toMatch(/esearch\.fcgi$/);
    expect(f.get("term")).toBe('(a OR b) AND ("2000"[dp] : "2001"[dp])');
    expect(f.get("db")).toBe("pubmed");
    expect(f.get("tool")).toBe("sarc");
    expect(f.get("email")).toBe("e@example.org");
    expect(f.get("api_key")).toBe("k");
  });

  it("pages through results with retstart", async () => {
    const all = ids(1000, 25);
    const s = fakeServer(({ form }) => {
      const start = Number(form.get("retstart"));
      const max = Number(form.get("retmax"));
      return [200, esearchBody(25, all.slice(start, start + max))];
    });
    const c = new PubmedClient({ searchPageSize: 10, fetchImpl: s.fetchImpl, sleep: noSleep });
    const r = await c.search("q");
    expect(r.pmids).toEqual(all);
    expect(s.calls.map((x) => x.form.get("retstart"))).toEqual(["0", "10", "20"]);
    expect(c.requests.esearch).toBe(3);
  });

  it("does not page when one page holds everything", async () => {
    const s = fakeServer(() => [200, esearchBody(3, ids(1, 3))]);
    const c = new PubmedClient({ fetchImpl: s.fetchImpl, sleep: noSleep });
    await c.search("q");
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]!.form.get("retmax")).toBe("9999");
  });

  it("treats phrasesnotfound as a warning, not a failure", async () => {
    const logs: string[] = [];
    const s = fakeServer(() => [
      200,
      esearchBody(1, ["5"], {
        errorlist: { phrasesnotfound: ["foo[tw]", "bar[tw]"], fieldsnotfound: [] },
        warninglist: { phrasesignored: ["and"], quotedphrasesnotfound: [], outputmessages: [] },
      }),
    ]);
    const c = new PubmedClient({ fetchImpl: s.fetchImpl, sleep: noSleep, log: (m) => logs.push(m) });
    const r = await c.search("q");
    expect(r.count).toBe(1);
    expect(r.phrasesNotFound).toEqual(["foo[tw]", "bar[tw]"]);
    expect(r.warnings).toEqual(["phrasesignored: and"]);
    expect(logs.some((l) => l.includes("did not find 2 phrase"))).toBe(true);
  });

  it("refuses searches above PubMed's 10,000-record esearch limit", async () => {
    const s = fakeServer(() => [200, esearchBody(12_000, ids(1, 10))]);
    const c = new PubmedClient({ fetchImpl: s.fetchImpl, sleep: noSleep });
    await expect(c.search("q")).rejects.toThrow(/at most 10000/);
  });

  it("retries on 429, 5xx and NCBI's rate-limit JSON, then succeeds", async () => {
    const s = fakeServer((_, n) => {
      if (n === 1) return [429, "slow down"];
      if (n === 2) return [503, "unavailable"];
      if (n === 3) return [200, JSON.stringify({ error: "API rate limit exceeded" })];
      return [200, esearchBody(1, ["7"])];
    });
    const c = new PubmedClient({ fetchImpl: s.fetchImpl, sleep: noSleep });
    expect((await c.search("q")).pmids).toEqual(["7"]);
    expect(s.calls).toHaveLength(4);
  });

  it("does not retry a 400 and reports an esearch ERROR", async () => {
    const bad = fakeServer(() => [400, "bad request"]);
    await expect(new PubmedClient({ fetchImpl: bad.fetchImpl, sleep: noSleep }).search("q")).rejects.toThrow(/HTTP 400/);
    expect(bad.calls).toHaveLength(1);
    const err = fakeServer(() => [200, JSON.stringify({ esearchresult: { ERROR: "Empty term" } })]);
    await expect(new PubmedClient({ fetchImpl: err.fetchImpl, sleep: noSleep }).search("")).rejects.toThrow(/Empty term/);
  });

  it("gives up after the maximum attempts", async () => {
    const s = fakeServer(() => [500, "boom"]);
    await expect(new PubmedClient({ fetchImpl: s.fetchImpl, sleep: noSleep }).search("q")).rejects.toThrow(/HTTP 500/);
    expect(s.calls).toHaveLength(6);
  });
});

describe("PubmedClient.fetchRecords", () => {
  it("fetches in batches of the configured size", async () => {
    const s = fakeServer(({ form }) => [200, efetchBody(form.get("id")!.split(","))]);
    const c = new PubmedClient({ fetchBatchSize: 200, fetchImpl: s.fetchImpl, sleep: noSleep });
    const wanted = ids(1, 450);
    const r = await c.fetchRecords(wanted);
    expect(r.records.map((x) => x.pmid)).toEqual(wanted);
    expect(r.missing).toEqual([]);
    expect(s.calls.map((x) => x.form.get("id")!.split(",").length)).toEqual([200, 200, 50]);
    expect(s.calls[0]!.form.get("retmode")).toBe("xml");
    expect(c.requests.efetch).toBe(3);
  });

  it("retries PMIDs PubMed leaves out once, then reports them as missing", async () => {
    const s = fakeServer(({ form }) => [200, efetchBody(form.get("id")!.split(",").filter((p) => p !== "2"))]);
    const c = new PubmedClient({ fetchImpl: s.fetchImpl, sleep: noSleep });
    const r = await c.fetchRecords(["1", "2", "3"]);
    expect(r.records.map((x) => x.pmid)).toEqual(["1", "3"]);
    expect(r.missing).toEqual(["2"]);
    expect(s.calls.map((x) => x.form.get("id"))).toEqual(["1,2,3", "2"]);
  });
});
