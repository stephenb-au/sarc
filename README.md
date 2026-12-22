# sarc

An AI helper that reads medical research abstracts and sorts out which ones belong in a systematic
review, using that review's rules (inclusion criteria). It is tested on searches that human experts
have already sorted by hand, to show whether it catches almost every study they kept (recall, the
most important number) and how much reading it saves.

It starts with **cardiac sarcoidosis**, an uncommon condition where clusters of inflammatory cells
(granulomas) form in the heart muscle. It will then extend to sarcoidosis more widely and, just as
importantly, to the many conditions that sarcoidosis can be mistaken for, and that can be mistaken
for sarcoidosis.

**This is a research tool, not medical advice.**

I am not a medical researcher, so I welcome feedback on how useful this tool is and any suggestions on how to improve it. The subject matter that I have chosen as the example search criteria holds personal interest to me and I would like to do whatever I can to help improve research in this area.

Please direct any feedback to [sarc@fastmail.com](mailto:sarc@fastmail.com).

## Sarcoidosis: the great mimic

Sarcoidosis is hard to diagnose because it looks like so many other conditions, and so many
conditions look like it.

- **There is no single test for it.** Doctors diagnose sarcoidosis from three things together:
  symptoms and scans that fit, a biopsy showing a particular kind of inflammation (granulomas that
  aren't caused by tissue death), and ruling out every other likely cause. That last step is
  largely a matter of the doctor's judgement.
- **Many other diseases produce the same granulomas.** They include infections such as
  tuberculosis and fungal infections, reactions to work or environmental exposures such as
  beryllium dust, reactions to medicines, inflammation of blood vessels (vasculitis), and cancers
  such as lymphoma or the sarcoid-like reactions that can appear near a cancer.
- **In the heart it is called a chameleon.** Cardiac sarcoidosis can look almost exactly like other
  heart conditions, including arrhythmogenic cardiomyopathy, giant cell myocarditis, dilated
  cardiomyopathy, a heart attack and Chagas disease.
- **Mistakes matter in both directions.** For example, treating an infection as sarcoidosis with
  immune-suppressing drugs can make the infection worse, and treating sarcoidosis as an infection
  delays the right treatment.

**What this means for the tool.** Research that matters for sarcoidosis is spread across the
literature on all of these other conditions, often filed under their names rather than under
"sarcoidosis". So the tool will:

1. Keep a maintained list of look-alike conditions and the search terms for each.
2. Search and sort research where sarcoidosis and a look-alike are compared, confused or told apart.
3. Be tested on published reviews about telling sarcoidosis apart from its mimics, as well as on
   treatment reviews.

| Where | Conditions that can look like sarcoidosis |
|---|---|
| Heart | Giant cell myocarditis, arrhythmogenic cardiomyopathy, other myocarditis, dilated cardiomyopathy, heart attack, Chagas disease, cardiac amyloidosis |
| Lymph nodes | Lymphoma, tuberculosis, sarcoid-like reactions near a cancer |
| Lungs | Tuberculosis, fungal infections, hypersensitivity pneumonitis, chronic beryllium disease |
| Anywhere | Drug-induced sarcoid-like reactions (e.g. some cancer immunotherapies), vasculitis such as granulomatosis with polyangiitis, IgG4-related disease |

## What it does

**The goal: a systematic review.** Researchers who want to know, for example, *"do steroids and
other immune-suppressing drugs help people with cardiac sarcoidosis?"* try to gather every study
ever published on that question and summarise what they found. Before they start, they write strict
rules, called **inclusion criteria**, that decide which studies count: for example, only people
with a confirmed diagnosis, only studies that report how they were treated, only original research.

**The slow part: screening.** A literature search for one question can return thousands of studies.
Someone has to read each study's short summary (its **abstract**) and decide whether it meets the
rules. It can take hundreds of hours, and tired people make mistakes.

**The tool.** Claude reads each abstract, applies the review's rules, and answers *include*,
*exclude* or *unsure*, with a one-line reason. When in doubt it includes the study, because
throwing away a relevant study is worse than reading an extra one. A person still makes the final
decision on everything it includes.

**The test.** To show whether the tool can be trusted, it is run on searches that human experts
have already sorted by hand. Two published reviews (2021 and 2022) asked the same question about
treatment for cardiac sarcoidosis. The tool screens the same search results, and its *include*
list is compared with the studies the experts actually kept.

## What is measured

| Question | Measure |
|---|---|
| Does it catch almost every study the experts kept? This matters most. | **Recall** (also called sensitivity). The target is about 95%. |
| How many extra studies does it let through? | **Precision**. This is a lower bound: the experts read whole papers before their final decision, so some studies the tool includes would also have passed a human's first read of the abstract. |
| How much reading does it save? | **Work saved**: the share of abstracts a person would not need to read if they read only what the tool kept. |
| How much reading does it save, by the standard measure? | **WSS@95** (work saved over sampling): the reading saved while still catching 95% of relevant studies, compared with reading in random order. |
| What does it cost? | Dollars per 1,000 abstracts, for each Claude model. |
| Does it give the same answer twice? | Agreement between repeated runs. |
| How does it compare with people? | Agreement between Claude and each expert team, and between the two expert teams themselves. Experts disagree too. |
| Where does it go wrong? | Every missed study is read and the reason recorded. |

## Results (criteria version 1)

**Criteria version 1** means the review rules as they were written before any results were seen.
The full method, the error analysis and the limits are in [EVALUATION.md](EVALUATION.md). Every
number here comes from [the metrics summary](results/metrics/SUMMARY.md), and
`scripts/check_readme.py` checks them.

In both tables, precision is a lower bound (see "What is measured"), and "work saved" is the share of
records a person would not read if they read only what the tool kept. WSS@95 takes the worst case when
records have the same score.

**JAHA 2021 review:** 787 search results, 31 of them studies the experts included.

| Model | Recall, every run | Precision (lower bound) | Work saved | WSS@95 | Same decision in all 5 runs | US$ per 1,000 records |
|---|---|---|---|---|---|---|
| Haiku 5.5 (mean of 5) | 31/31 | 12.2% | 67.6% | 71.3% | 89.6% | 0.06 |
| Sonnet 5.5 (mean of 5) | 31/31 | 13.5% | 70.8% | 73.0% | 98.1% | 1.08 |
| Opus 5.5 (one run) | 31/31 | 14.7% | 73.2% | 73.0% | one run only | 2.09 |

**ERJ 2022 review:** 1,421 search results, 21 of them studies the experts included.

| Model | Recall, every run | Precision (lower bound) | Work saved | WSS@95 | Same decision in all 5 runs | US$ per 1,000 records |
|---|---|---|---|---|---|---|
| Haiku 5.5 (mean of 5) | 21/21 | 4.8% | 69.4% | 74.9% | 88.7% | 0.06 |
| Sonnet 5.5 (mean of 5) | 21/21 | 5.6% | 73.6% | 75.5% | 97.5% | 1.23 |
| Opus 5.5 (one run) | 21/21 | 5.7% | 73.9% | 75.2% | one run only | 2.11 |

**Hard cases.** The JAHA team included 3 more studies that this project's PubMed search does not find.
They were screened separately. Haiku and Sonnet each kept 2 of the 3 in all five runs and left out the
third (PMID 32184028) in all five.

**How much the two expert teams agree.** Within the dates and treatments both teams covered, 33
studies were included by at least one team and 15 by both (an overlap of 0.45). The two teams' rules
were not identical.

**Where it goes wrong.** The project owner sorted the errors from 9 sets of results into categories:
3 missed records (2 different studies) and 247 wrongly kept records (186 different studies). The
wrongly kept records are a random sample of up to 40 per set. Claude proposed each category and the
owner decided. Examples are in [EVALUATION.md](EVALUATION.md#where-it-goes-wrong).

| Why a record was wrongly kept | Records |
|---|---|
| Abstract lacks detail | 166 |
| Mixed population | 32 |
| Model error | 21 |
| Would pass a human first screen | 17 |
| Not in English | 5 |
| Criteria ambiguous | 4 |
| Study design mislabelled | 1 |
| Reviewer judgement | 1 |

142 of the 166 in the first row have no abstract at all; the tool keeps those automatically.

**Criteria version 2: after error analysis, not an independent test.** The rule that papers must be in
English was spelled out after reading errors on these same two reviews, and Haiku and Sonnet were run
again. The table shows version 1 to version 2, as means of 5 runs.

| Review | Model | Recall, both versions | Work saved | WSS@95 |
|---|---|---|---|---|
| JAHA | Haiku 5.5 | 31/31 | 67.6% to 69.8% | 71.3% to 71.3% |
| JAHA | Sonnet 5.5 | 31/31 | 70.8% to 72.1% | 73.0% to 73.0% |
| ERJ | Haiku 5.5 | 21/21 | 69.4% to 71.0% | 74.9% to 75.1% |
| ERJ | Sonnet 5.5 | 21/21 | 73.6% to 73.8% | 75.5% to 75.4% |

### What the results mean

- Claude kept every study the experts included, in every run, on both reviews (52 of 52). That is a
  small number, so the true recall could be somewhat lower.
- Sonnet 5.5 screened 1,000 records for under US$1.25 and cut the abstracts to read by more than 70%.
- Haiku 5.5 cost about a twentieth as much as Sonnet, for 3 to 4 percentage points less work saved
  and the same recall.

See [EVALUATION.md](EVALUATION.md#conclusions).

### When not to rely on it

- As the only screener: use it to cut reading, with a human reviewer checking what it rejects.
- When the search itself may miss studies: it only screens what the search returns.
- When the deciding detail is only in the full paper, or there is no abstract.
- For separating sarcoidosis from look-alike conditions: those records need a person's judgement.
- For any decision about a patient: it sorts research, it is not medical advice.

More in [EVALUATION.md](EVALUATION.md#when-not-to-rely-on-it).

### What's next

- Testing on two reviews published after the models' knowledge cutoff (January 2027).
- A results website, including past search results.
- Searching on conditions that look like sarcoidosis.

Details in [EVALUATION.md](EVALUATION.md#whats-next).

## Why it matters

If the tool reliably catches nearly every relevant study, researchers can spend their time on the
studies that matter instead of reading thousands of abstracts, and reviews can be kept up to date
as new research is published.

## What it isn't

- It doesn't replace the people doing a review. It cuts down how much they have to read.
- It doesn't give medical advice, diagnose anyone, or recommend treatment.

## Words used here

| Term | Meaning |
|---|---|
| Abstract | The short summary at the start of a research paper. |
| Systematic review | A study that gathers and summarises all research on one question, following set rules. |
| Inclusion criteria | The rules that decide which studies a review counts. |
| Recall / sensitivity | The share of relevant studies the tool catches. |
| Precision | The share of studies the tool includes that turn out to be relevant. |
| Work saved | The share of records a person would not read if they read only what the tool kept. |
| WSS@95 | Work saved over sampling: the reading saved if you stop once 95% of the relevant studies are found, compared with reading in random order. |
| Record | One search result: a paper's title, abstract and basic details. |
| Mixed population | A study whose patients don't all have the condition the review is about. |
| Haiku, Sonnet, Opus | Three Claude models, from the smallest and cheapest to the largest. |
| PMID | The ID number PubMed gives each paper. |
| Granuloma | A small cluster of immune cells that forms where the body is fighting inflammation. |
| Mimic | A condition that looks like another one in symptoms, scans or biopsy results. |
| Differential diagnosis | The list of conditions a doctor has to rule in or out to explain someone's findings. |

## Background reading

- Judson MA. Granulomatous sarcoidosis mimics. *Front Med* 2021. https://doi.org/10.3389/fmed.2021.680989
- Sarcoidosis: pitfalls and challenging mimickers. *Front Med* 2020. https://doi.org/10.3389/fmed.2020.594275
- Differential diagnosis of pulmonary sarcoidosis: a review. *Front Med* 2023. https://doi.org/10.3389/fmed.2023.1150751
- Cardiac sarcoidosis: a comprehensive clinical review. *Rev Cardiovasc Med* 2024. https://doi.org/10.31083/j.rcm2502037

## Setup

Requires Node 26+ and pnpm (via Corepack: `npm install -g corepack && corepack enable pnpm`).

```bash
pnpm install
cp .env.example .env   # then fill in keys
pnpm typecheck
```

## Reproducing the results

You need an Anthropic API key (`ANTHROPIC_API_KEY`), which is charged for each run. An NCBI key
(`NCBI_API_KEY`) is free and optional; it makes the PubMed downloads faster. Put both in `.env`.

```bash
# 1. Download the abstracts for the fixed lists of search results (free)
pnpm sarc fetch --pool jaha-2021
pnpm sarc fetch --pool erj-2022

# 2. Use the version 1 review rules (skip this step to use version 2)
git checkout 'HEAD^{/^Criteria version 2: spell out}~1' -- criteria/jaha-2021.yaml criteria/erj-2022.yaml

# 3. See what a run would cost, then run it. Each run prints its run id.
pnpm sarc screen --review jaha-2021 --model claude-haiku-5-5 --estimate
pnpm sarc screen --review jaha-2021 --model claude-haiku-5-5

# 4. Score one run, or several repeats of the same run together (no charge)
pnpm sarc score --run <run-id>
pnpm sarc score --runs <run-id>,<run-id>,<run-id>,<run-id>,<run-id>
```

Repeat step 3 for `erj-2022` and for `claude-sonnet-5-5` and `claude-opus-5-5`. The version 1 runs on
both reviews cost, in total: Haiku 5.5 US$0.66 for 5 runs, Sonnet 5.5 US$12.99 for 5 runs, and
Opus 5.5 US$4.65 for 1 run. Everything run for this project so far, including side tests, cost
US$32.89. The tool refuses a run that would take the month past `SARC_MONTHLY_BUDGET_USD`. That limit
counts the runs recorded in `results/runs/`, which include this project's own.

Claude's answers vary a little from run to run, so expect close but not identical numbers. The raw
answers behind the published numbers are not in this repository, because they can repeat text from
abstracts.

## Copyright and data

Abstracts and full text are fetched when the tool runs and cached locally; they are never stored in
this repository. The repository holds paper ID numbers (PMIDs), the review rules, prompts, run
details and summary results only. The search used for the JAHA review is not included, because of the
paper's licence; [criteria/search/README.md](criteria/search/README.md) says where to find the original.

## Licence

The code and everything else written for this project are under the [MIT License](LICENSE): anyone
may use, copy, change and share them, including commercially, as long as the copyright notice is
kept. Material from the source papers keeps its own licence. The ERJ 2022 and cutaneous 2026 search
strategies are [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) (credit the source, no
commercial use), and the hypophysitis 2026 search terms are
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (credit the source). Details are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## How it was built

Planned and reviewed in Claude chat, built and run with Claude Code. Details in
[EVALUATION.md](EVALUATION.md#how-this-was-built).
