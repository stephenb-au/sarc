// Agreement between included lists: the two expert teams, and Claude against one team.
import { isIncluded, type ScoredRecord } from "./metrics.ts";
import { cohenKappa, type KappaResult, type TwoByTwo } from "./stats.ts";

/** Shared scope of the two reviews (owner decision 2026-12-12, gold/overlap.md). */
export const SHARED_SCOPE = { enteredPubmedOnOrBefore: "2019-06-30", excludes: "TNF-alpha inhibitor studies" } as const;

/** True when the gold CSV `notes` column marks a TNF-alpha inhibitor study. */
export const isTnfFlagged = (notes: string) => /TNF-alpha inhibitor study/i.test(notes);

export function inSharedScope(entrezDate: string | null | undefined, tnfFlagged: boolean): boolean {
  if (!entrezDate) throw new Error("inSharedScope: missing PubMed entry date");
  return entrezDate <= SHARED_SCOPE.enteredPubmedOnOrBefore && !tnfFlagged;
}

export interface Overlap {
  /** Included by at least one list. */
  either: number;
  both: number;
  onlyA: number;
  onlyB: number;
  /** both / either (Jaccard); null when either is 0. */
  jaccard: number | null;
}

export function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): Overlap {
  const both = [...a].filter((p) => b.has(p)).length;
  const either = new Set([...a, ...b]).size;
  return { either, both, onlyA: a.size - both, onlyB: b.size - both, jaccard: either ? both / either : null };
}

/** Cohen's kappa over `universe`, a record counting as "excluded" by a list that does not hold it. */
export function setKappa(universe: Iterable<string>, a: ReadonlySet<string>, b: ReadonlySet<string>): { table: TwoByTwo; records: number } & KappaResult {
  const t: TwoByTwo = { both: 0, onlyA: 0, onlyB: 0, neither: 0 };
  let records = 0;
  for (const p of new Set(universe)) {
    records++;
    const inA = a.has(p);
    const inB = b.has(p);
    if (inA && inB) t.both++;
    else if (inA) t.onlyA++;
    else if (inB) t.onlyB++;
    else t.neither++;
  }
  return { table: t, records, ...cohenKappa(t) };
}

export interface GoldStudy {
  pmid: string;
  tnf: boolean;
}

export interface HumanAgreementInput {
  a: { id: string; studies: readonly GoldStudy[] };
  b: { id: string; studies: readonly GoldStudy[] };
  /** PubMed entry date (YYYY-MM-DD) for every gold PMID and every universe record. */
  entrez: ReadonlyMap<string, string | null>;
  /** Records for the approximate kappa: both pinned pools plus every gold PMID. */
  universe: readonly string[];
}

export function humanAgreement(input: HumanAgreementInput) {
  const tnf = new Set([...input.a.studies, ...input.b.studies].filter((s) => s.tnf).map((s) => s.pmid));
  const scoped = (p: string) => inSharedScope(input.entrez.get(p), tnf.has(p));
  const a = new Set(input.a.studies.map((s) => s.pmid).filter(scoped));
  const b = new Set(input.b.studies.map((s) => s.pmid).filter(scoped));
  const allGold = new Set([...input.a.studies, ...input.b.studies].map((s) => s.pmid));
  const universe = [...new Set([...input.universe, ...allGold])].filter(scoped);
  return {
    scope: SHARED_SCOPE,
    teams: { a: input.a.id, b: input.b.id },
    goldStudies: allGold.size,
    outOfScope: { enteredAfterCutoff: [...allGold].filter((p) => (input.entrez.get(p) ?? "") > SHARED_SCOPE.enteredPubmedOnOrBefore).length, tnfFlagged: tnf.size },
    overlap: overlap(a, b),
    approximateKappa: setKappa(universe, a, b),
  };
}

/**
 * Claude's screened-in records against one team's included list, the same way as the human
 * figures: overlap of the two "included" sets, and Cohen's kappa over the records screened, both
 * over all the run's records and within the shared scope.
 */
export function teamAgreement(records: readonly ScoredRecord[], gold: ReadonlySet<string>, scoped: (pmid: string) => boolean) {
  const calc = (rs: readonly ScoredRecord[]) => {
    const claude = new Set(rs.filter(isIncluded).map((r) => r.pmid));
    const team = new Set(rs.map((r) => r.pmid).filter((p) => gold.has(p)));
    return { records: rs.length, overlap: overlap(claude, team), kappa: setKappa(rs.map((r) => r.pmid), claude, team) };
  };
  return { allRecords: calc(records), sharedScope: calc(records.filter((r) => scoped(r.pmid))) };
}
