# 003 — Phase 4: the metrics (no API spend)
Status: done
Phase: 4
Written by: Claude chat, 2026-12-13

## Goal

Build `packages/eval` and a `sarc score` command that turn screening runs into the numbers the
write-up needs: recall, precision, work saved, cost, run-to-run consistency, agreement between the
two expert teams and between Claude and each team, plus files that make error analysis quick for the
owner. **No Claude API calls in this brief.**

## Context (read first)

- `AGENTS.md` (Evaluation section and "Evaluation set-up"), `docs/decisions.md`, briefs 001-002
  (Reports and Reviews), `gold/overlap.md`, `gold/search-coverage.md`.
- Inputs per run: `results/runs/<run-id>.json` (committed) and `results/raw/<run-id>/decisions.jsonl`
  (local). Pool: `gold/pools/<review>.pmids.txt`. Correct answers: `gold/<review>.csv`.
- Rules already decided: `unsure` and failures count as include; no-abstract records pass through as
  include; JAHA recall is over its 31 findable included studies (the 3 unfindable are reported
  separately); human agreement headline is the overlap in the shared scope (15 of 33), kappa secondary.
- Only the two pilot runs exist today. They exclude gold PMIDs, so recall is undefined for them:
  the code must say so rather than crash or print 0%.

## Scope

**In:** metric functions; `sarc score`; parser addition for PubMed entry date; the human-agreement
calculation; error-analysis exports; a generated summary table; tests with hand-checked answers.
**Out:** any API call; full runs (brief 004); writing conclusions (owner).

## Requirements

1. **Entry date** (`packages/sources`): add `entrezDate` (from `PubmedData/History`, `PubStatus="entrez"`)
   to the parsed record; bump `PARSER_VERSION`; refresh the cache with `sarc fetch --pool ...` (no search).
   Needed to apply the shared-scope rule ("in PubMed by 30 June 2019").
2. **Per-run metrics** (`sarc score --run <run-id>`), on the run's pool:
   - Confusion counts (TP, FP, FN, TN) with include = include + unsure + failure + pass-through.
   - **Recall** with a 95% confidence interval (Wilson), and the list of missed gold PMIDs.
   - **Precision** (label it a lower bound in all output) with a Wilson interval.
   - **Work saved:** (a) at the run's own decisions: share of records a person would not read;
     (b) **WSS@95** from a ranking: pass-through records are always read (put them first); the rest are
     ordered by `inclusion_score` descending; find the smallest prefix reaching >=95% recall;
     WSS@95 = (TN + FN)/N - 0.05 at that cut. **Ties:** report the worst-case ordering within the tied
     score at the cut and the best case, and how many records share that score.
   - Recall, precision and work saved also reported **excluding pass-through** records, so the effect
     of the no-abstract rule is visible.
   - **Cost:** actual US$ per 1,000 records from the manifest.
   - Which rule ids appear on exclusions, with counts (to catch, e.g., E3 being cited).
3. **Consistency** (`sarc score --runs <id,id,...>`, same review, model, prompt and pool, else refuse):
   share of records with the same decision in every run; Fleiss' kappa on include/exclude;
   records that flip (count and PMIDs); per-record score spread (median, 90th percentile);
   recall and WSS@95 across runs (mean, min, max). Also a "majority vote" decision per record and its
   metrics.
4. **Human-vs-human agreement** (`sarc score --humans`):
   - Shared scope: PubMed entry by 2019-06-30, not a TNF-alpha inhibitor study (`notes` column in the
     gold CSVs flags those). Reproduce: 33 in scope, 15 both, overlap 0.45. Fail loudly if not.
   - Approximate Cohen's kappa over the union of both pinned pools restricted to the shared scope,
     treating a record as "excluded" by a team that didn't include it. Output it with the caveat text
     from `gold/overlap.md`.
5. **Claude-vs-team agreement:** for a run (or a majority vote across runs) on one review, overlap and
   kappa with that team's included list, computed the same way as the human figures, so they compare.
6. **Hard cases and side tests:** for runs on `jaha-2021-hard-cases` and `--title-only` runs, report
   per-PMID decision and score only (no reasons) in the committed output.
7. **Error-analysis exports:**
   - Committed: `results/error-analysis/<run-or-vote-id>.csv` with PMID, year, publication types,
     decision, score, rule ids, `gold` (yes/no), `error_type` (FN or FP) and an empty `category`
     column for the owner. All FNs; FPs as a reproducible random sample of up to 40.
   - Local only (`results/raw/...`, git-ignored): the same rows plus Claude's `reason` and the title.
   - Category list to offer in the header comment: abstract lacks detail; criteria ambiguous; study
     design mislabelled; mixed population; not in English; model error; reviewer judgement; other.
8. **Outputs:** `results/metrics/<id>.json` (committed, numbers only) and a regenerated
   `results/metrics/SUMMARY.md` table (numbers and definitions only, **no conclusions or adjectives**;
   the owner writes those).
9. **Tests** (vitest, synthetic data): hand-computed examples for recall, precision, Wilson intervals,
   WSS@95 including a tie case and a pass-through case, Fleiss' and Cohen's kappa against textbook
   values, the shared-scope rule (33/15 from the real gold CSVs and entry dates fixed in a fixture).
   `pnpm typecheck` and `pnpm test` pass.

## Acceptance checks

- [ ] `sarc score --humans` reproduces 33 / 15 / 0.45 and prints kappa with its caveat.
- [ ] `sarc score --run <pilot-run>` works and states that recall is undefined (no gold in pool sample).
- [ ] Tests include the hand-checked WSS@95 tie and pass-through cases.
- [ ] Committed outputs hold no titles, abstracts or reasons (check longest string length).
- [ ] `SUMMARY.md` contains numbers and definitions only.

## Owner decisions to surface

1. **WSS@95 conventions** (pass-through read first; ties reported worst and best case): confirm, or choose
   another convention, before full runs are scored.
2. **Headline for repeated runs:** report the mean of 5 runs, the majority vote, or both.
3. **Error categories:** confirm or edit the list in requirement 7.

## Report (Claude Code fills in)

Claude Code, 2026-12-13. No Claude API calls were made.

**Built**
- **Entry date** (`packages/sources`): `entrezDate` (YYYY-MM-DD from `PubmedData/History`,
  `PubStatus="entrez"`; books from `PubmedBookData/History`; null if absent, never guessed from
  another date). `PARSER_VERSION` 2 -> 3. The new field is not sent to Claude: the frozen prompt
  and the rendered record are unchanged.
- **`packages/eval`:** `stats.ts` (Wilson interval, Cohen's and Fleiss' kappa, quantiles),
  `metrics.ts` (confusion counts, recall, precision lower bound, work saved at decisions, WSS@95
  with worst/best tie handling, rule ids on exclusions, the same without pass-through records),
  `consistency.ts` (runs as raters, flips, score spread, recall and WSS@95 across runs, majority
  vote), `agreement.ts` (shared scope, overlap, set-based kappa, human-vs-human, Claude-vs-team),
  `error-analysis.ts` (FN/FP rows, committed and local CSVs), `report.ts` (metric files,
  `SUMMARY.md`), `csv.ts` (the CSV parser moved here from the CLI).
- **`sarc score`:** `--run <id>`, `--runs <id,id,...>` (refuses unless review, model, thinking,
  effort, prompt template, system prompt, criteria and record set all match), `--humans` (throws and
  writes nothing unless it gets 33 / 15). Every call regenerates `results/metrics/SUMMARY.md`.
- **How the rules were applied:**
  - Records: a run's records in the review's pinned pool. Records outside it (two of the pilots'
    three hard cases) are not counted; hard-case decisions are listed on their own.
  - Recall denominator: gold studies among those records. For a sample, both "gold among these
    records" and "gold in the pool" are reported. With no gold, recall and WSS@95 are `null` and a
    note says "recall undefined".
  - WSS@95: records with no score (pass-through, and failed records scored as unsure) come first and
    are always read. The cut needs ceil(0.95 x gold) gold records (21 gold -> 20; 31 -> 30).
  - "Excluding pass-through": those records are removed (not treated as exclusions). The output also
    counts gold studies among them.
  - Majority vote: include if at least half the runs include (a tie counts as include). Ranking score
    is the mean of the runs' scores.
  - Human kappa set: both pinned pools plus the hard cases plus every gold PMID, restricted to the
    shared scope. That gives 1,502 records.
  - Claude-vs-team: Claude's list is its screened-in records. Overlap and kappa are given over all the
    run's records and over its shared-scope records.
  - FP sample: up to 40, seed 20261213.
- **Tests:** 97 in total (37 new). Wilson against Newcombe 1998 Table I (5 cases), Cohen 0.4 and
  Fleiss 0.210 textbook examples, hand-computed recall/precision/work saved, WSS@95 tie case (worst
  45%, best 65%), pass-through case (55%; 70% without pass-through), always-read block reaching the
  target, ceil rounding, consistency and Fleiss on a 3-run example (kappa 0.625), majority vote and
  tie, shared scope from the real gold CSVs with entry dates fixed in
  `packages/eval/test-fixtures/gold-entrez-dates.json` (33 / 15 / 0.45), error export, and an
  end-to-end `sarc score` test on a synthetic repo folder (run, vote, refusal, no text in committed
  files). `pnpm typecheck` and `pnpm test` pass.

**Commands run**
```
pnpm sarc fetch --pool erj-2022    # and jaha-2021, jaha-2021-hard-cases: cache to parser v3
                                   # (1,421 + 157 + 2 records refetched; every record has an entry date)
pnpm sarc score --humans
pnpm sarc score --run erj-2022-haiku-5-5-abs-s40-20261212-012516Z
pnpm sarc score --run erj-2022-sonnet-5-5-abs-s40-20261212-012518Z
pnpm sarc score --runs erj-2022-haiku-5-5-abs-s40-20261212-012516Z,erj-2022-sonnet-5-5-abs-s40-20261212-012518Z   # refused (different models)
```

**Outputs (committed):** `results/metrics/{humans,<pilot ids>}.json`, `results/metrics/SUMMARY.md`,
`results/error-analysis/<pilot ids>.csv`. Local only: `results/raw/error-analysis/<pilot ids>.csv`
(adds titles and reasons).

| | Haiku pilot | Sonnet pilot |
|---|---|---|
| Records in ERJ pool / outside | 41 / 2 | 41 / 2 |
| Gold among them | 0 (recall undefined) | 0 (recall undefined) |
| TP / FP / FN / TN | 0 / 12 / 0 / 29 | 0 / 7 / 0 / 34 |
| Work saved at decisions | 70.7% | 82.9% |
| US$ per 1,000 records | 0.068 | 1.242 |
| Rule ids on exclusions | I1 1, I2 12, I3 16, I4 10, E1 1, E2 17 | I1 6, I2 18, I3 17, I4 19, E1 1, E2 19 |

E3 (duplicate publication, Review 002 note 1) was not cited on any pilot exclusion.

Human vs human: 33 studies in scope, 15 included by both (JAHA only 12, ERJ only 6), overlap 0.45.
Approximate Cohen's kappa 0.619 over 1,502 records, printed and summarised with the
`gold/overlap.md` caveat.

**Acceptance checks**
- [x] `sarc score --humans` reproduces 33 / 15 / 0.45 and prints kappa with its caveat.
- [x] `sarc score --run <pilot-run>` works, reports recall as undefined (not 0%), and adds a note
  that 0 of 21 ERJ included studies are in the sample.
- [x] Tests include the hand-checked WSS@95 tie and pass-through cases.
- [x] Committed outputs hold no titles, abstracts or reasons. The longest string in the metric JSON
  files is 71 characters (a file path); the longest field in the committed error CSVs is 61
  characters (publication types).
- [x] `SUMMARY.md` contains tables, definitions and the kappa caveat from `gold/overlap.md` only. The
  caveat's own wording ("easy shared exclusions") is the only descriptive phrase.

**Worth knowing**
- One hard case (PMID 21427276) is in the ERJ pool, so in an ERJ run it counts as an ordinary
  non-gold record and is also listed under hard cases. The pilots screened the hard cases with ERJ
  criteria. `SUMMARY.md` lists those decisions as this brief requires. The JAHA-criteria test is in
  brief 004 (Review 002 note 2). The prompt stays frozen; nothing was changed.
- Every pilot record entered PubMed by 30 June 2019, so its "shared scope" rows equal its
  "all records" rows.
- The repeated-runs path (`--runs`, vote, consistency) has only synthetic tests so far; the first real
  check is brief 004.
- `sarc score` reads raw decisions from `results/raw/`, which is local. Scoring must run on the machine
  that ran the batches, or after the raw folder is copied there.

**Owner decisions needed** (agent recommendations in brackets; the decisions are yours)
1. **WSS@95 conventions.** Pass-through and failed records are read first; ties are reported worst
   and best case; the target is ceil(0.95 x gold). [Confirm; use the worst case in headline tables,
   because it does not depend on how ties fall.]
2. **Headline for repeated runs:** mean of 5 runs, majority vote, or both. [Both: the mean (with
   min-max) shows what one run gives; the vote shows what a 5-run workflow gives, at 5 times the cost.]
3. **Error categories:** abstract lacks detail; criteria ambiguous; study design mislabelled; mixed
   population; not in English; model error; reviewer judgement; other. [Confirm as listed.]
4. **Agent choices to confirm:**
   - "Excluding pass-through" removes those records rather than counting them as exclusions.
   - The human kappa set includes the hard cases and every gold PMID.
   - A tied majority vote counts as include.


**Owner answers (2026-12-13, after the report):**
1. WSS@95 conventions **confirmed**. Headline tables use the **worst case**; the best case is shown
   alongside.
2. Headline for repeated runs: the **mean of the runs** with min-max. The majority vote is still
   computed and shown, as a secondary figure. To support this, the repeated-runs output now also gives
   mean precision (lower bound) and mean work saved at decisions; before, it had only recall and WSS@95.
3. Error categories **kept as listed**.
4. The agent choices in item 4 were not raised separately and stand as implemented unless changed.

## Review (Claude chat fills in)

Claude chat, 2026-12-13. **Accepted.**

Checked: commits 4f7f064 and 1802888; `wss()` in `metrics.ts`; `inSharedScope` and `SHARED_SCOPE` in
`agreement.ts`. Tests not rerun here (relying on the Report).

- **WSS@95 is right.** Standard form, (records not read)/N - 0.05. Records with no score are read
  first; groups are taken by descending score; at the cut, best case reads only the gold needed from
  the tied group, worst case reads every non-gold record in it first. Target is ceil(0.95 x gold):
  20 of 21 (ERJ), 30 of 31 (JAHA).
- **Shared scope is right:** PubMed entry on or before 2019-06-30 and not flagged as a TNF-alpha
  inhibitor study in the gold CSV notes. Reproduces 33 / 15 / 0.45; approximate kappa 0.619 over
  1,502 records, with the caveat.
- Recall shown as undefined (not 0%) for samples without gold; good.

**Notes:**
1. **Back up `results/raw/`.** Scoring needs it and it is local only (git-ignored because reasons can
   echo abstracts). Keep a private copy (Time Machine or a private folder) once full runs exist.
2. The three "agent choices" in the Report's decision 4 stand by default; they are reasonable. Listed
   again in brief 004 so they are confirmed explicitly before the write-up.
3. Repeated-runs code has synthetic tests only; brief 004 is its first real use. Check its output
   against a hand count on one review.
