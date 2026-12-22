# Decision log

One entry per decision, newest at the bottom. Every Claude Code session ends by appending what was
decided and why. Record the owner's decisions as the owner's; agents may propose but not decide.

Template:

```
## YYYY-MM-DD — <short title>
- **Decision:** what was chosen.
- **Why:** the reason.
- **Alternatives considered:** what was rejected, and why.
- **Decided by:** owner | proposed by agent, approved by owner
```

---

## 2026-11-26 — Test set: two reviews on the same question
- **Decision:** primary correct-answer sets are JAHA 2021 (PMID 34472360) and Eur Respir J 2022
  (PMID 34531273), both on corticosteroid/immunosuppressant therapy for cardiac sarcoidosis.
- **Why:** both open access, same question, so the two human teams' agreement can be compared with Claude's.
- **Alternatives considered:** diagnostic-accuracy reviews (mostly paywalled); J Int Med Res 2025 and
  SVDLD 2020 kept as later test sets.
- **Decided by:** owner

## 2026-11-26 — Method choices for the evaluation
- **Decision:** recall is the primary metric; precision reported as a lower bound; full-text-only
  criteria (SIGN quality) left out of the abstract prompt, with an ablation that adds them back;
  rebuilt searches use PubMed only, with coverage of included studies reported; at least one
  post-training-cutoff test set as a contamination check; the review is never named in the prompt.
- **Why:** included-study lists reflect full-text decisions; Embase isn't freely accessible; both
  primary reviews predate the models' training cutoff.
- **Alternatives considered:** treating all non-included records as true negatives (overstates errors).
- **Decided by:** proposed by agent, approved by owner

## 2026-11-26 — Stack
- **Decision:** TypeScript (strict), pnpm workspace, Node 24 (superseded: Node 26, see 2026-12-07), SST (latest; 4.17.2 at scaffold),
  AWS region ap-southeast-2.
- **Why:** owner's preferred language and package manager; SST keeps infrastructure in TypeScript
  without HashiCorp-licensed tooling.
- **Alternatives considered:** npm; OpenTofu (fine licence-wise, but HCL rather than TypeScript).
- **Decided by:** owner

## 2026-11-26 — Claude access and budget
- **Decision:** Anthropic API direct; US$50/month cap (Console limit + local budget guard).
  Haiku and Sonnet on full sets, Opus on a sample unless budget allows.
- **Why:** matches "a Claude API tool"; keeps cost predictable.
- **Alternatives considered:** Amazon Bedrock; higher caps (US$150, US$300).
- **Decided by:** owner

## 2026-11-26 — Repo visibility and timeline
- **Decision:** private GitHub repo now, public at submission after a history review. Application
  due in 2–4 weeks.
- **Why:** a history review before going public catches anything that shouldn't be there.
- **Alternatives considered:** public from the start; private only.
- **Decided by:** owner

## 2026-11-26 — Later test sets
- **Decision:** after cardiac sarcoidosis, evaluate on pulmonary sarcoidosis reviews and
  mimics-focused reviews.
- **Decided by:** owner

## 2026-12-01 — Working method
- **Decision:** Claude Code on the owner's Mac for building, in short sessions, one per task; planning
  and paper reading can happen in Claude chat. `AGENTS.md` holds standing instructions; this log
  is the handoff between sessions.
- **Why:** long sessions lose detail as context fills.
- **Decided by:** owner

## 2026-12-01 — Plain-language descriptions
- **Decision:** README, package description and AGENTS.md describe the tool in plain English
  (goal, screening, the tool, the test, why it matters), with technical terms defined on first use
  and a "Words used here" glossary. All people-facing text follows this style.
- **Why:** the original one-line description was hard to follow for non-specialists.
- **Decided by:** owner

## 2026-12-01 — Mimics as a core theme
- **Decision:** the fact that sarcoidosis mimics, and is mimicked by, many other conditions is a
  core theme of the project. README gets a prominent "great mimic" section; search combines
  sarcoidosis and mimic terms; screening output records which mimic a study concerns; mimics-focused
  reviews are part of later evaluation. README opening edited by owner; agent tidied wording.
- **Why:** sarcoidosis is diagnosed partly by excluding alternatives, so relevant research is spread
  across literature filed under other conditions' names.
- **Decided by:** owner

## 2026-12-05 — Replace SST with OpenTofu
- **Decision:** infrastructure moves from SST to OpenTofu (1.13.x), with state in a versioned, encrypted
  S3 bucket using S3-native locking. Nothing had been deployed with SST.
- **Why:** SST has been in maintenance mode since its team moved to OpenCode (one release since July
  2026, hundreds of open issues). OpenTofu is Linux Foundation-governed, MPL-licensed and was on the
  original shortlist.
- **Alternatives considered:** AWS CDK (TypeScript, AWS-maintained); Pulumi (TypeScript, closest to SST).
- **Decided by:** owner

## 2026-12-07 — Node 26
- **Decision:** move both projects to Node 26 (`.nvmrc`, `engines >=26`, `@types/node@26`). pnpm comes
  from Corepack (installed separately, since Node 25+ no longer bundles it), pinned by `packageManager`.
  Old global pnpm 8 removed from the owner's machine.
- **Why:** Node 26 has been Active LTS since 28 Oct 2026 (supported to Apr 2029); a mixed pnpm 8/12
  setup broke installs.
- **Decided by:** owner

## 2026-12-07 — Phase 1: criteria and correct-answer lists (draft)
- **Done:** `criteria/jaha-2021.yaml`, `criteria/erj-2022.yaml` (paraphrased rules, each tagged
  abstract-stage or full-text-only; search details; PRISMA counts), `gold/jaha-2021.csv` (34 studies),
  `gold/erj-2022.csv` (21 studies), `gold/overlap.md`. All 40 distinct PMIDs verified against PubMed;
  every included study is in PubMed. PRISMA counts and totals reconcile with the papers.
- **Pending:** both search strategies are only in supplement PDFs (JAHA Table S1, Ovid syntax; ERJ
  supplement 1). Owner to download them into `data/sources/` (git-ignored).
- **Decisions needed (owner):** shared-scope definition and agreement measure for the two-team
  comparison (see `gold/overlap.md`); how to translate JAHA's Ovid search to PubMed.
- **Decided by:** extraction by agent; owner to review and approve

## 2026-12-07 — Phase 1: rebuilt PubMed searches
- **Done:** `criteria/search/erj-2022.pubmed.txt` (authors' PubMed string, unchanged) and
  `criteria/search/jaha-2021.pubmed.txt` (agent's translation of the Ovid MEDLINE strategy; mapping in
  `scripts/translate_jaha.py`). Run on PubMed 2026-12-07: ERJ 1,421 records, 21/21 included found;
  JAHA 787 records, 31/34 found. The 3 misses have no treatment terms anywhere in their PubMed
  records (see `gold/search-coverage.md`). Supplement PDFs and extracted text stay in `data/sources/`.
- **Decisions needed (owner):** evaluation pool per review; handling of the 3 unfindable JAHA studies;
  whether the search strings stay committed (listed in `gold/search-coverage.md`).
- **Decided by:** work by agent; owner to review

## 2026-12-12 — Phase 1 decisions
- **Shared scope for the two-team comparison:** in PubMed by 30 Jun 2019 and not a TNF-alpha
  inhibitor study (33 studies, 15 shared, overlap 0.45).
  - *Why:* reproducible from PubMed dates; removes studies ERJ could never have included.
  - *Alternatives:* also apply ERJ's 1-year follow-up rule (more work; can be added later); no restriction (misleading).
- **Agreement measure:** overlap of included lists and counts as the headline; Cohen's kappa over the
  rebuilt pool as a secondary, approximate figure with a caveat.
  - *Alternatives:* overlap only; kappa only.
- **Test pool:** each review on its own rebuilt search (ERJ 1,421; JAHA 787).
  - *Why:* closest to what each team screened; two independent test sets; ~US$7 per Sonnet run
    fits 3-5 repeats in the US$50/month cap.
  - *Alternative:* combined 1,578-record pool (~40% more cost, not comparable with the papers).
- **3 unfindable JAHA studies:** outside the recall denominator, named in the main results, and
  screened separately as a hard-case test.
  - *Why:* recall should measure the screener, not PubMed indexing; keeps WSS@95 computable for JAHA.
  - *Alternatives:* no side test; count as misses (caps JAHA recall at 91%).
- **Search strings:** both committed with credit; licence check added to the pre-publication checklist.
  - *Alternatives:* keep ERJ's string local with an extraction script; keep both local.
- **Decided by:** owner (options and trade-offs proposed by agent)

## 2026-12-12 — Phase 2: PubMed client, cache and fetch command (brief 001)
- **Done:** `packages/sources` (esearch by POST with paging, efetch in batches of 200, rate limit and
  retries, XML parser, SQLite cache in `data/cache/`) and `pnpm sarc fetch`. Record sets fetched:
  ERJ 1,421 (21/21 included), JAHA 787 (31/34; same 3 missing), hard cases 3 (all have abstracts).
  Counts match 2026-12-07. Committed: `gold/pools/*.pmids.txt`, `results/fetch/*.json` (facts only).
- **Implementation choices (agent):** fast-xml-parser, with titles and abstract sections read raw so
  inline markup keeps word order; abstracts stored as `LABEL: text` paragraphs plus a sections array;
  only the main `<Abstract>` is read. esearch always reruns (cheap, keeps counts current); only efetch
  is cached. Cached records carry a parser version and are refetched when it changes. Searches above
  PubMed's 10,000-record esearch limit fail with a message rather than silently truncating.
  - *Alternatives:* regex XML parsing (fragile); caching esearch results (would hide count changes);
    splitting large searches by date automatically (not needed yet).
- **Found:** 280 distinct records have no abstract (ERJ 242, JAHA 121), mostly case reports, letters
  and non-English papers; one included study (Takaya 2014, PMID 25062558) is among them.
- **Decisions needed (owner):** confirm no-abstract records pass through as "include"; whether to
  read an English `<OtherAbstract>` when there is no main abstract (1 record). See brief 001 Report.
- **Decided by:** implementation by agent; owner decisions pending

## 2026-12-12 — Records with no abstract; English OtherAbstract
- **Decision:** records with no abstract (ERJ 242, JAHA 121; 280 distinct) pass through as "include"
  with no Claude call, and are also screened on title and metadata (publication type, MeSH,
  language) as a separate side analysis. When a record has no main abstract but has an English
  `<OtherAbstract>`, the parser uses it (Phase 3 change; affects 1 record today).
  - *Why:* protects recall (Takaya 2014, PMID 25062558, an included study in both reviews, has no
    abstract); the side analysis shows what a title-only screen would have done at small cost.
  - *Alternatives:* pass through only (no evidence on title-only screening); screen them on title
    and metadata in the main run (risks missing Takaya 2014 in both reviews); main abstract only.
- **Decided by:** owner (options and recommendation proposed by agent)

## 2026-12-12 — Phase 3: screener, cost guard and pilot (brief 002)
- **Done:** parser follow-ups (English `<OtherAbstract>` fallback, no double-decoding, one-pass
  entity decoder, `PARSER_VERSION` 2); pinned pools protected from silent rewrites (`--update-pool`)
  and refreshable by PMID (`fetch --pool`); `packages/core` (prompt builder, output schema, Message
  Batches runner with resume and one retry, recall-first decisions, pricing, estimate, budget guard);
  `sarc screen`. Pilot on 43 records (40 non-gold ERJ + 3 hard cases), Haiku and Sonnet: 0 schema
  failures, cache hits on 37 of 38 requests, US$0.003 and US$0.053.
- **Implementation choices (agent; owner to confirm via brief 002 decisions):** prompt template
  `screen-v1.md` includes the review question and abstract-stage rules only; user message omits
  PMID, DOI, authors and keywords; `reason` first in the output schema; 1-hour cache TTL for batches;
  thinking off for Haiku (`disabled`) and Sonnet (`between_tools`), adaptive at low effort for Opus;
  the budget guard uses the no-cache estimate (a ceiling) and UTC months.
  - *Alternatives:* tool-use schema instead of `output_config.format`; 5-minute cache; thinking on
    for all models (more cost, unmeasured benefit).
- **Projected cost, both reviews, one run:** Haiku ~US$0.14, Sonnet ~US$2.53, Opus ~US$18-23 (Opus
  output assumed, not measured).
- **Decisions needed (owner):** approve the prompt; how to change it without overfitting; score
  scale; full-run plan and spend; thinking/effort settings. See brief 002 Report.
- **Decided by:** implementation by agent; owner decisions pending

## 2026-12-13 — Screening prompt, settings, run plan and score scale
- **Decision:** (1) `packages/core/prompts/screen-v1.md` approved and frozen for every run on the ERJ
  and JAHA reviews; changes get a new version, are developed on a separate review, and are rerun on
  both test reviews, never tuned from ERJ/JAHA results. (2) Thinking off for Haiku and Sonnet in the
  main runs; a 40-record thinking-on comparison per model as a side test. (3) Full runs: Haiku x5 and
  Sonnet x5 on both reviews (~US$13 expected, US$28 ceiling), title-only side test on both models,
  then a 40-record Opus pilot before choosing Opus on all records or a sample. (4) `inclusion_score`
  stays 0-100.
  - *Why:* a frozen prompt keeps the evaluation honest; thinking off is cheapest for a short
    classification and is what the pilot measured; the plan fits US$50/month at the ceilings; a fine
    score scale is needed for WSS@95.
  - *Alternatives:* edit the prompt first; thinking on for all models; three repeats plus Opus on all
    records; a coarser 1-5 score.
- **Decided by:** owner (options and recommendations proposed by agent)

## 2026-12-13 — Phase 4: metrics and `sarc score` (brief 003)
- **Done:** PubMed entry date (`entrezDate`, `PARSER_VERSION` 3; not sent to Claude); `packages/eval`
  (Wilson intervals, recall, precision lower bound, work saved, WSS@95 with worst/best ties,
  consistency with Fleiss' kappa, majority vote, shared-scope agreement, error-analysis exports,
  generated `SUMMARY.md`); `sarc score --run | --runs | --humans`. `--humans` reproduces 33 / 15 /
  0.45 (approximate kappa 0.619 over 1,502 records). Pilots score with recall undefined (no gold in
  the sample). No Claude API calls.
- **Implementation choices (agent; owner to confirm via brief 003 decisions):**
  - Metrics use only a run's records in the review's pinned pool.
  - WSS@95: unscored records (pass-through, failed) are read first; the target is ceil(0.95 x gold);
    ties are reported worst and best.
  - "Excluding pass-through" removes those records.
  - Majority vote: a tie counts as include; the ranking score is the mean of the runs' scores.
  - The human kappa set is both pools plus the hard cases and gold PMIDs, in the shared scope.
  - Claude-vs-team uses Claude's screened-in records as its list.
  - The false-positive export is a sample of 40, seed 20261213.
  - *Alternatives:* random tie order (averaged), or treating pass-through as exclusions for the
    "without" figures; median score for the vote ranking.
- **Decisions needed (owner):** WSS@95 conventions; headline for repeated runs (mean, vote or both);
  error categories. See brief 003 Report.
- **Decided by:** implementation by agent; owner decisions pending

## 2026-12-13 — WSS@95 conventions, repeated-run headline, error categories
- **Decision:** (1) WSS@95 conventions confirmed: no-abstract and failed records are read first; the
  target is ceil(0.95 x gold); ties are reported worst and best case, and headline tables use the
  worst case. (2) For repeated runs, the headline is the mean over runs with min-max; the majority
  vote is reported as a secondary figure. (3) Error categories kept: abstract lacks detail; criteria
  ambiguous; study design mislabelled; mixed population; not in English; model error; reviewer
  judgement; other.
  - *Why:* the worst case does not depend on how tied scores happen to be ordered; the mean shows
    what a single run gives, which is how the tool would usually be used.
  - *Alternatives:* best and worst both as headline, or random tie order; majority vote or both as
    the repeated-run headline; an edited category list.
- **Decided by:** owner (options and recommendations proposed by agent)

## 2026-12-13 — Phase 5: full runs and scores (brief 004)
- **Done:** 35 runs through the Message Batches API with the frozen `screen-v1` prompt:
  - Haiku x5 and Sonnet x5 on ERJ (1,421 records) and JAHA (787);
  - JAHA's rules on the 3 hard cases, x5 per model;
  - title-only runs on the no-abstract records (ERJ 242, JAHA 120) per model;
  - a 40-record Opus pilot (seed 20261213).

  0 schema failures in 19,319 requests. Spend US$14.07 (estimate US$14.06, committed before the
  runs); month total US$14.13. Scored with `sarc score`. The repeated-runs figures match an
  independent hand count (`scripts/check_consistency.py`) for all six review x model sets. Prompt,
  criteria and pools unchanged.
- **Implementation choices (agent):**
  - `sarc screen --pool` for the hard-case test.
  - The budget guard counts runs still in flight, and runs start one at a time, so batches could run
    side by side in waves without the guard being bypassed.
  - Scoring uses each run's own pool.
  - Cost per 1,000 divides by records that got a decision.
  - `SUMMARY.md` leads with the mean over runs.
  - *Alternative:* fully sequential runs (several hours longer, mostly because of the 45-minute
    Sonnet ERJ batches).
- **Decisions needed (owner):** Opus (measured about US$4.75 per run on both reviews); which 40
  records for the thinking-on side test; confirm the three brief 003 agent choices; error
  categorisation. See brief 004 Report.
- **Decided by:** runs as approved by the owner (2026-12-13 plan); implementation by agent; owner
  decisions pending

## 2026-12-14 — Opus, thinking-on test, brief 003 choices, error categorisation timing
- **Decision:**
  1. Opus 5.5 runs once on both full reviews (about US$4.75 expected, US$10.23 ceiling).
  2. The thinking-on side test uses, per model, the records where the five thinking-off runs
     disagreed, sampled to 40 with a fixed seed and topped up at random.
  3. The brief 003 agent choices are confirmed: "excluding pass-through" removes those records; the
     approximate human kappa uses both pools plus the hard cases and all gold PMIDs (1,502 records);
     a tied majority vote counts as include.
  4. Error categorisation is deferred until the Opus and thinking-on runs are done, then the owner
     does it in one pass.
  - *Why:* one Opus run adds the comparator model to the main tables within the monthly cap; the
    records where runs disagree are where thinking could change a decision (recall is already 21/21
    and 31/31 with thinking off); one categorisation pass covers every model.
  - *Alternatives:* Opus x5, on a sample, or not at all; all gold plus a random fill, or no thinking
    test; changing the brief 003 choices; categorising now, or an agent draft for review.
- **Decided by:** owner (options and recommendations proposed by agent)

## 2026-12-14 — Contamination check: two post-cutoff reviews
- **Decision:** test the frozen screener on two reviews published after the models' June 2026
  reliable knowledge cutoff (no training-data cutoff is published for the 5.5 models):
  - *Sarcoid hypophysitis*, Pituitary, online 2026-08-20, PMID 42622961, PMC13493403, CC BY 4.0;
    166 studies (mostly case reports); PubMed, Embase, Scopus to 2025-01-22 plus reference lists.
  - *Cutaneous sarcoidosis treatment*, Acta Derm Venereol, online 2026-09-08, PMID 42708647,
    PMC13551569, CC BY-NC 4.0; 6 double-blind placebo-controlled RCTs; PubMed, Cochrane Library,
    ClinicalTrials.gov to January 2025.
  - Prepared the same way as Phase 1 (criteria, included lists, rebuilt PubMed search, pinned pool);
    screening runs planned for January (new monthly budget).
  - *Why:* both reviews' inclusion decisions post-date the cutoff; hypophysitis gives statistical
    power, cutaneous mirrors the main (treatment) task. No suitable post-cutoff cardiac review exists
    (the only one, PET for checkpoint-inhibitor myocarditis, Dec 2026, includes 3 studies).
  - *Caveats for the write-up:* the included studies themselves pre-date the cutoff (only the review
    decisions are new); a margin of 2-3 months after the cutoff is the best available.
  - *Alternatives:* hypophysitis only; cutaneous only; wait for a cardiac review.
- **Decided by:** owner (candidates found and options proposed by agent)

## 2026-12-14 — Brief 005: Opus on both reviews, thinking-on side test
- **Decision:** ran Opus once on each full review and the thinking-on side test as briefed; added
  `sarc thinking-test` (pins the records: in/out flips across the five thinking-off runs, 40 per model,
  split by candidate counts with largest remainder, random top-up when fewer, seed 20261214) and
  `sarc score --thinking-test <model>`; moved Claude-vs-team agreement into its own SUMMARY section
  with a non-comparability line; added a section for single full-review runs (Opus).
  - Thinking on = `thinking: {type: "adaptive"}`, effort and everything else as the main runs;
    `max_tokens` 8,192 (the tool's rule whenever thinking is on).
  - In the combined (both reviews) thinking figures, a PMID selected for both reviews counts once per
    review, since it was screened under each review's rules.
  - Spend US$4.98 (estimate 5.81, ceiling 11.56); month to date US$19.11.
  - *Why:* owner decisions of 2026-12-14 (brief 004 answers).
  - *Alternatives:* 3-way "same decision" for candidates (brief cites the flip counts, so flips);
    a separate summary file for the thinking test (kept in SUMMARY.md as the brief asks).
  - Open for the owner (brief 005 Report): a thinking-off control for the thinking test (Sonnet did
    no thinking with thinking on); keep or drop Claude-vs-team; error categorisation files.
- **Decided by:** owner (runs and scope); agent (implementation details above)

## 2026-12-14 — Contamination-check reviews prepared (draft)
- **Done (agent, in Claude chat):** `criteria/cutaneous-2026.yaml`, `criteria/hypophysitis-2026.yaml`,
  `criteria/search/{cutaneous,hypophysitis}-2026.pubmed.txt`, `gold/cutaneous-2026.csv` (6 RCTs),
  `gold/hypophysitis-2026.csv` (166 studies; 108 in PubMed), `gold/search-coverage-2026.md`.
  Rebuilt searches on 2026-12-14: hypophysitis 399 records (exactly the review's reported PubMed count),
  102 of 108 in-PubMed included studies found; cutaneous 15 records with the review's filters, 68
  without, 6 of 6 found either way.
- **Found:** 55 of the 57 PMIDs in the hypophysitis supplement are wrong (unrelated papers); all PMIDs
  were matched independently and non-exact matches checked by hand. Details in `gold/search-coverage-2026.md`.
- **Decisions needed (owner):** cutaneous pool (filtered 15 or unfiltered 68); hypophysitis recall
  denominator (102 in pool; 6 out-of-pool as hard cases); review the two criteria files.
- **Decided by:** extraction by agent; owner to review and approve

## 2026-12-14 — Owner answers to brief 005
- **Decision:**
  - Thinking-on test: add a control in a later brief (five fresh thinking-off runs per model on the
    same 80 records, about US$0.35), because the records were chosen for disagreement and Sonnet did
    no thinking with thinking on.
  - Claude-vs-team agreement stays in the write-up in its own section, with the caveat that it
    compares first-screen with full-text decisions.
  - Error categorisation: owner categorises all 9 export files (3 FN rows, 247 FP rows).
  - *Alternatives:* report the thinking test as is, or drop it; drop Claude-vs-team; a smaller FP set,
    or agent-drafted categories for owner review.
- **Decided by:** owner (options and recommendations proposed by agent)

## 2026-12-15 — Contamination-check pools
- **Decision:** cutaneous review evaluated on its PubMed string **without** the review's filters
  (68 records, 6 included); hypophysitis recall measured against the **102** included studies in its
  rebuilt pool, with the 6 out-of-pool PubMed studies screened as hard cases.
  - *Why:* the filtered cutaneous pool (15 records) is too small to say anything about work saved;
    the hypophysitis rule matches the approach used for JAHA.
  - *Alternatives:* filtered pool of 15; count the 6 out-of-pool hypophysitis studies in recall.
- **Decided by:** owner (options and recommendations proposed by agent)

## 2026-12-19 — Error categorisation method
- **Decision:** the 250 error rows are categorised row by row in a Claude Sheet. Claude chat proposes a
  category with its evidence (the review rule, the abstract read from the local PubMed cache, a
  confidence level); the owner accepts or changes each one. The 142 no-abstract pass-through rows
  were labelled "abstract lacks detail" in one decision. Categories go back into the 9 CSVs in
  `results/error-analysis/` when the walk-through is finished.
  - *Why:* the owner is not a trained systematic reviewer and wanted each row explained against the
    review's rules rather than judged cold.
  - *Write-up wording:* "categories proposed by Claude, checked and decided by the owner". Note the
    bias risk: Claude is judging Claude's errors, so suggestions may lean towards excusing the model.
  - *Alternatives:* owner categorises alone (brief 005 answer); agent-only categories.
  - *Done 2026-12-19:* all 250 rows decided; categories and short notes (own words, no abstract
    text) written into the 9 per-run CSVs (new `note` column) and into
    `results/error-analysis/categories-2026-12-19.csv`. Caution: `sarc score` rewrites the per-run
    CSVs, so re-scoring those 9 runs would blank the categories; the combined file is the master
    until `score` is changed to keep existing categories.
- **Decided by:** owner (method proposed by agent)

## 2026-12-19 — Pending criteria wording change: language rule (apply after brief 007)
- **Decision:** spell out the English-language rule in both criteria files. Five wrong keeps so far
  were non-English papers with an English abstract (French, German, Russian), four of them JAHA.
  - Proposed `detail` for I1 in `criteria/jaha-2021.yaml`: "The paper itself must be in English, or
    an English translation of the whole paper must exist. An English abstract on a paper in another
    language does not count. PubMed marks such records 'English Abstract' and gives the paper's
    language; exclude when the record shows the paper is not in English."
  - Proposed `detail` for I1 in `criteria/erj-2022.yaml`: the same, without the translation clause.
  - Check while applying: that the screening prompt shows each record's language field.
- **Timing:** not applied yet. Brief 007 needs the frozen inputs unchanged (same rules as the brief
  004 runs), so this goes in after 007, bundled with any other wording fixes from the error
  categorisation, as a new criteria version re-run on both reviews.
- **Decided by:** owner (proposed by agent)

## 2026-12-19 — Brief 008: `score` keeps the owner's error categories
- **Decision:** `sarc score` carries `category` and `note` over when it rewrites an error export, from the
  existing per-run file and then from `results/error-analysis/categories-*.csv` (the master; later files
  win). `SUMMARY.md` gains an "Error categories" table. This removes the caution in the "Error
  categorisation method" entry above: re-scoring no longer blanks categories.
  - *Why:* the owner's 250 decisions must survive re-scoring, and be rebuildable from one file.
  - *Implementation choices (agent):* a blank never erases a value; an unknown category stops the
    command; categorised rows that leave an export, and values the master replaces, are logged with the
    run and PMIDs; the summary counts from the per-run exports.
  - *Alternatives:* counting straight from the master (the table could then disagree with the exports);
    keeping rows that left the sample in the export (it would no longer be the stated random sample).
  - *Checked:* the 9 categorised exports are byte-identical after re-scoring; totals match the master;
    all other exports re-scored for the new `note` column, with no metric changed. No API calls.
  - Open for the owner: whether to also show counts by distinct study (188 PMIDs).
- **Decided by:** requirements by the brief (Claude chat, for the owner); implementation by agent

## 2026-12-19 — Error categories also counted by distinct study
- **Decision:** the "Error categories" table in `SUMMARY.md` shows distinct studies as well as rows
  (250 rows, 188 studies: 2 FN, 186 FP). Closes the open question in the brief 008 entry above.
  - *Why:* the same study can appear in several runs' exports, so row counts alone count it repeatedly.
  - *Implementation (agent):* a study given different categories in different runs would count once under
    each; none is at present.
  - *Alternatives:* rows only.
- **Decided by:** owner (option proposed by the brief)

## 2026-12-19 — Brief 007: control for the thinking-on side test
- **Decision:** ran the owner's control (five fresh thinking-off runs per model on the same 80 records;
  20 runs, 0 failures, US$0.324; December to date US$19.43). `sarc score --thinking-test` and
  `SUMMARY.md` now compare three arms: (a) original off, (b) fresh off, (c) on.
  - *Why:* owner decision of 2026-12-14 (brief 005 answers): the records were chosen because the
    original runs disagreed on them.
  - *Implementation choices (agent):* (a) vs (c) stays in the summary beside (b) vs (c), labelled as
    mixing the setting with the selection; scoring stops if the arms' inputs or settings do not match;
    `SUMMARY.md` gives each arm's run dates.
  - *Alternatives:* dropping (a) vs (c); a separate score mode for the control.
  - *Found:* Sonnet's fresh runs screened in more than its original ones (majority vote 22 against 13
    of 40) with identical inputs and settings; cause not known. (b) ran six days after (a) and (c).
  - Frozen inputs unchanged. The pending language-rule change is no longer blocked by 007, unless the
    owner wants the rerun below first (it needs the same frozen inputs).
  - Open for the owner (brief 007 Report): whether and how (b) vs (c) goes in the write-up; a setting
    that forces Sonnet to reason; rerunning (b) and (c) side by side (about US$0.65).
- **Decided by:** owner (runs and scope); agent (implementation details above)

## 2026-12-19 — Brief 007 follow-up: both thinking arms rerun side by side
- **Decision:** reran thinking off (d) and thinking on (e), five runs each per set, submitted alternately
  on the same 80 records (40 runs, 0 failures, US$0.652; December to date US$20.08). (d) vs (e) is now
  the comparison that isolates the setting; (a), (b) and (c) stay in `SUMMARY.md`.
  - *Why:* the first control (b) ran six days after the thinking-on runs (c), and Sonnet's fresh runs
    differed from its original ones with identical inputs.
  - *Fixed before the runs (65b4b40):* which comparison counts, and no further reruns under this brief.
  - *Alternatives:* reporting (b) vs (c) with a date caveat; pooling (b) with (d) and (c) with (e).
  - *Implementation (agent):* scoring takes the ten runs per setting in time order, the first five as
    (b) or (c) and the last five as the pair; any other number of runs stops it.
  - Frozen inputs unchanged; nothing in brief 007 now blocks the pending language-rule change.
  - Open for the owner: whether and how (d) vs (e) goes in the write-up; a setting that forces Sonnet to
    reason.
- **Decided by:** owner (the rerun); proposed by agent (design)

## 2026-12-19 — Language rule spelled out: criteria version 2 for both reviews
- **Decision:** applied the pending wording (entry "Pending criteria wording change" above) word for word
  as the `detail` of I1 in `criteria/jaha-2021.yaml` and `criteria/erj-2022.yaml`. Both files now carry
  `version: 2` and a short change list. Prompt template `screen-v1`, the other rules and the output
  schema are unchanged; each system prompt gains exactly one line. No runs made: every result so far is
  from version 1 (the criteria sha256 in each manifest tells them apart).
  - *Checked first (local records, no API calls):* the prompt shows each record's language and
    publication types, as the pending entry asked. No included study of either review is non-English, so
    the rule itself rules out none of them. Non-English records with an abstract: 200 (ERJ) and 121 (JAHA);
    version 1 runs kept, per run:

    | Model | ERJ, of 200 | JAHA, of 121 |
    |---|---|---|
    | Haiku (5 runs) | 14-18 | 17-22 |
    | Sonnet (5 runs) | 1-4 | 11-12 |
    | Opus (1 run) | 0 | 2 |

  - *Found:* PubMed does not mark all of these 'English Abstract' (151 of 200 ERJ, 92 of 121 JAHA are
    marked). The language line is there for all of them; wording kept as decided.
  - *Nothing else bundled:* no other wording fix is recorded from the error categorisation.
  - *Caveat for the write-up:* the change came from reading errors on these same two reviews, while the
    2026-12-13 decision says changes are never tuned from ERJ/JAHA results. Version 2 scores on them are
    therefore not an independent test.
  - *Before version 2 is scored:* `score --thinking-test` expects exactly five full-pool thinking-off
    runs per model and review, and `SUMMARY.md` does not label criteria versions; both need a change.
  - *Rerun estimate (`--estimate`; expected / ceiling, both reviews):* Haiku x5 US$0.68 / 1.36; Sonnet x5
    US$12.54 / 26.89; Opus x1 US$4.77 / 10.52. December to date US$20.08, cap US$50.
  - Open for the owner: when to rerun and with which models; which version is the headline.
- **Decided by:** owner (wording and timing); applied by agent

## 2026-12-19 — Criteria version 2: Haiku and Sonnet rerun on both reviews
- **Decision:** reran the full-review runs with criteria version 2 (language rule): Haiku x5 and Sonnet x5
  on ERJ (1,421 records) and JAHA (787), settings as in brief 004. 20 runs, 0 failures, 0 retries,
  US$12.81 (estimate 13.22, ceiling 28.25); December to date US$32.89 of the US$50 cap. Opus, the hard
  cases and the title-only test were not rerun, so their results are still version 1.
- **Numbers** (means over 5 runs; version 1 -> version 2; full tables in `SUMMARY.md`):

  | Review | Model | Recall, every run | Records kept | Precision, lower bound | Work saved at decisions | WSS@95 worst | Non-English records kept, per run | Records that flip |
  |---|---|---|---|---|---|---|---|---|
  | ERJ | Haiku | 21/21 -> 21/21 | 434.6 -> 412.4 | 4.8% -> 5.1% | 69.4% -> 71.0% | 74.9% -> 75.1% | 14-18 -> 0-2 of 200 | 144 -> 128 |
  | ERJ | Sonnet | 21/21 -> 21/21 | 374.6 -> 372.6 | 5.6% -> 5.6% | 73.6% -> 73.8% | 75.5% -> 75.4% | 1-4 -> 0 of 200 | 25 -> 22 |
  | JAHA | Haiku | 31/31 -> 31/31 | 254.6 -> 238.0 | 12.2% -> 13.0% | 67.6% -> 69.8% | 71.3% -> 71.3% | 17-22 -> 2-7 of 121 | 64 -> 54 |
  | JAHA | Sonnet | 31/31 -> 31/31 | 230.0 -> 219.4 | 13.5% -> 14.1% | 70.8% -> 72.1% | 73.0% -> 73.0% | 11-12 -> 0 of 121 | 12 -> 6 |

  - Majority vote: no included study lost. Non-English records moved only from in to out (ERJ: Haiku 14,
    Sonnet 2; JAHA: Haiku 17, Sonnet 11). English records moved both ways (in to out / out to in: ERJ
    Haiku 21 / 17, Sonnet 7 / 11; JAHA Haiku 10 / 7, Sonnet 3 / 4); part of any total change is
    therefore not from the language rule.
  - Haiku's majority vote on JAHA still keeps 3 non-English records (19382639, 8544384, 9138764).
  - The caveat in the entry above stands: version 2 was prompted by errors on these same reviews.
- **Scoring changes (agent):** `criteria/versions.json` lists each criteria version's sha256, and
  `SUMMARY.md` shows the version in every results table; the hard-case table no longer pools versions; the
  thinking test stays on version 1 runs. A test fails if a criteria file changes without being listed.
- **Checks:** recall, records kept, flips, precision and work saved recomputed from the raw decisions by a
  separate script; all match. The owner's error categories and all version 1 figures are unchanged.
- **Open for the owner:** which version is the headline; whether to rerun Opus (and the hard cases and
  title-only test) with version 2; whether to categorise the version 2 error exports (`category` empty).
- **Decided by:** owner (the rerun and its models); scoring changes by agent

## 2026-12-21 — Owner answers to brief 007 and the version 2 questions
- **Decision:**
  - Thinking test in the write-up: a short, clearly labelled side test. Haiku: thinking on makes repeat
    runs agree much more often, replicated in (b) vs (c) and (d) vs (e); no replicated effect on records
    kept. Sonnet: stated plainly that it produced no thinking in 400 thinking-on requests, so it is not
    a test of Sonnet thinking. Limits: 40 contested records per model, no included studies among them
    (nothing about recall or work saved); arm (a) left out of comparisons.
  - No forced-reasoning test for Sonnet now. If done later, use criteria version 1 so it compares with
    arms (d) and (e).
  - Headline: criteria **version 1** (fixed before any results). Version 2 reported in one paragraph as
    "after error analysis, not an independent test".
  - No version 2 reruns of Opus, the hard cases or the title-only test; their tables stay labelled v1.
  - No owner categorisation of the version 2 error exports (new random FP sample); a scripted check of
    the "not in English" rows can be done later.
  - Cutaneous review (brief 006): its language rule gets the same spelled-out detail before any run, so
    the contamination check tests the wording independently. Hypophysitis has no language restriction.
  - *Alternatives:* leave the thinking test out; version 2 as headline; Opus rerun (US$4.77-10.52).
- **Decided by:** owner (options and recommendations proposed by agent)

## 2026-12-21 — README results and pre-publication checks
- **Done:** `README.md` has the criteria version 1 results in place of "Status", moved up to follow "What
  is measured", with short sections on the hard cases, expert agreement, error categories and version 2,
  steps to reproduce the results, and marked gaps for the owner's conclusions. No Claude API calls.
- **Implementation choices (agent):** `scripts/check_readme.py` recomputes every number from
  `results/metrics/*.json`, the error exports and the run manifests, and checks `SUMMARY.md` agrees. The
  steps to reproduce find the version 1 criteria by commit message, not commit id.
- **Checks:** no tracked file holds an abstract, a model reason or raw output (every committed version was
  compared with the local cache and raw decisions; only criteria wording and paper titles overlap). No
  secrets found.
- **Found:** `EVALUATION.md` rounds two costs up twice: Sonnet on JAHA is US$1.08 per 1,000 records (not
  1.09) and Opus on ERJ US$2.11 (not 2.12). Left for the owner to change.
- **Licences (read on PMC, 2026-12-21):** JAHA 2021 is CC BY-NC-ND 4.0; ERJ 2022 is CC BY-NC 4.0.
- **Open for the owner:** a licence for this repo (it has none).
- **Decided by:** scope set by Claude chat for the owner; implementation by agent

## 2026-12-21 — Repository prepared for publishing
- **Decision:** the ERJ 2022 search string stays (CC BY-NC 4.0, credited). The JAHA 2021 string and its
  translation script are left out, because the paper's licence (CC BY-NC-ND 4.0) does not allow adapted
  versions to be shared. The record list stays, so results can be reproduced.
  `criteria/search/README.md` explains this.
  - *Why:* whether a search strategy is protected at all is unsettled, so the cautious choice was taken.
  - *Alternatives:* keeping both with licence notes. Replaces "both committed with credit" (2026-12-12).
- **Decision:** the history was rebuilt without those two files and without some notes not meant for
  publication, and pushed to a new repository. Commit ids changed; those quoted in the docs were updated.
  No result, prompt, criteria or gold file changed.
- **Decided by:** owner (options proposed by agent)

## 2026-12-23 — Conclusions, licence and going public
- **Decision:** the owner added the conclusions, limits and next steps to `README.md` and `EVALUATION.md`,
  chose the MIT License for the project's own work (source-paper material keeps its own licence), and
  asked for the repository to be made public.
  - *Checked first (agent):* files and full history rescanned for private details, secrets, abstracts and
    model reasons, with none found; README numbers match the metrics files; tests pass.
- **Decided by:** owner
