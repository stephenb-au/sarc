# 006 — Contamination check: fetch and screen the two post-cutoff reviews
Status: ready after the owner checks the two criteria files (run in January 2027)
Phase: 5
Written by: Claude chat, 2026-12-14

## Goal

Test the frozen screener (`screen-v1`, unchanged) on two reviews published after the models' June 2026
knowledge cutoff: cutaneous sarcoidosis treatment (`cutaneous-2026`) and sarcoid hypophysitis
(`hypophysitis-2026`). Same method as ERJ/JAHA, so the results can be compared.

## Context (read first)

- `AGENTS.md`, `docs/decisions.md` (entries of 2026-12-14), `gold/search-coverage-2026.md`.
- New files: `criteria/{cutaneous,hypophysitis}-2026.yaml`, `criteria/search/*-2026.pubmed.txt`,
  `gold/{cutaneous,hypophysitis}-2026.csv`. The gold CSVs have more columns than ERJ/JAHA's;
  `pmid` empty means not in PubMed. Use `in_pubmed`/`in_rebuilt_pool` columns as documented.
- These files are **new, not changes** to the frozen ERJ/JAHA inputs.
- The cutaneous I4 (language) rule has a spelled-out `detail` like ERJ/JAHA version 2, added before
  any run (owner decision 2026-12-21), so this review tests that wording independently.
- Since 2026-12-19, ERJ and JAHA are at **criteria version 2** (`criteria/versions.json`). The two
  new reviews start at version 1.

## Steps

0. Add `cutaneous-2026` and `hypophysitis-2026` (version 1, current sha256) to
   `criteria/versions.json` before any run, so `SUMMARY.md` labels them.
1. Pinned pools: `sarc fetch --review cutaneous-2026` and `--review hypophysitis-2026`.
   Cutaneous: **do not apply** `pubmed_filters` (`pubmed_filters_applied: false`; owner decision
   2026-12-15). Expected counts on 2026-12-14: hypophysitis 399 (102 gold found); cutaneous 68 (6 found).
   Hypophysitis recall denominator: the 102 gold PMIDs in the pool (owner decision 2026-12-15).
   Record any differences; don't "fix" them.
2. Hard-case sets: hypophysitis out-of-pool gold (PMIDs 28032842, 20943117, 21825853, 10080848,
   4608759, 4879970), screened with hypophysitis rules.
3. Estimates first (commit them), then runs: Haiku x5 and Sonnet x5 on each review's pool and the
   hard cases, thinking off, `screen-v1`. Opus once per review if the owner approves after brief 005.
4. Score with `sarc score` (runs and repeats); add a "Contamination check" section to `SUMMARY.md`
   placing these results beside ERJ/JAHA, numbers and definitions only.
5. Error-analysis exports for each review x model vote; `category` column empty for the owner.

## Acceptance checks

- [ ] Pools pinned and committed; counts and gold coverage recorded.
- [ ] Estimates committed before spending; spend within the January budget.
- [ ] `screen-v1` unchanged; ERJ/JAHA criteria still at version 2 (sha256 as in `criteria/versions.json`).
- [ ] Hypophysitis has no language restriction: report recall on its non-English included studies
      (for example Danish and Dutch papers in the gold list) separately.
- [ ] `SUMMARY.md` has the contamination-check section.

## Owner decisions to surface

1. Anything in the results that changes the plan or the write-up.

## Report (Claude Code fills in)

## Review (Claude chat fills in)

_Pending._
