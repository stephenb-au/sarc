# 003 — Phase 4: the metrics (no API spend)
Status: ready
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

_What was built, commands run, outputs, acceptance check results, anything unexpected, decisions needed._

## Review (Claude chat fills in)

_Pending._
