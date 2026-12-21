# 002 — Phase 3: the screener, cost guard and a small pilot run
Status: done
Phase: 3
Written by: Claude chat, 2026-12-12

## Goal

Build `packages/core`: turn a review's criteria into a screening prompt, send records to Claude
through the Message Batches API, and get back one structured decision per record. Add a cost
estimate and budget guard. Prove it works with a **small, cheap pilot** and report what full runs
would cost. **No full runs in this brief**: they need the owner's approval (brief 004).

## Context (read first)

- `AGENTS.md` (hard rules; Evaluation set-up; AI-use policy: the owner makes design decisions),
  `docs/decisions.md`, brief 001 (Report and Review).
- `criteria/*.yaml`: rules tagged `stage: abstract` or `stage: full_text`. Only `abstract` rules go
  in the main prompt; `full_text` rules are for a later ablation run.
- Pinned record sets: `gold/pools/erj-2022.pmids.txt` (1,421), `gold/pools/jaha-2021.pmids.txt` (787),
  `gold/pools/jaha-2021-hard-cases.pmids.txt` (3). Records come from the local cache.
- Budget: US$50/month (`SARC_MONTHLY_BUDGET_USD`). Models: `claude-haiku-5-5`, `claude-sonnet-5-5`,
  `claude-opus-5-5`. Prices per million tokens (input/output): Haiku $0.10/$0.50 (prompts up to 100K
  tokens), Sonnet $2/$10, Opus $4/$20; the Batch API halves these. Check the current Claude API docs
  for batch, prompt-caching and structured-output details rather than relying on these notes.

## Scope

**In:** parser follow-ups from brief 001's Review; prompt builder; output schema; batch submission,
polling and result collection; run manifests; cost estimate and budget guard; pass-through of
no-abstract records; a title-and-metadata mode for the no-abstract side analysis; the pilot.

**Out:** metrics (brief 003); full runs and the ablation (brief 004); Europe PMC; mimics.

## Requirements

1. **Parser follow-ups** (`packages/sources`): fall back to an English `<OtherAbstract>` when there is
   no main abstract (owner decision 2026-12-12); stop re-cleaning already-decoded non-raw fields;
   bump `PARSER_VERSION`; refetch from cache-miss as designed.
2. **Records come from the pinned pool files**, never a fresh search. If a pinned PMID is not in the
   cache, fetch it by PMID; never change the pool.
3. **Prompt builder** (`packages/core`): system prompt = task description + the review's
   abstract-stage rules from the YAML (stable, cacheable); user message = one record (title, abstract,
   journal, year, publication types, language, MeSH). Never name the review or its authors in the
   prompt. Put the prompt template in a file (e.g. `packages/core/prompts/screen-v1.md`) so the owner
   can read it, and record its SHA-256 in every run manifest.
4. **Output schema** (zod, enforced with the API's structured output or a tool schema):
   `decision` (include | exclude | unsure), `criteria` (ids of rules that decided it, e.g. ["I3"]),
   `reason` (one sentence, own words, no quoting), `inclusion_score` (0-100, the model's estimate that
   the record should be included). A response that fails the schema is retried once, then recorded
   as `unsure`.
5. **Recall-first rules:** `unsure` counts as include. Records with no abstract are **not** sent in the
   main run: they pass through as include with reason `no_abstract`. Separately, a `--title-only` run
   mode screens them on title and metadata for the side analysis.
6. **Batches:** submit via the Message Batches API with the system prompt cached; poll; collect;
   resume safely if interrupted (batch ids saved locally before polling).
7. **Outputs:**
   - Raw responses: `results/raw/<run-id>/` (git-ignored; reasons can echo abstract text).
   - Decisions: `results/raw/<run-id>/decisions.jsonl` (git-ignored).
   - Run manifest, committed: `results/runs/<run-id>.json` with run id, date, review, pool file + hash,
     model, prompt file + hash, criteria file + hash, record counts (sent, passed through, failed),
     decision counts, tokens (input, cached, output), actual cost, wall time. No reasons, no text.
8. **Cost guard:** `pnpm sarc screen ... --estimate` prints the projected cost (token counting or a
   measured average) without calling the Messages API. A real run refuses to start if its estimate
   plus this month's spend from committed manifests exceeds `SARC_MONTHLY_BUDGET_USD`.
9. **CLI:** `pnpm sarc screen --review <id> --model <model> [--sample N --seed S] [--exclude-gold]
   [--pmids-file f] [--title-only] [--estimate]`.
10. **Tests** (vitest, no network, synthetic data): prompt builder (abstract rules only, no review
    name), schema validation and retry-then-unsure, pass-through, budget guard, manifest hashing.
    `pnpm typecheck` and `pnpm test` pass.

## The pilot (the only API spend in this brief)

- **Sample:** 40 records drawn at random (fixed seed, recorded) from the ERJ pool **excluding every
  gold PMID in either review**, plus the 3 hard-case records, with ERJ's criteria.
  The pilot checks plumbing and cost only; **do not adjust the prompt based on how it treats gold
  studies** (see owner decisions).
- **Models:** Haiku and Sonnet, once each, through the Batch API. Expected cost: well under US$1.
- Report: tokens per record, cache hits, actual cost, schema failures, wall time, decision counts,
  and projected cost of one full run per model for ERJ (1,421) and JAHA (787), and for 5 repeat runs.

## Acceptance checks

- [ ] Parser follow-ups done; `PARSER_VERSION` bumped; the one `<OtherAbstract>` record now has text.
- [ ] Prompt template file exists; the review is not named in it; only abstract-stage rules appear.
- [ ] Pilot ran on both models through the Batch API with prompt caching (cache hits > 0).
- [ ] 0 schema failures after retry (or each one reported).
- [ ] Budget guard refuses a run when the cap is set below the estimate (show the command and output).
- [ ] `git ls-files` shows no raw outputs, reasons or abstract text; manifests hold numbers only.
- [ ] Projected full-run costs reported per model and review.

## Owner decisions to surface

1. **Approve the prompt** (`packages/core/prompts/screen-v1.md`): wording, and which rules it contains.
   AI policy: the owner owns this design decision.
2. **How the prompt may be improved without overfitting.** Recommended: freeze it before any run that
   touches gold studies; if it needs changes, develop them on a separate set (e.g. one of the
   alternative reviews in AGENTS.md), never by looking at results on these two reviews.
3. **Score scale:** keep `inclusion_score` 0-100 for ranking, or something coarser.
4. **Full-run plan and spend** given the projected costs: which models, how many repeats, whether Opus
   runs on all records or a sample, within US$50/month.

## Report (Claude Code fills in)

Claude Code, 2026-12-12.

**Built**
- **Parser follow-ups** (`packages/sources`): English `<OtherAbstract>` used when there is no main
  abstract (new field `abstractSource`: `main` | `other_english` | null); ordinary fields are no
  longer re-cleaned (only titles, abstract sections and keywords are read raw and cleaned); the XML
  parser now uses a one-pass entity decoder, because its default left numeric references such as
  `&#x3b2;` undecoded. `PARSER_VERSION` 1 -> 2; cached v1 records count as misses and were refetched.
- **Pinned pools are protected:** `sarc fetch --review` no longer overwrites a pool file whose PMIDs
  changed (it warns and records `poolDiffersFromPinned`; `--update-pool` replaces it on purpose).
  New `sarc fetch --pool <name>` caches a pinned pool's records by PMID without searching.
- **`packages/core`:** criteria schema; prompt builder (`prompts/screen-v1.md` + abstract-stage
  rules; the review's title, journal, ids and authors are never sent; the user message leaves out
  PMID, DOI, authors and keywords); output schema (JSON schema via `output_config.format`, checked
  again with zod; `reason` is the first field so the model gives its reason before deciding);
  Message Batches runner (cached system prompt with a 1-hour TTL, as the Batch API docs recommend;
  batch ids saved before polling; one retry round for failed or invalid responses, then `unsure`);
  recall-first decisions (no-abstract records pass through as include, `unsure` and failures count
  as include); cost arithmetic (prices checked against the pricing page on 2026-12-12; batch 50%
  off, stacking with cache prices); estimate (count_tokens, no Messages call); budget guard (spend
  from committed manifests, UTC month); reproducible sampling; hashing.
- **`sarc screen`** with every option in the brief, plus `--resume <run-id>`, `--prompt`, `--effort`
  and `--thinking`. Raw results, config and `decisions.jsonl` in `results/raw/<run-id>/`
  (git-ignored); manifest in `results/runs/<run-id>.json`.
- **Request settings (agent defaults, see decision 5):** Haiku thinking `disabled`, effort `medium`;
  Sonnet thinking `between_tools` (its way to turn thinking off; `disabled` is rejected), effort
  `high`; Opus cannot turn thinking off, so adaptive at effort `low`. `max_tokens` 1,024 (Opus 8,192).
- Tests: 60 (vitest, synthetic data, no network). `pnpm typecheck` and `pnpm test` pass.

**Commands run**
```
pnpm sarc fetch --pool erj-2022        # and jaha-2021, jaha-2021-hard-cases: refresh cache to parser v2
pnpm sarc screen --review erj-2022 --model <m> --sample 40 --seed 20261212 --exclude-gold \
  --pmids-file gold/pools/jaha-2021-hard-cases.pmids.txt [--estimate]
pnpm sarc screen --review <erj-2022|jaha-2021> --model <m> [--title-only] --estimate   # projections
```

**Pilot** (40 random ERJ-pool records with every gold PMID of both reviews removed, seed 20261212,
plus the 3 hard cases; ERJ criteria; Batch API). 5 of the 43 have no abstract and passed through.

| | Haiku 5.5 | Sonnet 5.5 |
|---|---|---|
| Sent / passed through | 38 / 5 | 38 / 5 |
| Schema failures (first try / after retry) | 0 / 0 | 0 / 0 |
| Decisions: include / unsure / exclude | 0 / 8 / 30 | 1 / 2 / 35 |
| Records a person would read (incl. pass-through) | 13 of 43 | 8 of 43 |
| Input tokens per request (uncached + cached) | 679 + 1,557 | 679 + 1,557 |
| Cache: written once / read | 1,599 / 59,163 (37 of 38 requests hit) | same |
| Output tokens per request | 123 | 113 |
| Actual cost | US$0.0029 | US$0.0534 |
| Wall time (submit to manifest) | 337 s | 154 s |

Run manifests: `results/runs/erj-2022-haiku-5-5-abs-s40-20261212-012516Z.json`,
`results/runs/erj-2022-sonnet-5-5-abs-s40-20261212-012518Z.json`. Actual cost came in at or just under the
"full cache hits" estimate, so that column is the expected cost and "no cache hits" the ceiling.

As the brief asks, the prompt was **not** changed after the pilot, and the decisions on the 3 hard
cases (gold studies) were not looked at one by one. Format checks only: every `reason` is one
sentence (median 31-35 words, longest 50); 2.3 rule ids per record on average; scores ranged 2-45
(Haiku) and 1-68 (Sonnet).

**Projected cost per full run** (Batch API; expected = full cache hits, ceiling = no cache hits;
from `--estimate`, using pilot output tokens for Haiku and Sonnet):

| Run | Records sent | Haiku | Sonnet | Opus* |
|---|---|---|---|---|
| ERJ main | 1,179 | $0.09 (ceiling $0.18) | $1.67 ($3.46) | $11.43 ($15.03) |
| JAHA main | 667 | $0.05 ($0.09) | $0.86 ($1.80) | $6.30 ($8.18) |
| Both reviews, 1 run | 1,846 | $0.14 ($0.27) | $2.53 ($5.26) | $17.74 ($23.21) |
| Both reviews, 5 runs | | $0.69 ($1.34) | $12.63 ($26.30) | $88.68 ($116.05) |
| Title-only side analysis, both reviews | 362 | $0.02 ($0.05) | $0.39 ($0.93) | $3.14 ($4.21) |

\*Opus is unmeasured: it assumes 800 output tokens per record for adaptive thinking at low effort.
A 40-record Opus pilot (about US$0.40) would replace the guess with a measurement.

**Acceptance checks**
- [x] Parser follow-ups done; `PARSER_VERSION` 2; PMID 4430296 (in the JAHA pool) now has text from
  its English `<OtherAbstract>` (JAHA: 667 with abstract, 120 without; 279 distinct without in both).
- [x] Prompt template `packages/core/prompts/screen-v1.md`; tests check that neither review's title,
  journal, PMID, PMCID, DOI or id appears in the rendered prompt and that only abstract-stage rules do.
- [x] Pilot ran on both models through the Batch API; cache hits 59,163 tokens per model (37 of 38 requests).
- [x] 0 schema failures (no retries needed).
- [x] Budget guard refuses (cap set below the estimate; no run folder or batch created):
  ```
  $ SARC_MONTHLY_BUDGET_USD=0.05 pnpm sarc screen --review erj-2022 --model claude-sonnet-5-5 \
      --sample 40 --seed 20261212 --exclude-gold --pmids-file gold/pools/jaha-2021-hard-cases.pmids.txt
  selected 43: send 38, pass through 5 (no abstract)
  Estimate for 38 request(s) on claude-sonnet-5-5 (Batch API, prices checked 2026-12-12):
    input tokens per request: 2307 (of which shared prefix 1606)
    output tokens per request: 150 (default (no earlier run))
    cost with no cache hits: US$0.1162   with full cache hits: US$0.0613
  REFUSED: spent US$0.0000 this month + estimate US$0.1162 = US$0.1162 > cap US$0.0500 (SARC_MONTHLY_BUDGET_USD).
  (exit code 3)
  ```
  A cap set in the shell wins over `.env`, so it can be lowered per command.
- [x] `git ls-files`: no raw outputs, reasons or abstract text. Manifests hold numbers, hashes,
  settings, batch ids and (for runs of 100 records or fewer) the selected PMIDs; longest string 64 characters.
- [x] Projected full-run costs reported above.

**Unexpected / worth knowing**
- Full runs are cheaper than the Phase 1 guess (~US$7 per Sonnet run): about US$2.50 for both
  reviews, because the cached prefix (1,599 tokens of the ~2,300 per request) costs 5% of the input
  price on Sonnet and the answers are short.
- Haiku answered `include` for none of the 38 sent records and never scored above 45; Sonnet's top
  score was 68. Most of the sample is off-topic by design (gold removed), so this says little about
  recall, but it bears on decision 3.
- Reasons run to 30-35 words: one sentence, but long. Output is a small share of cost.
- Haiku took longer than Sonnet (337 s against 154 s). Batch timing varies; both are minutes, not hours.

**Owner decisions needed** (agent recommendations in brackets; the decisions are yours)
1. **Approve the prompt** `packages/core/prompts/screen-v1.md`, including: the review question is
   included (from `question:` in the YAML); full-text rules are left out; the user message has no
   PMID, DOI, authors or keywords.
2. **Avoiding overfitting.** [Freeze screen-v1 now. Any change is developed on a separate review
   (e.g. J Int Med Res 2025 or SVDLD 2020 from AGENTS.md), gets a new version number, and is rerun on
   both test reviews as a whole; never adjust from results on these two.]
3. **Score scale.** [Keep 0-100 for ranking: WSS@95 needs a fine ranking, and the pilot already uses
   a wide part of the range. Revisit only if full runs show heavy ties.]
4. **Full-run plan within US$50/month.** One option: Haiku x5 and Sonnet x5 on both reviews
   (~US$13 expected, US$28 ceiling), title-only side analysis on both models (~US$0.40), then a
   40-record Opus pilot (~US$0.40) to decide between Opus once on both reviews (~US$18-23) or on a
   sample. Hard cases run with each review's main runs.
5. **Thinking and effort.** [Keep thinking off for Haiku and Sonnet in the main runs (cheap, fast,
   and a short classification). An adaptive-thinking ablation on a sample could follow if budget allows.]


**Owner answers (2026-12-13, after the report):**
1. Prompt: **approved and frozen** as `screen-v1` for every run on these two reviews. Any change gets
   a new version, is developed on a separate review, and is rerun on both test reviews; never tuned
   from results on ERJ or JAHA.
2. Thinking: **off** for Haiku and Sonnet in the main runs; a 40-record thinking-on comparison per
   model is planned as a side test.
3. Full-run plan: **Haiku x5 and Sonnet x5** on both reviews, title-only side test on both models,
   then a **40-record Opus pilot** before deciding on Opus for all records or a sample.
4. Score scale: **keep 0-100**; revisit only if full runs show heavy ties.

## Review (Claude chat fills in)

Claude chat, 2026-12-13. **Accepted.**

Checked: commits 8439709 and bea330c; `prompts/screen-v1.md`; `prompt.ts`, `criteria.ts`, `budget.ts`;
committed manifests; `git ls-files`. Tests not rerun here (relying on the Report).

- **Prompt:** recall-first instructions, a "don't rely on knowledge of a particular paper" line
  (a guard against training-data recall), the record treated as material not instructions, and
  rule notes (`detail`) rendered with each rule. Only abstract-stage rules appear; PMID, DOI and
  authors are left out of the record. Good.
- **Cost check:** recomputed the Sonnet pilot from the token counts (Batch prices, cached prefix at
  5%, 1-hour cache write, 113 output tokens per request): about US$0.053, matching the manifest's
  US$0.0534. Haiku likewise. The projections are credible.
- **Hygiene:** manifests hold numbers, hashes, settings and batch ids only (longest string 64
  characters); nothing from `results/raw/` is tracked.

**Notes (no change now; the prompt is frozen):**
1. ERJ rule **E3** (duplicate publication) is tagged `abstract`, so it is in the frozen prompt, but it
   can't be judged from a single record. The "exclude only when the record clearly shows" instruction
   makes harm unlikely. In error analysis, check whether any exclusion cites E3; if a `screen-v2` is
   ever made, retag E3 as `full_text`.
2. The pilot screened the 3 hard cases with **ERJ's** criteria. They are JAHA studies, so the hard-case
   test proper must use **JAHA's** criteria (carried into brief 004).
3. The budget guard counts this repo's manifests only. When another project starts using the API with the
   same key, the Anthropic Console limit is the only shared cap; consider a shared spend record then.
4. Not verified here: the per-model request settings (thinking and effort options). The successful
   pilot runs are the evidence they work.
