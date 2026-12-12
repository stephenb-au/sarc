# 001 — Phase 2: fetch the record sets from PubMed
Status: done
Phase: 2
Written by: Claude chat, 2026-12-12

## Goal

Build `packages/sources` (a PubMed client with a local cache) and a `sarc fetch` command that
downloads each review's record set (titles, abstracts, metadata) using the searches in
`criteria/search/`, so Phase 3 can screen them.

## Context (read first)

- `AGENTS.md` (hard rules: no abstracts in git; secrets in env vars), `docs/decisions.md`.
- `criteria/jaha-2021.yaml`, `criteria/erj-2022.yaml`: each has `search.pubmed_date_limit` and points
  to its query file (`pubmed_query` for ERJ, `pubmed_translation` for JAHA).
- `criteria/search/*.pubmed.txt`: lines starting with `#` are comments; the query is the rest.
- `gold/*.csv`, `gold/search-coverage.md`: expected results.
- Known on 2026-12-07: ERJ query + date limit = **1,421** records, contains all 21 ERJ included PMIDs.
  JAHA query + date limit = **787** records, contains 31 of 34 JAHA included PMIDs; the missing three
  are 21427276, 29610956, 32184028. PubMed returns "phrases not found" for 13 terms in the JAHA query;
  that is expected and must not be treated as an error.
- Queries are long (5-7.5k characters): use HTTP POST for `esearch`.

## Scope

**In:** PubMed E-utilities client (`esearch`, `efetch`); SQLite cache via built-in `node:sqlite` in
`data/cache/` (git-ignored); `sarc fetch --review <id>|all`; fetching the 3 hard-case PMIDs as their
own small set; unit tests; committed PMID lists and fetch summaries.

**Out:** Europe PMC, ClinicalTrials.gov, medRxiv (later); any Claude API calls; screening.

## Requirements

1. **Client** (`packages/sources/src/pubmed.ts`):
   - `search(query, dateLimit)` → `{ count, pmids }`; POST to esearch; page if count > 9,999.
   - `fetchRecords(pmids)` → records; efetch XML in batches of 200.
   - Parsed record: pmid, title, abstract (keep structured section labels), journal, year,
     publication types, language, DOI, MeSH headings, keywords, `hasAbstract`.
   - Send `api_key` (NCBI_API_KEY), `tool=sarc`, `email` (NCBI_EMAIL). Stay under 10 requests/second
     with a key (3 without). Retry with backoff on 429/5xx.
   - Treat esearch `errorlist.phrasesnotfound` as a warning (log it), not a failure.
2. **Cache**: `data/cache/pubmed.sqlite`. Records keyed by PMID with fetch date. A repeat fetch
   reads from cache unless `--refresh`.
3. **CLI** (`packages/cli`): `pnpm sarc fetch --review erj-2022`, `--review jaha-2021`, `--review all`,
   and `--pmids 21427276,29610956,32184028 --name jaha-2021-hard-cases`.
   Reads the query and date limit from the criteria YAML (add the `yaml` package).
4. **Committed outputs** (facts only, no abstract text):
   - `gold/pools/<review>.pmids.txt`: the PMIDs in the record set, one per line, sorted.
   - `results/fetch/<review>.json`: run date, query file hash, date limit, count, number with and
     without abstracts, gold PMIDs found / missing, phrases-not-found warnings.
5. **Tests** (vitest): XML parsing and paging logic using small **synthetic** fixture XML written for
   the tests (never real abstracts); query-file comment stripping; gold coverage calculation.
6. `pnpm typecheck` and `pnpm test` pass.

## Acceptance checks

- [ ] ERJ: count reported; 21/21 ERJ included PMIDs present.
- [ ] JAHA: count reported; 31/34 present; missing exactly 21427276, 29610956, 32184028.
- [ ] Hard-case set: 3 records fetched, with `hasAbstract` reported.
- [ ] Re-running `fetch` uses the cache (no new efetch calls); `--refresh` refetches.
- [ ] `git ls-files` shows no abstract text, cache files or `.env`.
- [ ] If counts differ from 1,421 / 787, the new counts are recorded (not "fixed").

## Owner decisions to surface

- If PubMed counts have changed since 2026-12-07: use the new pools as the official test sets?
- Records with no abstract: how many, and confirm the plan to pass them through as "include".

## Report (Claude Code fills in)

Claude Code, 2026-12-12.

**Built**
- `packages/sources`: `PubmedClient` (`pubmed.ts`) with `search(query, dateLimit)` (esearch by POST,
  JSON, paged with `retstart`) and `fetchRecords(pmids)` (efetch XML, batches of 200; PMIDs PubMed
  leaves out are retried once, then reported). `http.ts` spaces requests (10/s with `NCBI_API_KEY`,
  3/s without, with 10% headroom) and retries 429, 5xx, network errors and NCBI's "rate limit" JSON
  with exponential backoff (honours `Retry-After`). `pubmed-xml.ts` parses `PubmedArticle` and
  `PubmedBookArticle` with fast-xml-parser; titles and abstract sections are read raw so inline markup
  (`<i>`, `<sup>`) doesn't scramble word order. Record fields: pmid, kind, title, abstract (as
  `LABEL: text` paragraphs) plus `abstractSections`, hasAbstract, journal, year, publicationTypes,
  languages, doi, meshHeadings (descriptor, major, qualifiers), keywords. `cache.ts`: SQLite
  (`node:sqlite`) at `data/cache/pubmed.sqlite`, keyed by PMID with fetch date and parser version;
  `fetchWithCache` fetches only uncached records and saves each batch as it arrives.
- `packages/cli`: `pnpm sarc fetch --review <id>|all [--refresh]` and
  `pnpm sarc fetch --pmids ... --name <set> [--refresh]`. Reads query file and date limit from
  `criteria/<id>.yaml` (`yaml` package), loads `.env` itself, writes `gold/pools/<name>.pmids.txt`
  (numeric order) and `results/fetch/<name>.json`.
- Summary JSON: run time, query file + SHA-256, date limit, count, previous count from the criteria
  file and whether it changed, phrases not found, other esearch warnings, records with/without
  abstract (and the PMIDs without), language counts, gold found/missing, gold studies without an
  abstract, number of esearch/efetch requests.
- Tests (vitest, 29): XML parsing against a synthetic fixture
  (`packages/sources/test-fixtures/efetch-synthetic.xml`, made-up PMIDs 90000001-4), paging,
  warnings, retries, the 10,000 limit, efetch batching and missing-PMID retry, cache reuse and
  `--refresh`, query-file comment stripping, CSV parsing, gold coverage.
- `pnpm typecheck` and `pnpm test` pass.

**Commands run (2026-12-12)**
```
pnpm sarc fetch --review erj-2022
pnpm sarc fetch --review jaha-2021
pnpm sarc fetch --pmids 21427276,29610956,32184028 --name jaha-2021-hard-cases
pnpm sarc fetch --review all                       # cache check
pnpm sarc fetch --pmids 21427276,29610956,32184028 --name jaha-2021-hard-cases --refresh
```

**Results**

| | ERJ 2022 | JAHA 2021 | Hard cases |
|---|---|---|---|
| Records | 1,421 (same as 2026-12-07) | 787 (same as 2026-12-07) | 3 |
| Included studies in pool | 21 of 21 | 31 of 34; missing 21427276, 29610956, 32184028 | n/a |
| With abstract | 1,179 | 666 | 3 of 3 |
| Without abstract | 242 (17%) | 121 (15%) | 0 |
| Not returned by efetch | 0 | 0 | 0 |

Both pools together: 1,578 distinct records (630 shared), matching Phase 1.

**Acceptance checks**
- [x] ERJ: 1,421 records; 21/21 included PMIDs present.
- [x] JAHA: 787 records; 31/34 present; missing exactly 21427276, 29610956, 32184028.
- [x] Hard-case set: 3 records fetched; all three have an abstract (`hasAbstract: true`).
- [x] Re-running uses the cache: `--review all` made 0 efetch calls (1 esearch each, which always
  runs so the count is current); `--refresh` refetched all 3 hard cases (1 efetch call).
- [x] `git ls-files` / staged files: no abstract text, no cache files, no `.env`. Outputs contain
  PMIDs, counts and publication types only.
- [x] Counts unchanged from 2026-12-07, so nothing to record.

**Unexpected / worth knowing**
- **One included study has no abstract in PubMed:** Takaya 2014 (PMID 25062558), in both reviews'
  gold lists. Under the planned rule (no abstract → include) it is caught automatically; with any
  other rule it would be a guaranteed miss in both reviews. Recorded as `gold.foundWithoutAbstract`.
- **What the no-abstract records are:** mostly case reports (ERJ 141 of 242; JAHA 78 of 121),
  letters/comments/editorials (56; 16), and non-English papers (50; 24). Half (140 of 280) date from the 2010s.
  A check against raw PubMed XML found none of the 280 distinct no-abstract records has an
  `<Abstract>` element, so these are true gaps, not parser misses. One has an English
  `<OtherAbstract>`, which the parser does not read (only the main `<Abstract>`).
- **Second kind of PubMed warning:** besides the 13 "phrases not found" in JAHA, esearch also reports
  `quotedphrasesnotfound` (JAHA 8 terms, ERJ 2 long chemical names). Both are logged and recorded as
  warnings, not errors.
- **Paging limit:** PubMed's esearch only returns the first 10,000 PMIDs of any search, so paging
  with `retstart` cannot go past that. The client pages up to 10,000 and fails with a clear message
  above it (split by date range). Not needed for these searches; later mimic searches could hit it.

**Owner decisions needed**
1. **Counts unchanged** (1,421 / 787), so the 2026-12-12 decision on test pools stands as is. No
   decision needed unless you want to re-pin a date.
2. **Records with no abstract:** ERJ 242, JAHA 121 (280 distinct). Confirm they pass through as
   "include" without a Claude call. Trade-off: this guarantees Takaya 2014 is caught, but caps the
   best possible precision and work saved (roughly 17% of each pool is passed to humans
   unscreened). Alternative: screen them on title and metadata (publication type, MeSH, language)
   and still count "unsure" as include. A middle option: pass through, but also run them through
   Claude as a side analysis to show what a title-only screen would have done.
3. **English `<OtherAbstract>`:** read it when there is no main abstract (affects 1 record)? Agent's
   suggestion: yes, as a small parser change in Phase 3.

**Owner answers (2026-12-12, after the report):**
- Decision 2: pass no-abstract records through as "include" with no Claude call, **and** screen
  them on title and metadata as a separate side analysis.
- Decision 3: yes, fall back to an English `<OtherAbstract>` when there is no main abstract
  (parser change in Phase 3).


## Review (Claude chat fills in)

Claude chat, 2026-12-12. **Accepted.**

Checked: git history (commits 39c880c, ee8d1ce); `pubmed.ts`, `http.ts`, `pubmed-xml.ts`, `cache.ts`,
`cli/src/fetch.ts`; committed outputs; `git ls-files`. Tests were not rerun here (the chat's shell
can't run the Mac's toolchain); relying on the Report for `pnpm test` / `typecheck`.

- Acceptance checks hold: counts 1,421 / 787 match Phase 1; gold coverage matches
  `gold/search-coverage.md`; committed JSON holds only counts, PMIDs and publication types (no string
  over 120 characters); no cache, `.env` or abstract text tracked; the test fixture is synthetic.
- Good choices: API key sent in the POST body (never in URLs or error messages); count-change and
  10,000-record guards fail loudly; cache stamped with a parser version; batches saved as they arrive.

**Follow-ups (carried into brief 002):**
1. **Screen from the pinned pool, not a fresh search.** `fetch` always reruns esearch, so if PubMed
   changes, the pool files change. Screening runs must read `gold/pools/<review>.pmids.txt` so every
   run uses the same records; a changed count becomes an owner decision, not a silent drift.
2. **Parser:** non-raw fields (journal, MeSH, publication types) pass through `cleanMarkup` after the
   XML parser has already decoded entities, so a literal `<...>` in those fields would be stripped and
   `&amp;lt;` double-decoded. Low impact; fix alongside the `<OtherAbstract>` change and bump
   `PARSER_VERSION` so cached records refresh.
3. Minor: `results/fetch/*.json` include `runAt`, so a rerun with identical results still changes git.
   Acceptable; no action needed.
