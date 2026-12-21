# 004 — Phase 5: the full runs and their scores
Status: done
Phase: 5
Written by: Claude chat, 2026-12-13

## Goal

Run the approved evaluation (owner decisions 2026-12-13, brief 002): Haiku x5 and Sonnet x5 on both
reviews with the frozen `screen-v1` prompt, the hard-case test with JAHA's rules, the title-only side
test, and a 40-record Opus pilot. Then score everything with `sarc score`. **Spend expected about
US$14, ceiling about US$29**, inside the US$50/month cap.

## Context (read first)

- `AGENTS.md`, `docs/decisions.md`, briefs 001-003 (Reports and Reviews).
- Frozen: prompt `screen-v1`, criteria files, pinned pools. **Do not change any of them**, and do not
  adjust anything after looking at which studies were missed. If something looks broken, stop and
  report; the owner decides.
- Settings (owner decision): thinking off for Haiku and Sonnet; Opus as in brief 002 (adaptive, low).

## Pre-flight

1. `pnpm typecheck && pnpm test`.
2. `pnpm sarc fetch --pool erj-2022` (and `jaha-2021`, `jaha-2021-hard-cases`): cache complete at
   parser v3, no searches.
3. Record this month's spend from manifests, and remind the owner to confirm the Anthropic Console
   limit is set.
4. Run `--estimate` for every run below and put the total in the Report before spending.

## Runs (one at a time)

**Run sequentially, not in parallel:** the budget guard reads spend from finished manifests, so two
runs started together could both pass it. (Or make the guard count in-flight runs; either is fine.)

| # | Review / set | Model | Mode | Repeats | Notes |
|---|---|---|---|---|---|
| 1 | erj-2022 (1,421) | Haiku | abstract | 5 | full pool |
| 2 | jaha-2021 (787) | Haiku | abstract | 5 | full pool |
| 3 | erj-2022 | Sonnet | abstract | 5 | full pool |
| 4 | jaha-2021 | Sonnet | abstract | 5 | full pool |
| 5 | jaha-2021 rules on `jaha-2021-hard-cases` (3) | Haiku, Sonnet | abstract | 5 each | the hard-case test proper (Review 002 note 2) |
| 6 | no-abstract records of each review | Haiku, Sonnet | `--title-only` | 1 each | side analysis |
| 7 | erj-2022, 40 random non-gold records (new seed, recorded) | Opus | abstract | 1 | cost and behaviour pilot only |

Stop and report if cumulative spend this month passes **US$30**, or if any run has more than 1% schema
failures after retry.

## Scoring

- `sarc score --run` for every run; `sarc score --runs` for each review x model set of five
  (consistency, mean with min-max as the headline, majority vote secondary).
- Claude-vs-team agreement for each review x model (mean of runs and majority vote).
- **Check the repeated-runs code by hand once** (Review 003 note 3): for one review x model, recount
  recall and the number of records with identical decisions across the five runs directly from the
  five `decisions.jsonl` files, and show it matches.
- Error-analysis exports for each review x model majority vote (all FNs, FP sample). Leave the
  `category` column empty: the owner categorises.
- Regenerate `results/metrics/SUMMARY.md` (numbers and definitions only).

## Acceptance checks

- [ ] Estimates total reported before spending; actual spend reported after, per run and in total.
- [ ] 20 full runs + 30 hard-case runs + 4 title-only runs + 1 Opus pilot completed (or a clear stop
      reason).
- [ ] Every run's manifest committed; nothing from `results/raw/` committed.
- [ ] Repeated-runs output matches the hand count for one review x model.
- [ ] `SUMMARY.md` regenerated: recall (with interval), precision (lower bound), work saved at
      decisions, WSS@95 (worst case, best alongside), cost per 1,000, consistency, agreement.
- [ ] Prompt, criteria and pools unchanged (show `git diff` of those paths is empty).

## Owner decisions to surface

1. **Opus:** from the pilot's measured cost, Opus on both full reviews once, on a sample, or not at all.
2. **Thinking-on side test** (planned, 40 records per model): which 40? A random sample has almost no
   included studies, so it says little about recall. Options: (a) all records where the five runs
   disagreed plus a random fill; (b) all gold plus a random non-gold fill; (c) skip.
3. **Confirm the three agent choices** from brief 003 decision 4 ("excluding pass-through" removes
   records; human kappa set includes hard cases and all gold; a tied vote counts as include).
4. **Error categorisation:** the owner fills the `category` column; then the write-up (owner writes
   the conclusions).

## Report (Claude Code fills in)

Claude Code, 2026-12-13.

**Estimates (from `--estimate`, recorded and committed before any run was submitted)**

Batch API, prices checked 2026-12-12. "Expected" assumes every request after the first reads the
cached system prompt (what the pilots measured); "ceiling" assumes no cache hits. Output tokens per
request are measured from the pilots (Haiku 123, Sonnet 113) except title-only (default 150) and Opus
(default 800, unmeasured).

| # | Run | Requests per run | Runs | Expected US$ | Ceiling US$ |
|---|---|---|---|---|---|
| 1 | ERJ, Haiku | 1,179 sent + 242 pass-through | 5 | 0.455 | 0.881 |
| 2 | JAHA, Haiku | 667 + 120 | 5 | 0.236 | 0.459 |
| 3 | ERJ, Sonnet | 1,179 + 242 | 5 | 8.328 | 17.307 |
| 4 | JAHA, Sonnet | 667 + 120 | 5 | 4.300 | 8.996 |
| 5 | JAHA rules on hard cases, Haiku and Sonnet | 3 | 5 + 5 | 0.042 | 0.049 |
| 6 | Title-only: ERJ (242) and JAHA (120), Haiku and Sonnet | 242 / 120 | 4 | 0.416 | 0.974 |
| 7 | Opus pilot, ERJ, 40 random non-gold records, seed 20261213 | 29 + 11 | 1 | 0.284 | 0.366 |
| | **Total** | | **55** | **14.06** | **29.03** |

Spent this month before these runs (from manifests): US$0.0563 (the two brief 002 pilots). Ceiling
total after all runs: US$29.09, under the brief's US$30 stop line and the US$50 cap. Runs are
submitted with `SARC_MONTHLY_BUDGET_USD=30`, and the guard now counts runs still in flight, so the
stop line is enforced by the tool as well.

**Pre-flight:** `pnpm typecheck` and `pnpm test` passed (98 tests). `sarc fetch --pool` for all three
pools: every record came from the cache at parser v3, with 0 efetch calls and no searches. Spend
before the runs: US$0.0563. **Please confirm the Anthropic Console spend limit is set** (a check
only the owner can do).

**Code changes made for this brief** (commit 27196db, before any run):
- `sarc screen --pool <name>` selects from another pinned pool. It was needed for run 5, JAHA's
  rules on the hard cases; the run id reads `jaha-2021-on-jaha-2021-hard-cases-...`.
- The budget guard also counts started-but-unfinished runs (a raw run folder with no manifest) at
  their no-cache estimate. Runs were started one at a time, each after the previous had passed the
  guard and recorded itself. The batches then ran side by side, in three waves, and I checked spend
  and failures between waves. The cap was set to US$30 for these runs.
- `sarc score` scores each run on the pool it selected from. Cost per 1,000 now divides by the
  records that got a decision, not by those selected; for title-only runs that is the no-abstract
  records only. Repeated runs add Claude-vs-team agreement as a mean over runs. `SUMMARY.md` now
  leads with the mean over runs, and the single runs are folded into a `<details>` block.

**Runs and spend** (all through the Message Batches API; 35 runs; 0 schema failures in 19,319
requests, so 0 retries)

| Set | Runs | Requests | Actual US$ | Expected US$ | Output tokens per request | Time per run |
|---|---|---|---|---|---|---|
| ERJ, Haiku | 5 | 5,895 | 0.427 | 0.455 | 118 | 4 min |
| JAHA, Haiku | 5 | 3,335 | 0.231 | 0.236 | 111 | 4 min |
| ERJ, Sonnet | 5 | 5,895 | 8.719 | 8.328 | 112 | 45 min |
| JAHA, Sonnet | 5 | 3,335 | 4.269 | 4.300 | 105 | 3 min |
| JAHA rules on hard cases, Haiku | 5 | 15 | 0.001 | 0.002 | 133 | 2 min |
| JAHA rules on hard cases, Sonnet | 5 | 15 | 0.027 | 0.040 | 126 | 2 min |
| Title-only ERJ, Haiku / Sonnet | 1 + 1 | 484 | 0.013 / 0.202 | 0.014 / 0.261 | 109 / 100 | 2 min |
| Title-only JAHA, Haiku / Sonnet | 1 + 1 | 240 | 0.006 / 0.103 | 0.007 / 0.134 | 106 / 103 | 2 min |
| Opus pilot (ERJ, 40 non-gold records, seed 20261213) | 1 | 29 | 0.077 | 0.284 | 97 | 2 min |
| **Total** | **35** | **19,319** | **14.07** | **14.06** | | |

Spend this month after the runs: **US$14.13**, under the US$30 stop line. Per-run costs and token
counts are in each manifest in `results/runs/`.

**Results** (full tables in `results/metrics/SUMMARY.md`). Headline: mean over 5 runs, with the
lowest and highest run in brackets.

| Review | Model | Records | Gold | Recall | Precision, lower bound | Work saved at decisions | WSS@95 worst (best) | US$ per 1,000 |
|---|---|---|---|---|---|---|---|---|
| ERJ | Haiku | 1,421 | 21 | 100% (100-100) | 4.8% (4.8-4.9) | 69.4% (69.1-70.0) | 74.9% (75.5%) | 0.060 |
| ERJ | Sonnet | 1,421 | 21 | 100% (100-100) | 5.6% (5.6-5.6) | 73.6% (73.4-73.8) | 75.5% (75.8%) | 1.227 |
| JAHA | Haiku | 787 | 31 | 100% (100-100) | 12.2% (11.9-12.3) | 67.6% (67.0-68.0) | 71.3% (71.9%) | 0.059 |
| JAHA | Sonnet | 787 | 31 | 100% (100-100) | 13.5% (13.4-13.6) | 70.8% (70.6-71.0) | 73.0% (73.3%) | 1.085 |

- **Majority vote (secondary):** recall 21/21 on ERJ (Wilson 95% CI 84.5-100%) and 31/31 on JAHA
  (89.0-100%) for both models. Without the no-abstract records, Claude kept 20/20 and 30/30. Each
  review has one included study with no abstract, Takaya 2014 (PMID 25062558), which passes through.
- **Consistency over 5 runs:**

  | Set | Same decision in every run | Same side (in/out) in every run | Fleiss' kappa | Records that flip |
  |---|---|---|---|---|
  | ERJ, Haiku | 88.7% | 89.9% | 0.884 | 144 |
  | ERJ, Sonnet | 97.5% | 98.2% | 0.977 | 25 |
  | JAHA, Haiku | 89.6% | 91.9% | 0.908 | 64 |
  | JAHA, Sonnet | 98.1% | 98.5% | 0.983 | 12 |

- **Claude against the review team:** overlap, mean of runs: ERJ 0.048 (Haiku) and 0.056 (Sonnet);
  JAHA 0.122 and 0.135. Approximate kappa: ERJ 0.066 and 0.080; JAHA 0.158 and 0.181. Shared-scope
  rows are in `SUMMARY.md`. The team lists are full-text decisions, so these figures compare
  different stages.
- **Hard cases, JAHA rules:**

  | PMID | Haiku | Sonnet |
  |---|---|---|
  | 21427276 | included in 5 of 5 runs | 5 of 5 |
  | 29610956 | 5 of 5 | 5 of 5 |
  | 32184028 | excluded in 5 of 5 runs (scores 8-12) | excluded in 5 of 5 (scores 8-12) |

  Exclusions of 32184028 cite I3 and I5. WSS@95 for a 3-record set is -5% by construction: all 3
  must be read, so it carries no information.
- **Title-only side test:**

  | Records with no abstract | Haiku | Sonnet |
  |---|---|---|
  | ERJ (242; gold: Takaya 2014) | kept Takaya 2014; read 31 of 242 | excluded Takaya 2014; read 7 of 242 |
  | JAHA (120; gold: Takaya 2014) | kept it; read 28 of 120 | kept it; read 13 of 120 |

- **Opus pilot (40 non-gold ERJ records):** 0 failures. Output was 97 tokens per request (the
  estimate assumed 800), so it cost US$0.077 against an estimate of US$0.284. It screened in 14 of
  40, of which 11 are no-abstract pass-throughs.
- **Rule ids on exclusions:** E3 (duplicate publication; Review 002 note 1) was cited on 1 exclusion
  in the ERJ Sonnet majority vote and on none for Haiku.
- **Error-analysis exports:** `results/error-analysis/<vote id>.csv` for each review x model vote.
  The four full-review votes have 0 FN, so the files hold 40 sampled FPs each (of 401, 351, 225 and
  199). The hard-case votes hold 1 FN each (32184028). The `category` column is empty for the owner.
  Single runs also have export files.

**Hand-count check** (`scripts/check_consistency.py <vote id>`, a Python recount from the raw
`decisions.jsonl` files and the gold CSV that shares no code with `packages/eval`). The brief asked
for one review x model; I ran it on all six sets, and all match. For example, ERJ Haiku:
```
erj-2022-haiku-5-5-abs-vote5-2d7f8fef: 5 runs, 1421 records in erj-2022, 21 gold
  each of the 5 runs: hand recall 21/21 = 1.0; sarc score 1 -> match
  same decision in every run: hand 1261/1421 = 0.8874; sarc score 0.8874 -> match
  same side in every run: hand 1277/1421 = 0.8987; sarc score 0.8987 -> match
  records that flip: hand 144; sarc score 144 -> match
  majority-vote recall: hand 1.0; sarc score 1 -> match
ALL MATCH
```

**Acceptance checks**
- [x] Estimates (US$14.06 expected, US$29.03 ceiling) were committed in a3b2f27 before any run.
  Actual spend is reported per set above (US$14.07) and per run in the manifests.
- [x] 20 full runs, 10 hard-case runs, 4 title-only runs and 1 Opus pilot completed. The brief's run
  table gives 10 hard-case runs (Haiku and Sonnet, 5 each); its acceptance list says 30, which looks
  like a typo. I ran the 10 in the table.
- [x] All 35 manifests committed; `git status` shows nothing from `results/raw/`, `data/` or `.env`.
- [x] Repeated-runs output matches the hand count, for all six review x model sets.
- [x] `SUMMARY.md` regenerated with recall (Wilson interval on single runs and votes; mean and
  min-max for repeats), precision lower bound, work saved, WSS@95 worst with best alongside, cost
  per 1,000, consistency and agreement. Numbers, definitions and the `gold/overlap.md` caveat only.
- [x] Prompt, criteria and pools unchanged: `git diff add345c -- packages/core/prompts criteria
  gold/pools gold/*.csv` is empty. Nothing was adjusted after the results.
- Committed outputs hold no text. The longest string in the metric and manifest JSON is 92 characters
  (a file path). The longest committed CSV field is 101 characters (a list of publication types).

**Unexpected / worth knowing**
- Wall times differed by set. The five Sonnet ERJ batches waited about 45 minutes each; the other
  sets finished in 2-4 minutes per run.
- One Sonnet ERJ run cost US$2.41 against about US$1.58 for the others. In that run about 265 of
  1,179 requests missed the cached system prompt (cache reads 1,461,486 tokens against 1,885,221). The
  Batch API treats caching as best-effort.
- The Opus pilot wrote 97 output tokens per request with adaptive thinking at effort `low`, close to
  Haiku and Sonnet with thinking off. Its measured cost puts a full Opus run on both reviews at about
  US$4.75 (ceiling US$10.23; ERJ US$3.14 / 6.73, JAHA US$1.61 / 3.49, from `--estimate`).
- `results/raw/` now holds 35 runs and is local only (Review 003 note 1). **Back it up privately**:
  scoring and error analysis need it.

**Owner decisions needed** (agent recommendations in brackets; the decisions are yours)
1. **Opus.** Measured: about US$4.75 expected and US$10.23 at most per run on both reviews. Options:
   once on both full reviews; five times (about US$24 expected, up to about US$51, beyond this month's
   remaining cap); a sample; or none. [Once on both full reviews: about US$19 left under the cap at
   the ceiling, and it adds the comparator model to the main tables.]
2. **Thinking-on side test (40 records per model).** (a) All records where the five runs disagreed,
   plus a random fill. (b) All gold, plus a random non-gold fill. (c) Skip. [(a): flips number 144
   (ERJ Haiku), 64 (JAHA Haiku), 25 (ERJ Sonnet) and 12 (JAHA Sonnet), so a fixed sample of 40 can
   target the records where runs disagree. Recall is already at its maximum here, so (b) would show
   little.]
3. **Confirm the brief 003 agent choices:**
   - "excluding pass-through" removes those records;
   - the human kappa set includes the hard cases and all gold;
   - a tied vote counts as include (with 5 runs a tie cannot occur).
4. **Error categorisation and write-up:** fill the `category` column in the vote exports under
   `results/error-analysis/`; the conclusions are yours to write.

**Owner answers (2026-12-14, after the report):**
1. Opus: **once on both full reviews** (about US$4.75 expected, US$10.23 ceiling).
2. Thinking-on side test: **records where the five thinking-off runs disagreed**, sampled to 40 per
   model with a fixed seed and topped up at random.
3. The three brief 003 agent choices are **confirmed**: "excluding pass-through" removes those
   records; the human kappa set includes the hard cases and all gold; a tied vote counts as include.
4. Error categorisation: **deferred** until after the Opus and thinking-on runs, then done in one pass
   by the owner.

The Opus run and the thinking-on test are not run here; they wait for the next brief.

Owner confirmed (2026-12-14): `results/raw/` is backed up privately, and the Anthropic Console monthly
spend limit is set.

## Review (Claude chat fills in)

Claude chat, 2026-12-14. **Accepted.**

Checked: commits 27196db to 787f7b5; the Report; vote metrics JSON (`excludingPassThrough` blocks);
the Phase 1 flow counts in `criteria/*.yaml`. Tests and hand-count script not rerun here.

- **Process was sound:** estimates committed before spending (a3b2f27); actual spend US$14.07 against
  US$14.06 expected; the guard now counts runs in flight; 0 schema failures in 19,319 requests;
  frozen paths unchanged since add345c; an independent Python recount matches on all six sets.
- **The "30 hard-case runs" in the acceptance list was the chat's error** (the run table says 5 per
  model = 10). Running the 10 was correct.

**Facts the owner may want for the write-up (numbers only; interpretation is the owner's):**
1. **Recall is 100% in every run, but the samples are small.** The 95% intervals' lower ends are
   84.5% (ERJ, 21 studies) and 89.0% (JAHA, 31). Both reviews predate the models' training cutoff;
   the prompt guards against recall of specific papers, but contamination can't be ruled out
   without the post-cutoff test set still listed in AGENTS.md.
2. **How much Claude keeps, compared with the human first screen.** Among records with an abstract,
   the majority votes screened in: ERJ Haiku 180 of 1,179 (15.3%), ERJ Sonnet 130 (11.0%), JAHA
   Haiku 136 of 667 (20.4%), JAHA Sonnet 110 (16.5%). The review teams kept, at title and abstract:
   ERJ 112 of 1,698 (6.6%), JAHA 107 of 2,736 (3.9%), over larger multi-database sets, so not a
   like-for-like comparison.
3. **The no-abstract rule is the largest single source of reading.** ERJ: 242 pass-through records,
   more than Sonnet's 130 abstract-based includes. The title-only side test shows the trade-off:
   Sonnet would have read 7 of the 242 but dropped Takaya 2014 (gold) on ERJ; Haiku read 31 and kept it.
4. **Claude-vs-team kappa (0.07-0.18) is not comparable with the human-vs-human 0.62.** The teams' lists
   are full-text decisions, Claude's are first-screen decisions; the human figure compares two
   full-text lists. Presenting them side by side would mislead; see owner decision in brief 005.
5. **Hard cases with JAHA's rules:** both models kept 2 of 3 in every run and excluded 32184028 in every
   run (citing I3 and I5): the abstract never mentions treatment, so excluding it follows the rules.
6. One Sonnet ERJ run missed the cache on about 265 requests (US$2.41 against about US$1.58): budget
   on the ceiling, not the expectation.
