# 005 — Opus on both reviews, and the thinking-on side test
Status: in progress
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

_Runs, spend and results follow when the runs finish._

## Review (Claude chat fills in)

_Pending._
