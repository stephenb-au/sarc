// Metric files (results/metrics/*.json, numbers and ids only) and the generated SUMMARY.md.
import { teamAgreement, humanAgreement } from "./agreement.ts";
import type { Consistency } from "./consistency.ts";
import { errorRows, type RecordMeta } from "./error-analysis.ts";
import { evaluate, evaluateExcludingPassThrough, type Evaluation, type ScoredRecord } from "./metrics.ts";

export interface RunInfo {
  runId: string;
  review: string;
  model: string;
  mode: string;
  criteriaSha256: string;
  promptTemplateSha256: string;
  systemPromptSha256: string;
  selectedSha256: string;
}

export interface Cost {
  actualUsd: number;
  records: number;
  sent: number;
  usdPer1000Records: number | null;
  usdPer1000Sent: number | null;
}

export interface PerRecord {
  pmid: string;
  decision: string;
  source: ScoredRecord["source"];
  score: number | null;
}

export interface SetMetrics {
  records: { inRun: number; evaluated: number; outsidePool: number; passThrough: number; failed: number };
  /** Gold studies of the review in its pinned pool (the recall denominator for a full run). */
  goldInPool: number;
  all: Evaluation;
  excludingPassThrough: ReturnType<typeof evaluateExcludingPassThrough>;
  agreementWithTeam: ReturnType<typeof teamAgreement>;
  /** Decisions on the hard-case PMIDs present in the run (decision and score only). */
  hardCases: { criteriaReview: string; records: PerRecord[] } | null;
  /** Title-only side test: every record's decision and score. */
  perRecord: PerRecord[] | null;
  errorAnalysis: { file: string; falseNegatives: number; falsePositives: number; falsePositivesExported: number; seed: number };
  notes: string[];
}

export interface RunMetricsFile {
  kind: "run";
  id: string;
  run: RunInfo;
  cost: Cost;
  metrics: SetMetrics;
}

export interface VoteMetricsFile {
  kind: "vote";
  id: string;
  review: string;
  model: string;
  mode: string;
  runs: RunInfo[];
  consistency: Consistency;
  cost: { totalUsd: number; meanUsdPer1000Records: number | null };
  vote: SetMetrics;
}

export type HumanMetricsFile = { kind: "humans"; id: "humans"; expected: { either: number; both: number } } & ReturnType<typeof humanAgreement>;

export type MetricsFile = RunMetricsFile | VoteMetricsFile | HumanMetricsFile;

const perRecord = (r: ScoredRecord): PerRecord => ({ pmid: r.pmid, decision: r.decision, source: r.source, score: r.score });

export interface SetInput {
  id: string;
  /** Every record in the run (or the vote). */
  records: readonly ScoredRecord[];
  /** The review's pinned pool: metrics use only records in it. */
  pool: ReadonlySet<string>;
  /** The review's included studies. */
  gold: ReadonlySet<string>;
  hardCases: ReadonlySet<string>;
  review: string;
  mode: string;
  scoped: (pmid: string) => boolean;
  meta: (pmid: string) => RecordMeta;
  errorFile: string;
}

export function buildSetMetrics(input: SetInput) {
  const evaluated = input.records.filter((r) => input.pool.has(r.pmid));
  const gold = new Set([...input.gold].filter((p) => input.pool.has(p)));
  const all = evaluate(evaluated, gold);
  const errors = errorRows(evaluated, gold, input.meta);
  const notes: string[] = [];
  if (all.recall.value === null) notes.push("recall undefined: no included studies among the evaluated records");
  if (all.gold < gold.size) notes.push(`sample: ${all.gold} of ${gold.size} included studies in the pool are among these records`);
  const hard = input.records.filter((r) => input.hardCases.has(r.pmid));
  const metrics: SetMetrics = {
    records: {
      inRun: input.records.length,
      evaluated: evaluated.length,
      outsidePool: input.records.length - evaluated.length,
      passThrough: evaluated.filter((r) => r.source === "pass_through").length,
      failed: evaluated.filter((r) => r.source === "failed").length,
    },
    goldInPool: gold.size,
    all,
    excludingPassThrough: evaluateExcludingPassThrough(evaluated, gold),
    agreementWithTeam: teamAgreement(evaluated, gold, input.scoped),
    hardCases: hard.length ? { criteriaReview: input.review, records: hard.map(perRecord) } : null,
    perRecord: input.mode === "title_only" ? input.records.map(perRecord) : null,
    errorAnalysis: { file: input.errorFile, falseNegatives: errors.falseNegatives, falsePositives: errors.falsePositives, falsePositivesExported: errors.falsePositivesExported, seed: errors.seed },
    notes,
  };
  return { metrics, errorRows: errors.rows };
}

// ---------- SUMMARY.md ----------

const pct = (x: number | null | undefined, dp = 1) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(dp)}%`);
const num = (x: number | null | undefined, dp = 2) => (x === null || x === undefined ? "n/a" : x.toFixed(dp));
const ci = (p: { value: number | null; ci95: [number, number] | null; k: number; n: number }) =>
  p.value === null ? "undefined (0 gold)" : `${pct(p.value)} (${pct(p.ci95![0])}-${pct(p.ci95![1])}); ${p.k}/${p.n}`;
const prop = (p: { value: number | null; k: number; n: number }) => (p.value === null ? "n/a" : `${pct(p.value)} (${p.k}/${p.n})`);
const wssCell = (e: Evaluation) => (e.wss95 ? `${pct(e.wss95.worst.wss)} / ${pct(e.wss95.best.wss)}` : "n/a");
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;

function modelLabel(f: RunMetricsFile | VoteMetricsFile) {
  return f.kind === "run" ? f.run.model.replace(/^claude-/, "") : `${f.model.replace(/^claude-/, "")}, majority of ${f.runs.length}`;
}

export function renderSummary(files: readonly MetricsFile[]): string {
  const sets = files.filter((f): f is RunMetricsFile | VoteMetricsFile => f.kind !== "humans").sort((a, b) => a.id.localeCompare(b.id));
  const humans = files.find((f): f is HumanMetricsFile => f.kind === "humans");
  const m = (f: RunMetricsFile | VoteMetricsFile) => (f.kind === "run" ? f.metrics : f.vote);
  const review = (f: RunMetricsFile | VoteMetricsFile) => (f.kind === "run" ? f.run.review : f.review);
  const mode = (f: RunMetricsFile | VoteMetricsFile) => (f.kind === "run" ? f.run.mode : f.mode);
  const cost = (f: RunMetricsFile | VoteMetricsFile) => (f.kind === "run" ? f.cost.usdPer1000Records : f.cost.meanUsdPer1000Records);

  const out: string[] = [
    "# Metrics summary",
    "",
    "Generated by `pnpm sarc score`; do not edit by hand. Numbers and definitions only: findings and",
    "conclusions are written by the owner in README.md and EVALUATION.md. Definitions are at the end.",
    "",
    "## Screening runs",
    "",
  ];
  if (!sets.length) out.push("No runs scored yet.", "");
  else {
    out.push(
      row(["Id", "Review", "Model", "Mode", "Records", "Gold", "Recall (95% CI)", "Missed gold", "Precision, lower bound (95% CI)", "Work saved at decisions", "WSS@95 worst / best", "US$ per 1,000 records"]),
      row(Array(12).fill("---")),
    );
    for (const f of sets) {
      const e = m(f).all;
      out.push(row([`\`${f.id}\``, review(f), modelLabel(f), mode(f), e.records, e.gold, ci(e.recall), e.missedGold.length ? e.missedGold.join(", ") : "none", ci(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e), num(cost(f), 3)]));
    }
    out.push("", "## Same runs without the no-abstract (pass-through) records", "");
    out.push(row(["Id", "Records", "Gold", "Gold among pass-through", "Recall (95% CI)", "Precision, lower bound", "Work saved at decisions", "WSS@95 worst / best"]), row(Array(8).fill("---")));
    for (const f of sets) {
      const e = m(f).excludingPassThrough;
      out.push(row([`\`${f.id}\``, e.records, e.gold, e.goldAmongPassThrough, ci(e.recall), prop(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e)]));
    }
    out.push("");
  }

  const votes = sets.filter((f): f is VoteMetricsFile => f.kind === "vote");
  out.push("## Repeated runs", "");
  if (!votes.length) out.push("No repeated runs scored yet.", "");
  else {
    out.push(
      "Headline figures for repeated runs are the mean over runs, with min-max (owner decision 2026-12-13).",
      "The majority-vote rows in the tables above are secondary.",
      "",
      row(["Id", "Runs", "Records", "Recall mean (min-max)", "Precision, lower bound, mean (min-max)", "Work saved at decisions mean (min-max)", "WSS@95 worst, mean (min-max)"]),
      row(Array(7).fill("---")),
    );
    const mm = (x: { mean: number | null; min: number | null; max: number | null }) => `${pct(x.mean)} (${pct(x.min)}-${pct(x.max)})`;
    for (const f of votes) {
      const c = f.consistency;
      out.push(row([`\`${f.id}\``, c.runs, c.records, mm(c.recall), mm(c.precisionLowerBound), mm(c.workSavedAtDecisions), mm(c.wss95Worst)]));
    }
    out.push(
      "",
      "Consistency between runs:",
      "",
      row(["Id", "Same decision in every run", "Same side (in/out) in every run", "Fleiss' kappa", "Records that flip", "Score spread median / 90th pct"]),
      row(Array(6).fill("---")),
    );
    for (const f of votes) {
      const c = f.consistency;
      out.push(row([`\`${f.id}\``, pct(c.sameDecisionAllRuns), pct(c.sameScreeningAllRuns), num(c.fleissKappa.kappa, 3), c.flips.count, `${num(c.scoreSpread.median, 1)} / ${num(c.scoreSpread.p90, 1)}`]));
    }
    out.push("");
  }

  out.push("## Agreement between the two expert teams", "");
  if (!humans) out.push("Not computed yet (`pnpm sarc score --humans`).", "");
  else {
    const o = humans.overlap;
    const k = humans.approximateKappa;
    out.push(
      `Shared scope: entered PubMed on or before ${humans.scope.enteredPubmedOnOrBefore}; ${humans.scope.excludes} left out.`,
      "",
      row(["Measure", "Value"]),
      row(["---", "---"]),
      row(["Studies either team included (in scope)", o.either]),
      row(["Included by both", o.both]),
      row([`${humans.teams.a} only`, o.onlyA]),
      row([`${humans.teams.b} only`, o.onlyB]),
      row(["Overlap (both / either)", num(o.jaccard, 2)]),
      row(["Cohen's kappa, approximate (secondary)", `${num(k.kappa, 3)} over ${k.records} records`]),
      "",
      "Kappa caveat (gold/overlap.md): records one team never saw count as that team's exclusions, and many",
      "easy shared exclusions inflate kappa. ERJ's 1-year follow-up and quality rules are not applied to the",
      "shared scope, so the overlap figure is computed under rules that differ between the teams.",
      "",
    );
  }

  out.push("## Claude against the review team", "");
  if (!sets.length) out.push("No runs scored yet.", "");
  else {
    out.push(row(["Id", "Team", "Scope", "Records", "Claude included", "Team included", "Both", "Overlap", "Cohen's kappa (approx.)"]), row(Array(9).fill("---")));
    for (const f of sets) {
      const a = m(f).agreementWithTeam;
      for (const [label, s] of [["all records", a.allRecords], ["shared scope", a.sharedScope]] as const) {
        out.push(row([`\`${f.id}\``, review(f), label, s.records, s.overlap.both + s.overlap.onlyA, s.overlap.both + s.overlap.onlyB, s.overlap.both, num(s.overlap.jaccard, 3), num(s.kappa.kappa, 3)]));
      }
    }
    out.push("");
  }

  const side = sets.flatMap((f) => {
    const h = m(f).hardCases;
    return h ? h.records.map((r) => ({ f, r, criteria: h.criteriaReview })) : [];
  });
  const titleOnly = sets.filter((f) => mode(f) === "title_only");
  out.push("## Hard cases and side tests", "");
  if (!side.length && !titleOnly.length) out.push("None scored yet.", "");
  if (side.length) {
    out.push("Hard cases (JAHA included studies the rebuilt search does not find): decision and score only.", "");
    out.push(row(["Id", "Criteria used", "PMID", "Decision", "Source", "Score"]), row(Array(6).fill("---")));
    for (const x of side) out.push(row([`\`${x.f.id}\``, x.criteria, x.r.pmid, x.r.decision, x.r.source, x.r.score === null ? "n/a" : num(x.r.score, 1)]));
    out.push("");
  }
  if (titleOnly.length) {
    out.push("Title-only side tests: per-record decisions and scores are in each run's metrics file.", "");
  }

  out.push(
    "## Definitions",
    "",
    "- **Records:** the run's records that are in the review's pinned record set (`gold/pools/<review>.pmids.txt`). Records outside it are not counted. Hard-case decisions are listed separately, and a hard case that is in the pool is also counted there as an ordinary record.",
    "- **Gold:** the review's included studies (`gold/<review>.csv`) among those records.",
    "- **Included (screened in):** Claude answered include or unsure, gave no valid answer after a retry, or the record has no abstract and passed through unscreened. All other records are excluded (screened out).",
    "- **TP, FP, FN, TN:** gold and included; not gold and included; gold and excluded; not gold and excluded.",
    "- **Recall:** TP / (TP + FN), the share of the review's included studies that Claude kept. Undefined when there are no gold records. 95% CI: Wilson score interval.",
    "- **Precision, lower bound:** TP / (TP + FP). The gold lists hold full-text decisions, so records rightly kept at the abstract stage count as FP; true abstract-stage precision is at least this. 95% CI: Wilson.",
    "- **Work saved at decisions:** (TN + FN) / N, the share of records a person would not read if they read only what Claude kept.",
    "- **WSS@95 (work saved over sampling at 95% recall):** records ranked with unscored records (pass-through, no valid answer) first and always read, then by Claude's inclusion score from high to low. The cut is the shortest top part of the ranking that holds at least 95% of gold records (rounded up). WSS@95 = (TN + FN) / N - 0.05 at that cut. Records sharing the score at the cut are ordered gold-last (worst) and gold-first (best). Headline tables use the worst case (owner decision 2026-12-13).",
    "- **US$ per 1,000 records:** actual cost from the run manifest (Batch API prices) divided by records selected, times 1,000. For repeated runs, the mean over runs.",
    "- **Same decision / same side in every run:** share of records with the identical include/unsure/exclude answer, or the same in/out outcome, in all runs.",
    "- **Fleiss' kappa:** agreement among the runs on in/out, corrected for chance (runs as raters).",
    "- **Records that flip:** records screened in by some runs and out by others.",
    "- **Score spread:** for each record scored in every run, highest minus lowest score.",
    "- **Majority vote:** a record is included when at least half the runs included it (ties count as include); its ranking score is the mean of the runs' scores.",
    "- **Overlap:** studies included by both lists divided by studies included by either (Jaccard index).",
    "- **Cohen's kappa (approximate):** agreement on include/exclude over a set of records, corrected for chance, where a record not in a list counts as excluded by it.",
    "- **Shared scope:** entered PubMed on or before 30 June 2019 and not a TNF-alpha inhibitor study (owner decision, 2026-12-12).",
    "",
  );
  return out.join("\n");
}
