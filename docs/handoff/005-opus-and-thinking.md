# 005 — Opus on both reviews, and the thinking-on side test
Status: done
Phase: 5
Written by: Claude chat, 2026-12-14

## Goal

Run the two remaining evaluations the owner approved on 2026-12-14 (brief 004, owner answers):
**Opus once on both full reviews**, and a **thinking-on side test** on the records where the five
thinking-off runs disagreed. Score them and add them to `SUMMARY.md`. Expected spend about US$6,
ceiling about US$13; month to date US$14.13; the stop line stays at US$30.

## Context (read first)

- `AGENTS.md`, `docs/decisions.md`, brief 004 (Report, owner answers, Review).
- Frozen as before: prompt `screen-v1`, criteria, pinned pools. Nothing is adjusted after results.
- Owner decisions 2026-12-14: Opus once on both full reviews; thinking-on test on disagreement
  records, 40 per model, fixed seed, topped up at random; brief 003 choices confirmed; error
  categorisation deferred until after these runs.

## Runs

1. **Opus, ERJ full pool** and **Opus, JAHA full pool**: one run each, settings as the Opus pilot
   (adaptive thinking, effort low). Estimate first; commit estimates before submitting.
2. **Thinking-on side test**, for Haiku and for Sonnet separately:
   - Candidate records: those whose decision was not the same in all five thinking-off runs, for each
     review (counts from brief 004: ERJ Haiku 144, JAHA Haiku 64, ERJ Sonnet 25, JAHA Sonnet 12).
   - Sample 40 per model with a fixed, recorded seed, allocated to the two reviews in proportion to
     their candidate counts; if fewer than 40 candidates (Sonnet: 37), take them all and top up at
     random from that model's non-candidate records, in the same proportion. Write the selected PMIDs
     to `gold/pools/thinking-test-<model>-<review>.pmids.txt` and commit them.
   - Screen each subset with its own review's rules, **thinking on**, otherwise identical settings
     (use the API's documented way to enable thinking for that model; record the exact settings in
     the manifest). **5 repeats** each, so stability can be compared with the thinking-off runs on the
     same records.
   - Expect a small cost (40 records x 5 runs x 2 models); estimate first.

## Scoring

- `sarc score` on the two Opus runs (single runs: Wilson intervals; WSS@95 worst/best).
- Thinking test, per model: on the same records, compare thinking-off (the five main runs, restricted
  to these PMIDs) with thinking-on (five new runs): share with the same decision in all five runs,
  records that flip, Fleiss' kappa, majority-vote decisions, how many gold records among them and their
  decisions, mean output tokens and cost per record. Add a section to `SUMMARY.md` (numbers and
  definitions only).
- **Claude-vs-team agreement:** keep computing it, but in `SUMMARY.md` move it out of the main tables
  into its own section with a one-line definition stating that it compares Claude's first-screen
  decisions with the teams' full-text decisions, so it is not comparable with the human-vs-human
  figure. (Review 004 fact 4; final presentation is the owner's call, decision 2 below.)
- Error-analysis exports for the Opus runs (all FNs, FP sample of 40), `category` column empty.

## Acceptance checks

- [ ] Estimates committed before any submission; actual spend reported per run and month to date.
- [ ] 2 Opus runs; 2 models x 2 reviews x 5 thinking-on runs (or fewer subsets if a model's sample
      falls in one review), all with manifests; nothing from `results/raw/` committed.
- [ ] Selected thinking-test PMIDs committed with the seed.
- [ ] `SUMMARY.md` regenerated with Opus rows, the thinking-test section, and Claude-vs-team in its own
      section; numbers and definitions only.
- [ ] `git diff 9c90512 -- packages/core/prompts criteria gold/*.csv` empty; pinned review pools unchanged.

## Owner decisions to surface

1. Anything unexpected in the Opus or thinking-on results that changes the plan (the owner decides;
   no follow-up runs in this brief).
2. **Claude-vs-team agreement in the write-up:** keep it in its own section with the caveat, or drop it.
3. Ready for error categorisation: list the export files to categorise, with counts.

## Report (Claude Code fills in)

Claude Code, 2026-12-14.

**Thinking-test records** (commit fea15d5): `pnpm sarc thinking-test --model <m> --seed 20261214`.
Candidates are records whose in/out decision differed across the five brief 004 thinking-off runs
on the review's full pool. They are sampled to 40 per model and split between the reviews in
proportion to candidate counts (largest remainder). When there are fewer than 40 candidates, all are
taken and the rest is a random top-up from that model's other screened records (records with an
abstract), split the same way.

| Model | ERJ | JAHA | Pinned pools |
|---|---|---|---|
| Haiku | 28 of 144 candidates | 12 of 64 | `gold/pools/thinking-test-haiku-5-5-{erj-2022,jaha-2021}.pmids.txt` |
| Sonnet | all 25 candidates + 2 top-up | all 12 + 1 top-up | `gold/pools/thinking-test-sonnet-5-5-{erj-2022,jaha-2021}.pmids.txt` |

Each pool file's header records the seed, the source runs and the counts.

**Estimates (from `--estimate`, committed before any run was submitted)**

Batch API, prices checked 2026-12-12. "Expected" assumes cache hits after the first request; the
ceiling assumes none. Opus output is measured from the brief 004 pilot (97 tokens per request).
Thinking-on output is the tool's default assumption for adaptive thinking (800 tokens per request),
not yet measured.

| # | Run | Requests per run | Runs | Expected US$ | Ceiling US$ |
|---|---|---|---|---|---|
| 1 | Opus, ERJ full pool | 1,179 + 242 pass-through | 1 | 3.141 | 6.734 |
| 2 | Opus, JAHA full pool | 667 + 120 | 1 | 1.612 | 3.492 |
| 3 | Haiku, thinking on, ERJ / JAHA subsets | 28 / 12 | 5 + 5 | 0.050 | 0.063 |
| 4 | Sonnet, thinking on, ERJ / JAHA subsets | 27 / 13 | 5 + 5 | 1.006 | 1.274 |
| | **Total** | | **22** | **5.81** | **11.56** |

Month to date before these runs: US$14.13. Ceiling after: US$25.69, under the US$30 stop line. The
runs are submitted with `SARC_MONTHLY_BUDGET_USD=30`, one at a time, each after the guard (which
counts runs in flight) has passed it.

Thinking-on settings: `--thinking adaptive`, so `thinking: {type: "adaptive"}`, the API's documented
setting for turning thinking on for both models. Everything else is as in the main runs: effort
medium (Haiku) and high (Sonnet), the same prompt, criteria and output schema. The only other change
is `max_tokens`, which the tool raises from 1,024 to 8,192 whenever thinking is on, so a thinking
answer is not cut off. All settings are recorded in each manifest.

**Runs and spend** (all 22 submitted one at a time with `SARC_MONTHLY_BUDGET_USD=30`; manifests in
`results/runs/`, raw outputs in git-ignored `results/raw/`)

| Set | Runs | Requests per run | Schema failures | Retries | Actual US$ | Estimate US$ (expected / ceiling) | Output tokens per request |
|---|---|---|---|---|---|---|---|
| Opus, ERJ (`erj-2022-opus-5-5-abs-20261213-212852Z`) | 1 | 1,179 | 0 | 0 | 3.005 | 3.141 / 6.734 | 98 |
| Opus, JAHA (`jaha-2021-opus-5-5-abs-20261213-212902Z`) | 1 | 667 | 0 | 0 | 1.642 | 1.612 / 3.492 | 94 |
| Haiku thinking on, ERJ subset | 5 | 28 | 0 | 0 | 0.016 | 0.035 / 0.045 (5 runs) | 268 |
| Haiku thinking on, JAHA subset | 5 | 12 | 0 | 0 | 0.008 | 0.015 / 0.019 | 381 |
| Sonnet thinking on, ERJ subset | 5 | 27 | 0 | 0 | 0.208 | 0.679 / 0.869 | 124 |
| Sonnet thinking on, JAHA subset | 5 | 13 | 0 | 0 | 0.098 | 0.328 / 0.405 | 127 |
| **Total** | **22** | | **0** | **0** | **4.98** | **5.81 / 11.56** | |

Month to date (sum of all manifests): **US$19.11** (US$14.13 before this brief). Each run's own cost
is in its manifest (`cost.actualUsd`); per-run thinking-on costs were US$0.0016 to US$0.0438.
Thinking-on estimates assumed 800 output tokens per request; measured was 125 to 381, hence the gap.

**Opus, single runs** (`results/metrics/SUMMARY.md`, "Single full-review runs")

| Review | Recall (95% CI) | Precision, lower bound | Work saved at decisions | WSS@95 worst / best | US$ per 1,000 records |
|---|---|---|---|---|---|
| ERJ | 21/21, 100% (84.5%-100%) | 21/371, 5.7% | 73.9% | 75.2% / 75.6% | 2.115 |
| JAHA | 31/31, 100% (89.0%-100%) | 31/211, 14.7% | 73.2% | 73.0% / 73.1% | 2.086 |

Error-analysis exports: 0 FN and 40 of 350 FP (ERJ), 0 FN and 40 of 180 FP (JAHA), `category` empty.

**Thinking-on side test** (`results/metrics/thinking-test-{haiku,sonnet}-5-5.json`; `sarc score
--thinking-test <model>`). Both reviews together, 40 records per model, 5 runs per arm:

| Model | Thinking | Same decision in every run | Records that flip | Fleiss' kappa | Majority vote screened in | Output tokens per record | US$ per record |
|---|---|---|---|---|---|---|---|
| Haiku | off | 0.0% | 40 | -0.051 | 10 | 127 | 0.00008 |
| Haiku | on | 72.5% | 11 | 0.672 | 12 | 302 | 0.00012 |
| Sonnet | off | 7.5% | 37 | 0.033 | 13 | 129 | 0.00163 |
| Sonnet | on | 72.5% | 11 | 0.619 | 8 | 125 | 0.00153 |

- Majority vote changed side between the arms on 10 Haiku records (6 out-to-in, 4 in-to-out) and 13
  Sonnet records (4 out-to-in, 9 in-to-out).
- Gold records among the selected ones: none, for either model, so the test says nothing directly
  about recall.
- Per-review figures are in `SUMMARY.md`. Three Haiku PMIDs and one Sonnet PMID were selected for
  both reviews; each is screened under each review's rules, so the combined figures count it once
  per review.

**SUMMARY.md** regenerated: Opus rows ("Single full-review runs"), the thinking-test section with
definitions, and "Claude against the review team" moved into its own section after the hard-case
and title-only sections, with the definition the brief asked for. It now includes the Opus single
runs as well (no mean of runs for those). Every earlier metrics file was rescored; the only change
in them is a new `run.sample` field (needed to tell full-pool single runs from samples).

**Checks**
- [x] Estimates committed before any submission (1abb7f8); actual spend per run and month to date above.
- [x] 2 Opus runs and 4 x 5 thinking-on runs, all with manifests; nothing from `results/raw/`,
  `data/` or `.env` tracked.
- [x] Thinking-test PMIDs committed with the seed in each pool file's header (fea15d5).
- [x] `SUMMARY.md` regenerated as above; numbers and definitions only.
- [x] `git diff 9c90512 -- packages/core/prompts criteria gold/*.csv` empty; the three pinned review
  pools unchanged.
- Typecheck and 103 tests pass. Longest string in committed metrics JSON: 92 characters (a path);
  longest field in committed CSVs: 170 (the CSV's own `# category` header line).

**Anything unexpected**
1. **Sonnet did no thinking with thinking on.** Not one of its 200 thinking-on responses contains a
   thinking block. With `thinking: {type: "adaptive"}` at effort high, Sonnet chose not to think on
   these records. Its output tokens (125) match thinking off (129). Haiku thought on 72% (ERJ) and
   88% (JAHA) of requests. So for Sonnet the two arms differ in the request setting only, not in
   whether the model reasoned first.
2. **The test cannot separate thinking from the way the records were chosen.** The records were
   picked because the five thinking-off runs disagreed on them, so those runs are inconsistent by
   construction. Five new runs of any kind on the same records would be expected to agree more
   (regression to the mean). Sonnet's rise from 7.5% to 72.5% with no thinking done is consistent
   with that. Fresh thinking-off runs on the same records would be the control; by the thinking-off
   costs above, 5 runs per model would cost about US$0.35. No such runs were made (brief: no
   follow-up runs).
3. Opus cost less than its full-cache estimate on ERJ (cache reads on nearly every request; JAHA was 2% over)
   and output stayed near the pilot's 97 tokens.
4. Outside this brief: the working tree has uncommitted changes to `AGENTS.md` (contamination check)
   and a `docs/decisions.md` entry dated 2026-12-14 (two post-cutoff reviews) that this session did
   not make. They are left uncommitted and untouched; this brief's commits do not include them.

**Decisions needed (owner)**
1. Unexpected results: whether to add a control for the thinking test (fresh thinking-off runs on the
   same 80 records, about US$0.35) in a later brief, report the test as it stands with the
   selection caveat, or leave it out of the write-up.
2. Claude-vs-team agreement: keep it in its own section with the caveat, or drop it.
3. Error categorisation: the export files (all in `results/error-analysis/`; `category` column empty):

   | File | FN | FP exported |
   |---|---|---|
   | `erj-2022-haiku-5-5-abs-vote5-2d7f8fef.csv` | 0 | 40 of 401 |
   | `erj-2022-sonnet-5-5-abs-vote5-abeb2a63.csv` | 0 | 40 of 351 |
   | `jaha-2021-haiku-5-5-abs-vote5-e4dd1e68.csv` | 0 | 40 of 225 |
   | `jaha-2021-sonnet-5-5-abs-vote5-54a3f13a.csv` | 0 | 40 of 199 |
   | `erj-2022-opus-5-5-abs-20261213-212852Z.csv` | 0 | 40 of 350 |
   | `jaha-2021-opus-5-5-abs-20261213-212902Z.csv` | 0 | 40 of 180 |
   | `jaha-2021-on-jaha-2021-hard-cases-haiku-5-5-abs-vote5-635863e1.csv` | 1 (32184028) | 0 |
   | `jaha-2021-on-jaha-2021-hard-cases-sonnet-5-5-abs-vote5-32aafb58.csv` | 1 (32184028) | 0 |
   | `erj-2022-sonnet-5-5-title-20261213-090558Z.csv` (title-only) | 1 (25062558) | 7 of 7 |

   Total: 3 FN rows (2 distinct studies) and 247 FP rows. The other three title-only files (30, 27
   and 12 FP, 0 FN) and the single-run files exist too. The local copies with titles and reasons are
   in git-ignored `results/raw/error-analysis/`.

**Owner answers (2026-12-14)**
1. Thinking test: add a control in a later brief: five fresh thinking-off runs per model on the same
   80 records (about US$0.35). No runs in this brief.
2. Claude-vs-team agreement: keep it in its own section with the caveat (as `SUMMARY.md` has it now).
3. Error categorisation: the owner categorises all 9 files listed above (3 FN rows, 247 FP rows).

## Review (Claude chat fills in)

Claude chat, 2026-12-14. **Accepted.**

Checked: commits fea15d5 to 1e7fe2a; the Report; `git status` (the contamination-check files from
Claude chat are the only uncommitted changes, as the Report says).

- **Opus:** recall 21/21 and 31/31 in single runs; WSS@95 (worst) 75.2% and 73.0%, close to Haiku and
  Sonnet; US$2.1 per 1,000 records, about 35 times Haiku. Spend US$4.98 against US$5.81 expected.
- **The Report's own analysis of the thinking test is right, and important.** Records were chosen
  *because* the thinking-off runs disagreed on them, so thinking-off consistency there is low by
  construction (Haiku 0%, Sonnet 7.5%); any fresh set of runs would be expected to agree more.
  Sonnet's jump to 72.5% with **no thinking actually done** (0 of 200 responses had a thinking block)
  shows this: the change came from re-running, not from thinking. As it stands the test cannot be
  reported as an effect of thinking. The owner's chosen control (brief 007) fixes the comparison.
- **For the write-up:** "thinking on" for Sonnet means the setting was on, not that Sonnet reasoned.
  If the owner wants to measure Sonnet *with* reasoning, the request needs a setting that makes it
  think (check the current API docs for the thinking options for this model); that is a separate
  owner decision, not part of the control.

**Note on error categorisation (owner task):** the 247 FP rows compare first-screen decisions with
full-text inclusions, so many "false positives" are records a human would also have kept at the
first screen (ERJ's team kept 112, JAHA's 107). The owner may want a category for that, e.g.
"would pass a human first screen", separate from "model error".
