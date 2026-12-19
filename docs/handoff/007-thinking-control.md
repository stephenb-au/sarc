# 007 — Control for the thinking-on side test
Status: in progress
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

## Review (Claude chat fills in)

_Pending._
