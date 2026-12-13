# 004 — Phase 5: the full runs and their scores
Status: in progress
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

_Runs, spend and results follow when the runs finish._

## Review (Claude chat fills in)

_Pending._
