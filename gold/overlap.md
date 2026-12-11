# How far the two expert teams agree

Draft by agent, 2026-12-07. Numbers are computed from `jaha-2021.csv` and `erj-2022.csv`.
The comparison method below was approved by the owner on 2026-12-12 (see "Decisions"). Interpretation and conclusions are for the owner to write.

## The two lists

| | JAHA 2021 | ERJ 2022 |
|---|---|---|
| Studies included | 34 | 21 |
| Search end | 13 Oct 2020 | June 2019 |
| Records screened (title and abstract) | 2,736 | 1,698 |
| Kept for full-text reading | 107 | 112 |
| Treatments in scope | Corticosteroids and any immunosuppressant, including TNF-alpha inhibitors | Corticosteroids and conventional immunosuppressants; TNF-alpha inhibitors excluded |
| Minimum follow-up | 3 months | 1 year |
| Quality used to exclude studies | No (3 low-quality studies included) | Yes (good or fair only) |
| Included studies found in PubMed | 34 of 34 | 21 of 21 |

Every included study in both reviews is in PubMed, so a rebuilt PubMed search can in principle
find all of them. Different databases (Embase, Cochrane) only matter if the rebuilt search misses one.

## Overlap

- **Included by both: 15** — Yazaki 2001, Kato 2003, Chapelon-Abric 2004, Chiu 2005, Yodogawa 2013,
  Takaya 2014, Nagai S 2014, Takaya 2015 (PMID 25529542), Nagai T 2015, Orii 2015, Nagai T 2016,
  Segawa 2016, Yalagudri 2017, Padala 2017, Ballul 2019.
- **JAHA only, outside ERJ's scope: 7** — first appeared in PubMed after June 2019 (Chiba 2020,
  Rosenthal 2019, Koyanagawa 2021, Orii 2020, Medor 2020) or about TNF-alpha inhibitors, which ERJ
  excluded by design (Harper 2019, Gilotra 2021). These are not disagreements.
- **JAHA only, inside ERJ's scope: 12** — Okamoto 1999, Futamatsu 2006, Banba 2007, Kudoh 2010,
  Yodogawa 2011, Kandolin 2011, Ise 2014, Kandolin 2015 (PMID 25527698), Ahmadian 2017, Muser 2018,
  Fussner 2018, Kaida 2018.
- **ERJ only: 6** — Naruse 2014, Takaya 2015 (PMID 25743209), Kandolin 2015 (PMID 26209113),
  Myoren 2016, Chapelon-Abric 2017, Zhou 2017.

Within the shared scope (published by June 2019, no TNF-alpha inhibitor studies): 33 distinct
studies were included by at least one team, 15 by both. Overlap (Jaccard) = 15 / 33 = **0.45**.

Some of these differences may follow from the different rules (ERJ's 1-year follow-up minimum and
quality threshold; JAHA's 3-month minimum and no quality cut-off), and some studies in one list are
cited but not included by the other (e.g. JAHA cites Chapelon-Abric 2017 and Zhou 2017; ERJ cites
Ise 2014). Neither review reports an agreement statistic between its own two reviewers.

## Decisions (owner, 2026-12-12)

1. **Shared scope:** a study is in scope for both reviews if it first appeared in PubMed on or before
   30 June 2019 and is not a TNF-alpha inhibitor study. Result: 33 studies, 15 included by both.
   Caveat for the write-up: ERJ's 1-year follow-up and quality rules are not applied, so 0.45 likely
   understates agreement under identical rules. A follow-up-rule refinement can be added later.
2. **Agreement measure:** headline is the overlap of included lists with plain counts ("of 33 studies
   either team kept, both kept 15"). Cohen's kappa over the rebuilt record set is reported as a
   secondary, clearly approximate figure, with a caveat (records one team never saw count as its
   exclusions; many easy shared exclusions inflate kappa).
3. The abstract-stage correct answers remain unknown; only final inclusions are used.
