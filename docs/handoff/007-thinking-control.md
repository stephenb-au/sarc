# 007 — Control for the thinking-on side test
Status: done
Phase: 5
Written by: Claude chat, 2026-12-14

## Goal

Owner decision 2026-12-14 (brief 005): run **five fresh thinking-off runs per model on the same 80
records** used in the thinking-on test, so thinking-on can be compared with thinking-off runs made
the same way, removing the selection effect. Expected cost about US$0.35.

## Context (read first)

- Brief 005 Report ("Anything unexpected" 1-2) and Review. Pools:
  `gold/pools/thinking-test-{haiku,sonnet}-5-5-{erj-2022,jaha-2021}.pmids.txt`.
- Settings identical to the brief 004 main runs (thinking off; same effort; `screen-v1`; same
  `max_tokens`), and each subset screened with its own review's rules.
- Note: `criteria/*-2026.yaml`, `criteria/search/*-2026.pubmed.txt`, `gold/*-2026.*` and
  `docs/handoff/006-*` are new files from Claude chat (contamination check), not changes to frozen inputs.

## Steps

1. Estimate, commit the estimate, then 4 sets x 5 runs (Haiku and Sonnet, ERJ and JAHA subsets).
2. Extend `sarc score --thinking-test <model>` (or add a mode) to compare three arms on the same
   records: (a) original thinking-off runs (selected on), (b) fresh thinking-off runs (control),
   (c) thinking-on runs. Report for each: same decision in every run, flips, Fleiss' kappa,
   majority-vote screened in, and the majority-vote changes between (b) and (c).
3. Report Haiku's share of responses with a thinking block per arm; for Sonnet, state that the
   thinking-on arm contained no thinking (brief 005).
4. Update the thinking-test section of `SUMMARY.md` (numbers and definitions only), stating that (b)
   vs (c) is the comparison that isolates the setting.

## Acceptance checks

- [ ] Estimate committed before runs; spend reported; month to date stays under US$30.
- [ ] 20 control runs with manifests; nothing from `results/raw/` committed.
- [ ] Three-arm table in `SUMMARY.md`; frozen inputs unchanged.

## Owner decisions to surface

1. Whether the (b) vs (c) result goes in the write-up, and how.
2. Whether to test Sonnet with a setting that forces it to reason (separate decision; not in this brief).

## Report (Claude Code fills in)

Claude Code, 2026-12-19.

**Estimates (from `--estimate`, committed before any run was submitted)**

Batch API, prices checked 2026-12-12. "Expected" assumes cache hits after the first request; the
ceiling assumes none. Output tokens per request (115 Haiku, 109 Sonnet) are the tool's means over
earlier thinking-off runs.

| Set (thinking off) | Requests per run | Runs | Expected US$ | Ceiling US$ |
|---|---|---|---|---|
| Haiku, ERJ subset | 28 | 5 | 0.011 | 0.021 |
| Haiku, JAHA subset | 12 | 5 | 0.005 | 0.008 |
| Sonnet, ERJ subset | 27 | 5 | 0.213 | 0.403 |
| Sonnet, JAHA subset | 13 | 5 | 0.103 | 0.181 |
| **Total** | | **20** | **0.33** | **0.61** |

Month to date before these runs (sum of all manifests): US$19.11. At the ceiling: US$19.72, under
the US$30 line. Runs are submitted with `SARC_MONTHLY_BUDGET_USD=30`.

**Runs and spend** (20 runs, 2026-12-19; manifests in `results/runs/`, raw outputs in git-ignored
`results/raw/`)

| Set (thinking off) | Runs | Requests per run | Failures | Retries | Per run US$ | Actual US$ | Estimate US$ (expected / ceiling) | Output tokens per request |
|---|---|---|---|---|---|---|---|---|
| Haiku, ERJ subset | 5 | 28 | 0 | 0 | 0.0022-0.0023 | 0.011 | 0.011 / 0.021 | 124 |
| Haiku, JAHA subset | 5 | 12 | 0 | 0 | 0.0009-0.0010 | 0.005 | 0.005 / 0.008 | 135 |
| Sonnet, ERJ subset | 5 | 27 | 0 | 0 | 0.0410-0.0447 | 0.211 | 0.213 / 0.403 | 128 |
| Sonnet, JAHA subset | 5 | 13 | 0 | 0 | 0.0188-0.0217 | 0.098 | 0.103 / 0.181 | 127 |
| **Total** | **20** | | **0** | **0** | | **0.324** | **0.33 / 0.61** | |

Month to date (sum of all December manifests): **US$19.43**. The four sets were submitted side by
side; within a set, each run was submitted after the previous one had passed the budget guard.

**Three arms on the same 40 records per model, both reviews together, 5 runs per arm** (per-review
figures in `SUMMARY.md`; files `results/metrics/thinking-test-{haiku,sonnet}-5-5.json`)

| Model | Arm | Same decision in every run | Records that flip | Fleiss' kappa | Majority vote screened in | Responses with a thinking block |
|---|---|---|---|---|---|---|
| Haiku | (a) off, original | 0.0% | 40 | -0.051 | 10 | 0/200 |
| Haiku | (b) off, fresh (control) | 32.5% | 26 | 0.299 | 12 | 0/200 |
| Haiku | (c) on | 72.5% | 11 | 0.672 | 12 | 154/200 (77.0%) |
| Sonnet | (a) off, original | 7.5% | 37 | 0.033 | 13 | 0/200 |
| Sonnet | (b) off, fresh (control) | 52.5% | 19 | 0.545 | 22 | 0/200 |
| Sonnet | (c) on | 72.5% | 11 | 0.619 | 8 | 0/200 |

Majority-vote changes between (b) and (c): Haiku 12 records (6 out-to-in, 6 in-to-out); Sonnet 14
records (0 out-to-in, 14 in-to-out). For Sonnet the thinking-on arm contained no thinking (brief
005), so (b) and (c) differ in the request setting only. No gold records are among the selected ones.

**Code:** `sarc score --thinking-test <model>` now compares three arms, and stops if the arms differ
in prompt, criteria, output schema or effort, or if (a) and (b) differ in any setting.

**Checks**
- [x] Estimate committed before any run (8dc82df); spend above; month to date US$19.43, under US$30.
- [x] 20 control runs with manifests; nothing from `results/raw/` or `data/` tracked.
- [x] Three-arm table in `SUMMARY.md`, which states that (b) vs (c) isolates the setting. Frozen
  inputs unchanged: no diff from 95230c3 in `packages/core`, `criteria/`, `gold/`, the existing
  manifests or the error exports. The "Error categories" section is unchanged, and so are all
  earlier (a) and (c) figures.
- Every figure in the table above was recomputed from the raw batch results by a separate script that
  shares no code with the scorer (not committed); all match. Input tokens per record are identical in
  all ten thinking-off runs, for all 80 records.
- Typecheck and 114 tests pass.

**Anything unexpected**
1. **Sonnet's fresh thinking-off runs screened in more records than its original ones**, with the same
   settings and inputs. Majority vote: 22 of 40 against 13 (11 records out-to-in, 2 in-to-out).
   Single decisions: 110 of 200 against 78, nearly all of the gap on the ERJ subset (82 of 135
   against 53; JAHA 28 of 65 against 25). Haiku shows no such gap (79 of 200 against 78). Prompt,
   criteria and schema hashes, the model name returned and the service tier are the same. Cause not known.
2. **The control does not remove one difference: the date.** Arms (a) and (c) ran on 2026-12-13 and
   (b) on 2026-12-19. Given point 1, Sonnet's (b) vs (c) difference could include whatever moved (b)
   away from (a). `SUMMARY.md` gives the run dates and says the date is not controlled for. Running
   (b) and (c) again at the same time would remove it; by the costs in briefs 005 and 007 that is
   about US$0.65. Not done (outside this brief).

**Decisions needed (owner)**
1. Whether the (b) vs (c) result goes in the write-up, and how, given point 2.
2. Whether to test Sonnet with a setting that forces it to reason (separate decision).
3. Whether to rerun (b) and (c) side by side to remove the date difference.

### Follow-up: both arms rerun side by side (owner's go-ahead, 2026-12-19)

Decision 3 above: the owner chose to rerun. Plan, committed before any run:
- Five new thinking-off runs **(d)** and five new thinking-on runs **(e)** per set, on the same pinned
  records, with the same frozen inputs and the settings of (b) and (c). Within each set the two arms
  are submitted alternately (off, on, on, off, ...), so both cover the same period.
- **(d) vs (e) is the comparison that isolates the setting**, whatever it shows. (a), (b) and (c) stay
  reported as they are. No further reruns under this brief.

Estimates (from `--estimate`; 5 runs per cell; expected / ceiling, US$):

| Set | (d) off | (e) on |
|---|---|---|
| Haiku, ERJ subset (28) | 0.011 / 0.021 | 0.018 / 0.027 |
| Haiku, JAHA subset (12) | 0.005 / 0.008 | 0.008 / 0.011 |
| Sonnet, ERJ subset (27) | 0.213 / 0.403 | 0.223 / 0.414 |
| Sonnet, JAHA subset (13) | 0.104 / 0.181 | 0.109 / 0.186 |

Total, 40 runs: US$0.69 expected, US$1.25 ceiling. Month to date before: US$19.43; at the ceiling
US$20.68, under the US$30 line.

**Runs and spend** (40 runs, 2026-12-19; 0 failures, 0 retries; submitted within about 80 seconds,
alternating within each set; budget guard at US$30 passed for every run)

| Set | (d) off: actual US$ | (e) on: actual US$ |
|---|---|---|
| Haiku, ERJ / JAHA subsets | 0.011 / 0.005 | 0.016 / 0.007 |
| Sonnet, ERJ / JAHA subsets | 0.209 / 0.095 | 0.210 / 0.098 |

Total US$0.652 (estimate 0.69, ceiling 1.25). Month to date: **US$20.08**. This brief in all: 60
runs, US$0.976.

**Results: same 40 records per model, both reviews together, 5 runs per arm** (per review, and beside
(a) to (c), in `SUMMARY.md`)

| Model | Arm | Same decision in every run | Records that flip | Fleiss' kappa | Majority vote screened in | Single decisions screened in | Responses with a thinking block |
|---|---|---|---|---|---|---|---|
| Haiku | (d) off | 27.5% | 29 | 0.240 | 20 | 101/200 | 0/200 |
| Haiku | (e) on | 72.5% | 11 | 0.679 | 11 | 53/200 | 149/200 (74.5%) |
| Sonnet | (d) off | 62.5% | 15 | 0.619 | 20 | 105/200 | 0/200 |
| Sonnet | (e) on | 57.5% | 17 | 0.517 | 13 | 64/200 | 0/200 |

Records whose majority vote changed side, including repeats of the **same** setting for scale:

| Model | (d) off vs (e) on | (b) off vs (c) on | (b) off vs (d) off | (c) on vs (e) on |
|---|---|---|---|---|
| Haiku | 15 (3 out-to-in, 12 in-to-out) | 12 (6, 6) | 12 (10, 2) | 3 (1, 2) |
| Sonnet | 11 (2, 9) | 14 (0, 14) | 6 (2, 4) | 7 (6, 1) |

**Checks**
- [x] Plan and estimate committed before any run (65b4b40); month to date US$20.08, under US$30.
- [x] 40 runs with manifests; nothing from `results/raw/` or `data/` tracked.
- [x] `SUMMARY.md` has all five arms and names (d) vs (e) as the comparison that isolates the setting.
  The (a), (b) and (c) figures, the frozen inputs, earlier manifests and error exports are unchanged.
- The separate check script matches the scorer on every arm, per review and combined. Input tokens per
  record are identical across all 15 thinking-off runs.
- Typecheck and 115 tests pass.

**Anything unexpected**
1. For Sonnet, the sign of the consistency difference is not the same in the two comparisons: on minus
   off is +20.0 points in (b) vs (c) and -5.0 points in (d) vs (e) ("same decision in every run"). For
   Haiku it is +40.0 and +45.0 points.
2. For Sonnet, fewer records are screened in with thinking on in both comparisons (8 against 22; 13
   against 20), with no thinking block in any of its 400 thinking-on responses.
3. Point 1 of the first Report (Sonnet's original runs screened in fewer than its fresh ones) also
   holds against (d): 78, 110 and 105 of 200 single decisions in (a), (b) and (d). Cause still not
   known. (a) differs from the others in date, in batch size (full pool against 12 to 28 records)
   and in having been used to choose the records.
4. Haiku's two fresh thinking-off arms, about 10 minutes apart, differ by 8 records in majority vote
   (12 and 20 of 40).

**Decisions needed (owner)** (replaces the list above; its item 3 is done)
1. Whether the (d) vs (e) result goes in the write-up, and how.
2. Whether to test Sonnet with a setting that forces it to reason (separate decision).

### Also done in this session, outside this brief (2026-12-19, on the owner's instructions)

For chat's review, since no brief covers it. Details and numbers: the last two entries in
`docs/decisions.md`.
- **Language rule applied** (the pending entry of 2026-12-19): `criteria/erj-2022.yaml` and
  `criteria/jaha-2021.yaml` are now version 2; only the `detail` of I1 changed (50e63ce).
- **Haiku x5 and Sonnet x5 rerun on both reviews with version 2** (3502168): 20 runs, US$12.81;
  December to date US$32.89. Opus, the hard cases and the title-only test are version 1 only.
- **Scoring** (574a758): `criteria/versions.json` maps each criteria file's sha256 to its version, and
  `SUMMARY.md` shows the version beside every result. The thinking test stays on version 1.
- **For brief 006:** add the two new reviews to `criteria/versions.json`, or their version shows as a
  short hash. Its check "ERJ/JAHA inputs unchanged" now means version 2. The cutaneous review's
  language rule ("Written in English or German") has no note on English abstracts like the one added here.
- **Open for the owner:** which version is the headline; whether to rerun Opus (about US$4.77, ceiling
  US$10.52), the hard cases and the title-only test with version 2; whether to categorise the version 2
  error exports.

## Review (Claude chat fills in)

**Reviewed 2026-12-19. Accepted.** Plan and estimates were committed before every set of runs, the
main comparison ((d) vs (e)) was fixed before its runs, and every figure was rechecked by a separate
script. Spend for the brief: US$0.976.

What the five arms support (owner to decide what goes in the write-up):
- **Haiku:** thinking on makes repeat runs agree much more often on these contested records, and the
  effect replicates: same decision in every run 32.5% -> 72.5% ((b) vs (c)) and 27.5% -> 72.5%
  ((d) vs (e)). The effect on how many records are kept does not replicate (majority vote 12 -> 12,
  then 20 -> 11).
- **Sonnet:** not a test of thinking. No response in 400 thinking-on requests had a thinking block,
  and the consistency difference changes sign between the two comparisons (+20 then -5 points).
  Fewer records are kept with the setting on in both comparisons (22 -> 8, 20 -> 13); cause unknown.
- **Scale of noise:** repeats of the same setting move 3 to 12 majority-vote decisions out of 40
  (Haiku (b) vs (d): 12), so record-level changes of that size are not evidence of an effect.
- **Limits:** 40 records per model, chosen because the original runs disagreed on them; no included
  study among them, so the test says nothing about recall or work saved. (a) is biased by the
  selection and should not be compared with the others.
- Sonnet's (a)-to-(b)/(d) gap in records kept (78 against 110 and 105 of 200) stays unexplained;
  (a) differs in date, batch size and in having been used to choose the records.

**Work done outside this brief** (criteria version 2, Haiku and Sonnet rerun; reviewed here because no
brief covers it):
- The I1 wording matches the decided text word for word, in both files; version labels, the change
  list and `criteria/versions.json` are right; version 1 results and the owner's error categories are
  unchanged; each manifest's criteria sha256 identifies its version.
- Results: no included study lost; non-English records kept per run fell to 0-2 (ERJ) and 0-7
  (JAHA); WSS@95 essentially unchanged. English records also moved in both directions, so not all of
  the change comes from the rule.
- Process: the reruns took December spend to US$32.89, above this brief's US$30 line but under the
  US$50 cap, on the owner's instruction. Fine; next time a short brief keeps the estimate and review
  trail in one place.
- The agent's caveat is right and important: version 2 came from errors on ERJ and JAHA, so its
  scores there are not an independent test.
