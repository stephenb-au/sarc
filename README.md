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
rules. It takes hundreds of hours, and tired people make mistakes.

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
| How much reading does it save? | **Work saved** (WSS@95): the share of abstracts nobody needs to read while still catching 95% of relevant studies. |
| What does it cost? | Dollars per 1,000 abstracts, for each Claude model. |
| Does it give the same answer twice? | Agreement between repeated runs. |
| How does it compare with people? | Agreement between Claude and each expert team, and between the two expert teams themselves. Experts disagree too. |
| Where does it go wrong? | Every missed study is read and the reason recorded. |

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
| PMID | The ID number PubMed gives each paper. |
| Granuloma | A small cluster of immune cells that forms where the body is fighting inflammation. |
| Mimic | A condition that looks like another one in symptoms, scans or biopsy results. |
| Differential diagnosis | The list of conditions a doctor has to rule in or out to explain someone's findings. |

## Background reading

- Judson MA. Granulomatous sarcoidosis mimics. *Front Med* 2021. https://doi.org/10.3389/fmed.2021.680989
- Sarcoidosis: pitfalls and challenging mimickers. *Front Med* 2020. https://doi.org/10.3389/fmed.2020.594275
- Differential diagnosis of pulmonary sarcoidosis: a review. *Front Med* 2023. https://doi.org/10.3389/fmed.2023.1150751
- Cardiac sarcoidosis: a comprehensive clinical review. *Rev Cardiovasc Med* 2024. https://doi.org/10.31083/j.rcm2502037

## Status

In development. Results, limitations and conclusions will be added here.

## Setup

Requires Node 26+ and pnpm (via Corepack: `npm install -g corepack && corepack enable pnpm`).

```bash
pnpm install
cp .env.example .env   # then fill in keys
pnpm typecheck
```

## Copyright and data

Abstracts and full text are fetched when the tool runs and cached locally; they are never stored in
this repository. The repository holds paper ID numbers (PMIDs), the review rules, prompts, run
details and summary results only.

## How it was built

Built with Claude Code.
