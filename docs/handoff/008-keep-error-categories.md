# 008 — Keep owner error categories through re-scoring; category table in SUMMARY
Status: done
Phase: 5
Written by: Claude chat, 2026-12-19

## Goal

The owner has categorised all 250 error rows from the 9 brief-005 exports (decided row by row on
2026-12-19). Make sure `sarc score` can never wipe those categories, and add a category table to
`results/metrics/SUMMARY.md`. No Claude API calls; cost US$0.

## Context (read first)

- `docs/decisions.md`, entry "2026-12-19 — Error categorisation method" (and the pending
  language-rule entry below it, which is **not** part of this brief).
- `results/error-analysis/categories-2026-12-19.csv`: the master copy. Columns
  `run_id,pmid,error_type,category,note`; 250 rows (3 FN, 247 FP); a `#` comment line at the top.
- The 9 per-run CSVs listed in that file now have `category` filled in and a new last column,
  `note`. Their `# category` comment line lists the categories, including the new
  "would pass a human first screen".
- `packages/cli/src/score.ts` writes `results/error-analysis/<id>.csv` with `errorCsv()` from
  `@sarc/eval` on every run of `score`, overwriting what is there.
- FP rows in each export are a random sample of up to 40 (seed 20261213); FN rows are all of them.

## Scope

- **In:** `score` keeps existing categories and notes; a category table in `SUMMARY.md`; tests.
- **Out:** changing any category or note; the language-rule criteria change; brief 007; any new
  screening runs; prompts, criteria files and gold lists (frozen inputs stay unchanged).

## Requirements

1. **Preserve on rewrite.** When `score` writes `results/error-analysis/<id>.csv` and the file
   already exists, carry over `category` and `note` for each row matched on (`pmid`,
   `error_type`). Rows that are new get empty values. If a previously categorised row would
   disappear (for example because the FP sample changed), do not drop it silently: log a warning
   naming the run and PMIDs.
2. **Master file wins.** Also read `results/error-analysis/categories-*.csv` (any number of files;
   later dates win on conflicts) and apply those categories and notes to matching rows, so the
   per-run files can always be rebuilt from the master.
3. **Columns.** Every per-run export gets the `note` column (empty where there is none). Keep the
   `# category` comment line listing all nine options as in the current files.
4. **SUMMARY.md.** Add an "Error categories" section: for each of the 9 categorised runs, counts per
   category, split FN and FP, plus totals. State in one line each: FP rows are a sample of up to 40
   per run; categories were proposed by Claude chat and decided by the owner (see
   `docs/decisions.md`); "abstract lacks detail" includes the no-abstract records kept automatically
   (give that count separately: notes starting "no abstract; kept automatically by design").
   Numbers and definitions only, no conclusions (owner writes those).
5. **Tests** (synthetic data only): re-scoring keeps categories and notes; the master file fills a
   blank per-run file; a disappearing categorised row is reported.

## Acceptance checks

- [ ] After the change, run `sarc score` for the 9 categorised runs: `git diff` shows no change to
      any `category` or `note` value in those 9 files (byte-for-byte apart from intentional format
      changes, which must be explained in the Report).
- [ ] Category totals in `SUMMARY.md` match the master file: abstract lacks detail 168 (142
      no-abstract), mixed population 32, model error 21, would pass a human first screen 17,
      criteria ambiguous 5, not in English 5, study design mislabelled 1, reviewer judgement 1,
      other 0; FN 3, FP 247.
- [ ] Tests pass; no API calls; nothing from `results/raw/` committed; frozen inputs unchanged.

## Owner decisions to surface

- Whether `SUMMARY.md` should also show counts by distinct study (188 PMIDs) as well as by row.

## Report (Claude Code fills in)

**Done 2026-12-19.** No Claude API calls; cost US$0.

**What changed**
- `sarc score` now reads the existing per-run export and every `results/error-analysis/categories-*.csv`
  before it writes, and carries `category` and `note` over, matched on PMID and error type (and run id
  for the master files). Code: `packages/eval/src/error-analysis.ts`, `packages/cli/src/score.ts`.
- Order of precedence: per-run file, then master files from oldest to newest name. A later value wins,
  but a blank never erases a value.
- Warnings name the run and PMIDs when a categorised row is no longer in the export (and say whether the
  master still holds it), and when the master replaces a different value in a per-run file.
- The `# category` line lists all nine options. It says "owner decided <date>" when the categories come
  from a master file (date from its file name), otherwise "owner fills in".
- `SUMMARY.md` has an "Error categories" section (before "Single runs"), counted from the per-run exports.
- The git-ignored local exports (with titles and reasons) get the same categories and notes.

**Acceptance checks**
- [x] Re-scored the 9 categorised runs: no `git diff` at all in those 9 files (no format changes either).
- [x] Totals in `SUMMARY.md` match the brief: abstract lacks detail 168 (142 no-abstract), mixed
      population 32, model error 21, would pass a human first screen 17, criteria ambiguous 5, not in
      English 5, study design mislabelled 1, reviewer judgement 1, other 0; FN 3, FP 247.
- [x] 110 tests pass (7 new, synthetic data only); typecheck passes; nothing from `results/raw/` is
      tracked; prompts, criteria, gold lists and run manifests unchanged.

**Also checked**
- Deleted one categorised export (`jaha-2021-opus-5-5-abs-20261213-212902Z.csv`) and re-scored it: it
  was rebuilt from the master, byte for byte.
- Re-scored the other 36 runs and votes so every export has the `note` column. Only the format changed
  (new column, nine options in the comment line). No metrics JSON file changed.

**Choices made by the agent (say if you want them different)**
- An unknown category (for example a typo) stops `score` with an error naming the file and PMID, before
  that run's export is overwritten.
- A categorised row that leaves the export is reported, not kept in the export. If it was never in a
  master file, git history is the only other copy, so new categories should also go into a master file.
- `SUMMARY.md` counts come from the per-run exports, so after editing a master file, re-score the runs
  it covers to update the table.

**Owner decisions**
- Should `SUMMARY.md` also show counts by distinct study? **Answered 2026-12-19: yes, added.** Three
  "Distinct studies" lines (FN, FP, either) sit under the row totals: 188 studies, 2 FN and 186 FP. They
  match a separate count from the master file. No study has more than one category. 111 tests pass
  (1 more than above).

## Review (Claude chat fills in)
**Reviewed 2026-12-19. Accepted.**

Checked independently:
- The 9 categorised exports are byte-for-byte the same as in `9039fea` (the owner commit) after
  re-scoring.
- `SUMMARY.md` totals match the master file and the Sheet (168 / 5 / 1 / 32 / 5 / 21 / 1 / 17 / 0;
  142 no-abstract; FN 3, FP 247). The distinct-study lines add up (186 FP studies = sum of the
  category columns), which confirms no study has more than one category.
- No changes to `criteria/`, `gold/`, `packages/core/prompts/` or `results/runs/` since `9039fea`.
- Tests and typecheck: taken from the Report (not re-run from chat).

On the agent's choices: all three accepted. Consequence to remember: from now on the master file
is the record. Any later change to a category goes into a dated `categories-*.csv` and is followed
by a re-score of the runs it covers; the Claude Sheet used for the walk-through is a snapshot and
is not read by `score`.

Order note: 008 ran before 007. No conflict: 007 still has unchanged frozen inputs, and its new
runs will get exports with empty `category` and `note` columns.
