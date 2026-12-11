# Rebuilt PubMed searches: what they find

Draft by agent, 2026-12-07. Searches run against PubMed (E-utilities `esearch`) on 2026-12-07.
Query files: `criteria/search/erj-2022.pubmed.txt`, `criteria/search/jaha-2021.pubmed.txt`.

## Results

| | ERJ 2022 | JAHA 2021 |
|---|---|---|
| Search used | The review's own PubMed string (supplement 1), unchanged | Our translation of the review's Ovid MEDLINE strategy (Table S1, lines 1-124) |
| Date limit | Publication date 1980-01-01 to 2019-06-30 | Added to PubMed on or before 2020-10-13 |
| Records returned today | 1,421 | 787 |
| Records the review reported | 1,235 from PubMed (1,698 after combining all databases) | 2,736 after combining MEDLINE, Embase and Cochrane |
| Included studies found | **21 of 21** | **31 of 34** |

Both searches together return 1,578 distinct records (630 in both).

Why ERJ's count is higher today: PubMed keeps adding and re-indexing older records, so the same
string run years later returns more. Why JAHA's is lower: our search covers only the MEDLINE part of
a three-database search.

## The 3 JAHA studies our search misses

| Study | PMID | Treatment mentioned in PubMed record? |
|---|---|---|
| Kandolin 2011 (cardiac sarcoidosis and giant cell myocarditis as causes of heart block) | 21427276 | No: title, abstract and subject headings name no treatment |
| Muser 2018 (serial FDG-PET and prognosis) | 29610956 | No |
| Orii 2020 (cardiac MRI accuracy in complete heart block) | 32184028 | No |

All three are about cardiac sarcoidosis, but their PubMed records never mention steroids or other
immunosuppressants, so any PubMed search that requires a treatment term will miss them. JAHA most
likely found them through Embase, which indexes drugs mentioned in the full text.

They also matter for screening: from the abstract alone, a careful human or Claude would have no
evidence that these studies meet the treatment rule. They are a natural first entry in the error
analysis category "the abstract lacks the detail".

Note: Muser 2018 is in ERJ's search results (ERJ's very broad third block matches "therapy" words),
so it is in the combined pool.

## Decisions (owner, 2026-12-12)

1. **Test pool:** each review is evaluated on its own rebuilt search: ERJ on 1,421 records
   (21 included), JAHA on 787 (31 findable included). The write-up states that JAHA's set is
   PubMed-only, so its precision and work-saved figures describe a PubMed-only screen.
2. **The 3 unfindable JAHA studies:** left out of the recall denominator, named in the main results
   (not a footnote) with the reason, and screened separately as a "hard cases" side test.
3. **Search strings:** both committed with credit. Before the repo goes public, check each paper's
   licence on the journal site (see the pre-publication checklist in AGENTS.md).
