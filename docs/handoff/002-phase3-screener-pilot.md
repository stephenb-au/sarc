# 002 — Phase 3: the screener, cost guard and a small pilot run
Status: ready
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

_What was built, commands run, pilot numbers, acceptance check results, anything unexpected,
decisions needed._

## Review (Claude chat fills in)

_Pending._
