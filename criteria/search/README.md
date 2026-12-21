# Search strings

Each file is the PubMed search used to rebuild one review's search results. The first lines of each
file give the source.

| Review | File | Licence of the source paper |
|---|---|---|
| ERJ 2022 | `erj-2022.pubmed.txt` | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) |
| JAHA 2021 | not included, see below | [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/) |
| Cutaneous 2026 | `cutaneous-2026.pubmed.txt` | CC BY-NC 4.0 |
| Hypophysitis 2026 | `hypophysitis-2026.pubmed.txt` | CC BY 4.0 |

**JAHA 2021.** This project translated the authors' MEDLINE search into a PubMed search. The paper's
licence does not allow adapted versions to be shared, so the translation is not in this repository.
The original search is in the paper's supplement, Table S1
([doi 10.1161/JAHA.121.021183](https://doi.org/10.1161/JAHA.121.021183)). The list of records it found
is in `gold/pools/jaha-2021.pmids.txt`, so every result can still be reproduced:
`pnpm sarc fetch --pool jaha-2021`.
