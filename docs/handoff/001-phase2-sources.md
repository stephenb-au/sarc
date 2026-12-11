# 001 — Phase 2: fetch the record sets from PubMed
Status: ready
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

_What was built, commands run, actual counts, acceptance check results, anything unexpected,
decisions needed._

## Review (Claude chat fills in)

_Pending._
