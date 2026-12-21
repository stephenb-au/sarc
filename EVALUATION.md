# Evaluation: can Claude screen studies for a systematic review?

> **DRAFT for the owner.** Method and results sections were drafted by Claude chat from
> `results/metrics/SUMMARY.md` and `docs/decisions.md`. Sections marked **OWNER** are for the owner
> to write. Check every number against `SUMMARY.md` before publishing.

## The question

A systematic review tries to find every study ever published on one question. The slowest step is
**screening**: reading the short summary (abstract) of every search result and deciding whether it
meets the review's rules (inclusion criteria). A search can return thousands of records, and
normally two people read each one.

This project tests whether Claude can do that first screen. The most important measure is
**recall**: the share of the studies the experts kept that the tool also keeps. A screener that
misses studies is worse than useless, because nobody checks what it threw away. The second measure
is how much reading it saves.

## What it was tested on

Two published reviews that ask the same question: do steroids and other immune-suppressing drugs
help people with cardiac sarcoidosis?

| Review | Search results (rebuilt in PubMed) | Studies the experts included | Of those, found by the rebuilt search |
|---|---|---|---|
| JAHA 2021 | 787 | 34 | 31 |
| ERJ 2022 | 1,421 | 21 | 21 |

The teams searched paid databases as well as PubMed, so their full result sets can't be rebuilt.
Each review's published PubMed search was re-run up to its search date instead. The 3 JAHA studies
the search doesn't find were screened separately as "hard cases".

## How the screener works

- Each review's rules are written into a plain-language criteria file (`criteria/`). Rules that can
  only be judged from the full paper (for example, study quality) are left out of the screen.
- For each record, Claude reads the title, abstract and basic details (language, publication type)
  and answers **include**, **unsure** or **exclude**, with a score from 0 to 100 and a short reason.
- **Unsure counts as include.** Records with **no abstract** are passed through as include without
  asking the model. Both choices protect recall at the cost of more reading.
- The prompt and criteria were fixed before any results were seen (criteria version 1). Each set
  of runs was repeated 5 times to measure how consistent the answers are.
- Models: Claude Haiku 5.5 (5 runs), Claude Sonnet 5.5 (5 runs), Claude Opus 5.5 (1 run), through
  the Message Batches API.

## Results (criteria version 1)

Means over 5 runs (Opus: 1 run). "Precision" is a lower bound (see Limitations). "Work saved" is
the share of records a person would not need to read. WSS@95 is a standard way of measuring work
saved at 95% recall, here taking the worst case when scores are tied.

| Review | Model | Recall | Precision (lower bound) | Work saved | WSS@95 | Same answer in all 5 runs | US$ per 1,000 records |
|---|---|---|---|---|---|---|---|
| ERJ | Haiku | 21/21 in every run | 4.8% | 69.4% | 74.9% | 88.7% | 0.06 |
| ERJ | Sonnet | 21/21 in every run | 5.6% | 73.6% | 75.5% | 97.5% | 1.23 |
| ERJ | Opus | 21/21 | 5.7% | 73.9% | 75.2% | (1 run) | 2.12 |
| JAHA | Haiku | 31/31 in every run | 12.2% | 67.6% | 71.3% | 89.6% | 0.06 |
| JAHA | Sonnet | 31/31 in every run | 13.5% | 70.8% | 73.0% | 98.1% | 1.09 |
| JAHA | Opus | 31/31 | 14.7% | 73.2% | 73.0% | (1 run) | 2.09 |

- **No included study was missed** by any model in any full run.
- Records without an abstract make up most of the extra reading. Leaving them aside (majority vote),
  Sonnet keeps 130 records to find ERJ's 20 (precision 15.4%, work saved 89.0%) and 110 to find
  JAHA's 30 (27.3%, 83.5%).
- **Hard cases:** of the 3 JAHA studies the search misses, both models kept 2 in every run. Both
  excluded the third (PMID 32184028) in every run: its abstract says nothing about treatment, which
  is also why the search misses it.
- **The two expert teams** agree less than you might expect. Within the date range both covered, 33
  studies were included by at least one team and 15 by both (overlap 0.45). Their rules differ
  slightly, so this is a rough guide to how much expert judgement varies, not a strict benchmark.
- Every run in the project, including side tests, cost about US$33 in total.

## Where it goes wrong

The owner categorised every error from 9 runs: all 3 missed studies, and a random sample of up to
40 wrongly kept records per run (247 rows, 186 different studies). Claude proposed each category
with its evidence; the owner decided.

**Missed studies:** none were model errors. Two rows are the hard-case study above (no treatment
information in the abstract). One is a research letter missed by a test that read titles only:
the review's rules exclude "letters" without saying whether research letters count.

**Wrongly kept records (247):**

| Category | Rows | Different studies |
|---|---|---|
| Abstract lacks detail (142 rows are records with no abstract) | 166 | 119 |
| Would pass a careful human first screen | 17 | 14 |
| Mixed population (not only cardiac sarcoidosis) | 32 | 27 |
| Model error | 21 | 16 |
| Not in English (English abstract only) | 5 | 5 |
| Criteria ambiguous | 4 | 3 |
| Study design mislabelled | 1 | 1 |
| Reviewer judgement (a strong study the team may not have seen) | 1 | 1 |

About three-quarters of the wrongly kept records could not be ruled out from the abstract. The rest
show four patterns:

1. **Outcomes that don't qualify counted as treatment outcomes**, such as scan changes, lab
   markers or steroid dose (13 of 21 model-error rows), often while the model's own reason says
   they don't qualify.
2. **Hedging:** the model writes down the reason to exclude ("four patients", "a review", "never
   treated") and still answers unsure. Because unsure counts as include, hedging is cheap.
3. **Mixed populations, often with look-alike conditions.** 9 rows compare or mix sarcoidosis with
   conditions that mimic it, such as giant cell myocarditis, arrhythmogenic cardiomyopathy, dilated
   cardiomyopathy and tuberculosis.
4. **Language:** papers in French, German or Russian with an English abstract were kept although
   the rules require the paper itself to be in English.

## Side tests

- **Titles only** (records with no abstract): too few included studies to judge recall (1 per
  review). Sonnet missed the ERJ research letter; Haiku kept it but kept many more records.
- **Thinking.** On 40 records per model where repeat runs had disagreed, turning on extended
  thinking made Haiku's repeat runs agree much more often (same answer in all 5 runs: about 30% to
  72%, in two separate comparisons). Sonnet produced no thinking at all in 400 requests with the
  setting on, so this is not a test of Sonnet thinking. These records include no studies the
  experts kept, so the test says nothing about recall or work saved.
- **Criteria version 2.** After the error analysis, the language rule was spelled out. With Haiku
  and Sonnet re-run on both reviews: recall unchanged, non-English records kept fell from up to 22
  per run to 0 to 7, and WSS@95 barely moved. Because the change came from errors on these same two
  reviews, version 2 is **not an independent test**; version 1 is the headline.

## Limitations

- **Precision is a lower bound.** The experts' included lists come from reading full papers. Many
  records Claude keeps would also be kept by a person at the abstract stage and only dropped later.
- **PubMed only.** The rebuilt searches miss part of each team's search (3 of 34 JAHA studies).
- **The models may have seen these reviews during training.** Both were published before the
  models' knowledge cutoff. A test on two reviews published after it is planned (below).
- **Small numbers.** 21 and 31 included studies; a recall of 100% is consistent with a true recall
  as low as about 85% to 89% (95% confidence intervals in `SUMMARY.md`).
- **Error categories** come from a sample, were proposed by Claude and were decided by one person
  who is not a trained systematic reviewer.

## What's next

- **Contamination check (January 2027):** two reviews published after the models' cutoff, on
  cutaneous sarcoidosis and on sarcoidosis of the pituitary gland, using the same method. The
  cutaneous review also tests the spelled-out language rule independently.
- **OWNER:** other next steps (look-alike conditions, other reviews, a results dashboard).

## Conclusions

**OWNER:** what the results mean, when to rely on the screener and when not to.

## How this was built

**OWNER** to confirm wording. Planned and reviewed in Claude chat; built and run with Claude Code
through written hand-over briefs (`docs/handoff/`). The owner made the design decisions and wrote
the conclusions; every decision is logged in `docs/decisions.md`.
