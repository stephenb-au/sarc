# AGENTS.md — sarc

Instructions for AI coding agents (Claude Code and others) working in this repository.
This repo will be **public**. Everything in it must be safe to publish.

## What this project is

**In plain terms:** an AI helper that reads medical research summaries (abstracts) and sorts out
which ones belong in a systematic review, using that review's rules (inclusion criteria). It is
tested on searches that human experts have already sorted by hand, to show whether it catches
almost every study they kept (recall, the most important number) and how much reading it saves.
It starts with cardiac sarcoidosis and will extend to sarcoidosis more widely and, as a core theme,
to the many conditions sarcoidosis can be mistaken for and that can be mistaken for it.

**Technically:** a Claude API pipeline that screens titles and abstracts against a review's
inclusion criteria, evaluated against the review's included studies, with honest reporting of where
it works and where it fails.

- **Purpose:** help research teams screen faster. It does not replace reviewers; a person makes the
  final decision on everything the tool includes.
- **It is a research tool, not medical advice.** Never generate output framed as a diagnosis
  or treatment recommendation for an individual.
- **Two uses:** (1) a demo for a job application at Anthropic; (2) an ongoing project that
  grows into sarcoidosis literature in general, including conditions sarcoidosis can mimic.

## Writing style for people-facing text

README.md, EVALUATION.md, the dashboard and any summaries are read by non-specialists. Use plain
English: short sentences, everyday words, and define each technical term the first time it appears
(e.g. "recall (the share of relevant studies the tool catches)"). Keep the "Words used here" table
in README.md up to date. Code comments and this file can stay technical.

## Hard rules (do not break these)

1. **No personal medical data in this repo, ever.** No reports, scans, letters, lab results,
   case profiles, patient or clinician names, or file listings from anyone's health records,
   whether sanitised or not. Do not add paths, symlinks, submodules or config that point at health
   records.
2. **Don't commit abstracts or full text.** Publishers hold copyright on PubMed abstracts.
   Commit PMIDs, labels, criteria, prompts, run manifests and aggregate metrics only. Fetched
   text goes in a git-ignored cache (`data/cache/`). Raw model outputs (rationales can echo
   abstract text) also stay git-ignored. Creative Commons open-access text may be reused
   with attribution, but still keep it out of git by default.
3. **Secrets only in environment variables:** `ANTHROPIC_API_KEY`, `NCBI_API_KEY`, and in AWS
   in SSM Parameter Store. Never commit `.env*` (except `.env.example` with empty values).
4. **AI-use policy for the application:** the human owner makes the design and evaluation
   decisions and writes the conclusions. Agents implement, propose options with trade-offs,
   and must not write the conclusions/findings sections of README.md or EVALUATION.md.
   The README must state that the project was built with Claude Code.

## Session workflow

- Read this file and `docs/decisions.md` at the start of every session.
- Keep each session to one task (see Phases below).
- **End every session by appending an entry to `docs/decisions.md`** (template at the top): what was
  decided, why, alternatives, and who decided. Owner decisions are recorded as the owner's.
- Don't run two sessions that edit the same files at once; use a git worktree for parallel work.
- Never open or read anyone's health records from a session in this repo.

## Coordination with Claude chat

Planning, research and review happen in a Claude chat; building happens in Claude Code. They
coordinate through `docs/handoff/` (see its README). When the owner says "Do docs/handoff/NNN-...md":
read the brief, do only what it asks, fill in its **Report** section, append to `docs/decisions.md`,
set its status, and commit. Don't edit a brief's other sections.

## Phases

0. Setup: install, git, private GitHub repo, AWS Agent Toolkit, budget alarm.
1. Correct answers: `criteria/*.yaml` and `gold/` PMID lists for both reviews; coverage report.
2. `sources`: PubMed and Europe PMC clients, local cache.
3. `core`: screening prompt, output schema, batch runs, cost guard.
4. `eval`: metrics.
5. Runs and error analysis (owner leads).
6. Write-up (owner writes conclusions), dashboard, deploy.

## Stack and tooling

- **Language:** TypeScript (strict). Node 26 LTS (Active LTS since 28 Oct 2026). Corepack is not bundled with Node 25+; install it with `npm install -g corepack`.
- **Package manager:** pnpm (workspace).
- **Claude:** `@anthropic-ai/sdk`. Message Batches API for full runs; prompt caching for the
  criteria system prompt; structured output (JSON schema / tool) for decisions.
  Models: `claude-haiku-5-5`, `claude-sonnet-5-5` on full sets; `claude-opus-5-5` as comparator
  (sample or full, budget permitting).
- **Validation:** zod. **Tests:** vitest. **Local store:** SQLite via built-in `node:sqlite`
  (no native deps) for cache + run results. Scripts run with `tsx`; packages export `src/index.ts`
  directly until a build step is needed.
- **IaC:** OpenTofu (latest; 1.13.2 as of 5 Dec 2026), AWS provider `~> 6.75` (MPL-2.0, from the
  OpenTofu registry). State in an S3 bucket (`sarc-tfstate-<account-id>`, versioned, encrypted, created by
  `infra/bootstrap`) with S3-native locking (`use_lockfile`). Always run through `scripts/tofu.sh`
  (`pnpm infra:*`), which loads `.env`. Region **ap-southeast-2** (Sydney). The AWS Agent Toolkit service
  itself runs in us-east-1 only; that doesn't constrain where resources deploy.
- **Dev environment:** Claude Code on the owner's Mac, with the AWS Agent Toolkit (it appends a
  marked AWS section to `CLAUDE.md`; leave that section alone).

## Planned layout

```
README.md          what it does, headline results, limits, how to rerun
EVALUATION.md      method, metrics, caveats, human-agreement comparison
AGENTS.md          this file
docs/decisions.md  decision log; every session appends to it
criteria/          one criteria file per review (+ search strings, dates)
gold/              per review: included-study PMIDs, not-in-PubMed list, coverage notes
packages/
  core/            criteria schema, prompt builder, screening calls, output schema
  sources/         PubMed E-utilities, Europe PMC, ClinicalTrials.gov v2, medRxiv clients
  eval/            metrics, agreement, error-analysis tooling
  cli/             fetch | screen | score commands
  mimics/          versioned list of sarcoidosis mimics -> search terms
infra/             OpenTofu config (budget alarm; later dashboard and optional API)
infra/bootstrap/   one-time OpenTofu config for the S3 state bucket
scripts/tofu.sh    runs OpenTofu with .env loaded
results/           scores, charts, error-analysis notes (no abstracts)
data/cache/        git-ignored fetched text
```

## Data sources (checked 22 Nov 2026)

| Source | What you get | Access | Size for cardiac sarcoidosis |
|---|---|---|---|
| PubMed via NCBI E-utilities | Titles, abstracts, metadata | Free; 3 req/s without key, 10 req/s with free `NCBI_API_KEY` | 2,534 records with "cardiac sarcoidosis" in title/abstract; 42 systematic reviews or meta-analyses |
| Europe PMC REST API | Open-access full text, licence filter | Free, no key (rate-limits bursts; serialise requests) | 2,791 open-access articles |
| PMC Open Access Subset | CC-licensed full text | Free | Subset of the above |
| ClinicalTrials.gov API v2 | Registered trials | Free, no key | 57 studies |
| medRxiv | Preprints | Free API | Used to check the tool flags non-peer-reviewed work |

Re-verify counts with a script before quoting them in the write-up.

## Gold standard: reviews to test against

**Primary pair (both open access, same question: corticosteroid / immunosuppressant therapy for CS):**
- *Corticosteroid and Immunosuppressant Therapy for Cardiac Sarcoidosis: A Systematic Review.*
  J Am Heart Assoc 2021. PMID 34472360, PMC8649244. Update of a 2013 review. Searched MEDLINE,
  EMBASE, Cochrane CENTRAL, Cochrane Database of Systematic Reviews, NIH database. 3,527 references
  retrieved; 34 publications (1,297 patients) included. Screening agreement not in abstract: check full text.
- *Cardiac sarcoidosis: systematic review of the literature on corticosteroid and immunosuppressive
  therapies.* Eur Respir J 2022. PMID 34531273, PMC9068974. Searched PubMed, Embase, Cochrane Library.
  Required at least "fair" SIGN quality (a full-text judgement).

**Alternatives / later test sets:**
- *Isolated cardiac sarcoidosis: a systematic review.* J Int Med Res 2025. PMID 41193496, PMC12589781
  (diagnosis-focused, open access).
- *Factors associated with ICD appropriate therapy in cardiac sarcoidosis: a meta-analysis.*
  Sarcoidosis Vasc Diffuse Lung Dis 2020. PMID 33093765, PMC7569531 (open access).
- Diagnostic-accuracy reviews (FDG-PET, cardiac MRI) are mostly paywalled; search strategies and
  included lists may be unavailable.
- **Contamination check (decided 2026-12-14):** reviews published after the models' June 2026 knowledge
  cutoff: sarcoid hypophysitis (Pituitary 2026, PMID 42622961, PMC13493403; 166 studies) and cutaneous
  sarcoidosis treatment (Acta Derm Venereol 2026, PMID 42708647, PMC13551569; 6 RCTs).
- Original note: both primary reviews predate the models' training cutoff. Add at least one
  test set whose search ran after the cutoff (or a prospective "living" set), and never name the
  review in the prompt.

**For each review:**
1. Extract inclusion/exclusion criteria (population, intervention, comparison, outcomes, study
   types) and the search end date into `criteria/<review>.yaml`.
2. Copy the PubMed search string from the appendix/supplement; rerun with the same end date.
3. List included studies (PRISMA diagram + table of included studies) and record PMIDs in `gold/`.
4. Record included studies not in PubMed (Embase-only, conference abstracts) separately; exclude
   them from recall and report coverage (share of included studies found by the rebuilt search).

**Caveat for the write-up:** included lists reflect full-text decisions, so measured precision is a
lower bound. Recall is the number that matters. Full-text-only criteria (e.g. SIGN quality) are left
out of the abstract prompt, with an ablation run that adds them back.

## Pipeline

1. **Fetch:** run the search; pull titles + abstracts by PMID into the cache (JSONL/SQLite); dedupe.
2. **Criteria prompt:** turn the review's criteria into a system prompt. Structured output per record:
   `decision` (include | exclude | unsure), `criterion` it turned on, one-sentence `reason`,
   `confidence`, plus a numeric relevance `score` for ranking (needed for WSS@95 and thresholds).
3. **Bias towards recall:** include when unsure; score "unsure" as include. Records with no abstract
   pass through as include by default.
4. **Batch runs** via the Message Batches API. Every run writes a manifest: model, prompt hash,
   criteria version, date, token counts, cost.
5. **Consistency:** 3–5 repeated runs per model; measure decision flips and agreement; flag records
   where runs disagree for human review.

## Evaluation

- **Recall** (most important): share of the review's included (in-PubMed) studies flagged.
  Target ~95%, as in screening-automation literature.
- **Precision**, as a lower bound (see caveat).
- **Work saved:** WSS@95 = (TN + FN) / N − (1 − 0.95), from the ranked scores.
- **Cost** per 1,000 abstracts, per model (actual, from run manifests).
- **Run-to-run consistency** per model.
- **Agreement:** Claude vs each human review, and the two human reviews vs each other over their
  shared date window ("humans disagree too, and here's by how much").
- **Error analysis:** read every missed study and group the reasons, e.g. abstract lacks detail;
  criteria ambiguous; study design mislabelled; mixed population (systemic vs cardiac sarcoidosis);
  not in English; model error.

**Evaluation set-up (owner decisions, 2026-12-12; details in `gold/overlap.md`, `gold/search-coverage.md`):**
- Each review is tested on its own rebuilt PubMed search (`criteria/search/`): ERJ 1,421 records /
  21 included; JAHA 787 records / 31 findable included.
- JAHA's 3 unfindable studies (PMIDs 21427276, 29610956, 32184028) are outside the recall
  denominator, named in the main results, and screened separately as a "hard cases" test.
- Human-vs-human agreement: headline is overlap of included lists within the shared scope
  (PubMed entry by 30 Jun 2019, no TNF-alpha inhibitor studies): 15 of 33. Cohen's kappa is a
  secondary, approximate figure with a caveat.


## Mimics: a core theme, not a side feature

Sarcoidosis is a diagnosis of exclusion: a compatible presentation, non-necrotising granulomas on
biopsy, and exclusion of alternative causes. Many granulomatous diseases mimic it clinically and
histologically, and cardiac sarcoidosis can mimic almost any cardiomyopathy. Design consequences:

- **Search:** relevant studies are often indexed under the mimic's name, not "sarcoidosis". The
  search builder must combine sarcoidosis terms with mimic terms (and MeSH headings) rather than
  searching "sarcoidosis" alone.
- **Screening:** criteria for mimic questions include studies that compare, distinguish or report
  misdiagnosis between sarcoidosis and a mimic. The output schema records which mimic(s) a study
  concerns.
- **Evaluation:** later test sets include reviews on distinguishing sarcoidosis from its mimics
  (owner decision, 26 Nov 2026).
- **`packages/mimics`:** a versioned list mapping each condition to search terms and MeSH headings,
  grouped by organ, with a source reference for each entry. Starting set:
  - Heart: giant cell myocarditis; arrhythmogenic cardiomyopathy; other myocarditis (incl.
    tuberculous); dilated cardiomyopathy; acute coronary syndrome; Chagas disease; cardiac amyloidosis.
  - Lymph nodes: lymphoma; tuberculosis; cancer-associated sarcoid-like reactions.
  - Lungs: tuberculosis; fungal infections; hypersensitivity pneumonitis; chronic beryllium disease
    and other occupational/environmental exposures.
  - Any organ: drug-induced sarcoid-like reactions (e.g. immune checkpoint inhibitors, TNF
    antagonists); vasculitis (e.g. granulomatosis with polyangiitis); IgG4-related disease;
    Whipple's disease.
- **Outputs are reading lists, never a diagnosis.**

Key sources: Judson, Granulomatous sarcoidosis mimics, Front Med 2021 (doi 10.3389/fmed.2021.680989);
Sarcoidosis: pitfalls and challenging mimickers, Front Med 2020 (doi 10.3389/fmed.2020.594275);
Differential diagnosis of pulmonary sarcoidosis, Front Med 2023 (doi 10.3389/fmed.2023.1150751);
Cardiac sarcoidosis: a comprehensive clinical review, Rev Cardiovasc Med 2024 (doi 10.31083/j.rcm2502037).

## Stretch goals

- **Evidence table:** for open-access reviews, extract study design, sample size, treatment and
  outcomes from included papers; check against the review's own table.
- **Reusable asset:** package the screener as a Claude Code skill or small MCP server ("screen PubMed
  results against criteria"), plus a template other teams can use to evaluate it on their own reviews
  (reference designs, connectors, prompt and eval templates).
- **Plain-language summaries** for a patient organisation: scored for accuracy against the source and
  reading level, clearly labelled as not medical advice.

## Deployment (later phase)

- Static results dashboard (S3 + CloudFront) first; visitors never trigger Claude API calls.
- Optional API (Lambda) behind auth with rate limits; API key in SSM Parameter Store (SecureString).
  OpenTofu creates the parameter, but the value is set outside OpenTofu (`aws ssm put-parameter`) so the
  key never lands in state.
- Account guardrails before any deploy: AWS Budgets alarm, root MFA, IAM Identity Center users.
- Only public-literature data is ever deployed.

## Before the repo goes public

- [ ] Review the full git history for anything personal or sensitive (owner).
- [ ] Check the licence of each source paper on the journal site (JAHA 2021, ERJ 2022) and confirm
      the committed search strings in `criteria/search/` can stay; remove them before publishing if not.
- [ ] Confirm no abstracts, full text or raw model outputs are tracked (`git ls-files`).
- [ ] README conclusions written by the owner.

## README must cover

What it's for; headline results table (recall, precision, WSS@95, cost per model); where it fails,
with examples; when not to rely on it; what's next; built with Claude Code.

## Decisions (confirmed by owner, 26 Nov 2026)

- **Claude access:** Anthropic API direct (`ANTHROPIC_API_KEY`). No Bedrock for now.
- **Spend cap:** US$50/month for Claude usage. Set the limit in the Anthropic Console, and the CLI
  enforces `SARC_MONTHLY_BUDGET_USD` from run manifests (refuse a run whose estimate would exceed it).
  Consequence: Haiku + Sonnet on full sets; Opus on a sample unless budget allows. Always estimate
  cost (token counting) before submitting a batch.
- **Timeline:** application due in 2–4 weeks. Scope: primary review pair, full metrics, consistency,
  contamination check, results dashboard. Mimics work after the core eval is solid.
- **Repo:** private on GitHub now; owner reviews full history before making it public at submission.
- **Later test sets:** pulmonary sarcoidosis reviews and mimics-focused reviews.
- **AWS:** Agent Toolkit not yet set up; owner runs it in Claude Code from this repo after scaffolding.
