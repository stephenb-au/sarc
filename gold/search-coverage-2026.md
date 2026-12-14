# Contamination-check reviews: correct-answer lists and rebuilt searches

Draft by agent, 2026-12-14. Searches run on PubMed (E-utilities) on 2026-12-14.
Both reviews were first published online after the models' June 2026 knowledge cutoff
(decision 2026-12-14 in `docs/decisions.md`).

## Summary

| | Cutaneous sarcoidosis treatment (Acta Derm Venereol 2026) | Sarcoid hypophysitis (Pituitary 2026) |
|---|---|---|
| Included studies | 6 RCTs | 166 case reports and series (274 patients) |
| Included studies in PubMed | 6 | 108 (58 not matched: 46 conference abstracts, 12 others) |
| Rebuilt PubMed search | the review's own PubMed string | the review's search terms, run in PubMed |
| Records returned | 15 with the review's filters; 68 without | **399**, exactly the review's reported PubMed count |
| Included studies found | 6 of 6 (both versions) | **102 of 108** in PubMed (94%) |
| Team's first screen | kept 32 of 100 | kept 283 of 313 (90%) |

## Cutaneous

- PubMed filters stated in the supplement: Humans; English or German; Clinical Trial. With them the
  pool is 15 records (6 of them included). Without them, 68 records (6 included).
- Two included trials don't match the review's own "double-blind" rule as described in their
  abstracts (Drake 2013 "single-mask"; Droitcourt 2014 "investigator-masked"). The abstract-stage
  rule in `criteria/cutaneous-2026.yaml` therefore accepts any randomised placebo-controlled trial.
- The supplement (Table SIII) lists all 94 excluded records with reasons, so the team's complete
  screened set of 100 is known (not yet mapped to PMIDs).

## Hypophysitis: problems found in the review's reference list

The supplement lists the 166 included studies (section 5). Checking every entry against PubMed:

- **Only 2 of the 57 PubMed IDs it gives are correct.** The other 55 point to unrelated papers
  (e.g. yak-herder medicinal plants, dialysis, household finance), and several are impossible
  (4226, 5256, 6497). The review reports using ChatGPT to support data extraction; the IDs look
  generated rather than looked up. Every PMID in `gold/hypophysitis-2026.csv` was therefore
  matched independently: by DOI (where the DOI resolves), by journal/volume/page (ECitMatch), or by
  title, first author and year, with every non-exact match reviewed by hand.
- Several entries have the wrong first author or year (e.g. entry 79 by DOI is Bicart-Sée 2017, not
  Cognat; entry 120 is Carter 2004, not Gungor; entry 103 is 2008, not 2013).
- Entries 17 and 165 share one DOI; entries 143 and 164 look like near-duplicates (same journal,
  overlapping authors, very similar titles; only 143 is in PubMed).

These are recorded in the `notes` column. They don't change the method, but they are worth a line in
the write-up: the "correct answers" themselves needed checking.

## Hypophysitis: the 6 included studies the search misses

PMIDs 28032842, 20943117, 21825853, 10080848, 4608759, 4879970 are in PubMed but not in the 399.
The review also searched Embase and Scopus and screened reference lists, which likely found them.
As with JAHA's 3, they are outside the recall denominator and could be screened as hard cases.

## Decisions needed (owner)

1. **Cutaneous pool:** with the review's filters (15 records, faithful but tiny) or without (68)?
   Recall is 6/6 either way; only the unfiltered pool can say anything about work saved.
2. **Hypophysitis recall denominator:** the 102 included studies in the rebuilt pool (recommended,
   consistent with JAHA), with the 6 out-of-pool studies as hard cases.
3. **Owner check of the criteria files** (`criteria/cutaneous-2026.yaml`, `criteria/hypophysitis-2026.yaml`),
   especially which rules are abstract-stage. The prompt `screen-v1` stays frozen; these reviews use it
   unchanged.
