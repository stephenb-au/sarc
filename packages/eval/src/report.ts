// Metric files (results/metrics/*.json, numbers and ids only) and the generated SUMMARY.md.
import { teamAgreement, humanAgreement } from "./agreement.ts";
import type { Consistency } from "./consistency.ts";
import { countStudies, ERROR_CATEGORIES, errorRows, FP_SAMPLE_SIZE, NO_ABSTRACT_NOTE, type CategoryCounts, type Counts, type RecordMeta } from "./error-analysis.ts";
import { evaluate, evaluateExcludingPassThrough, type Evaluation, type ScoredRecord } from "./metrics.ts";
import type { Spread } from "./stats.ts";
import type { ArmSummary, ThinkingComparison } from "./thinking.ts";

export interface RunInfo {
  runId: string;
  review: string;
  /** Pinned record set the run selected from (the review's own pool, or e.g. the hard cases). */
  pool: string;
  model: string;
  mode: string;
  criteriaSha256: string;
  promptTemplateSha256: string;
  systemPromptSha256: string;
  selectedSha256: string;
  /** --sample size, or null for a full selection. */
  sample?: number | null;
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
  pool: string;
  runs: RunInfo[];
  consistency: Consistency;
  /** Claude vs the review team per run, then mean (min-max) over runs. */
  agreementMeanOfRuns: Record<"allRecords" | "sharedScope", { overlap: Spread; kappa: Spread }>;
  cost: { totalUsd: number; meanUsdPer1000Records: number | null };
  vote: SetMetrics;
}

export type HumanMetricsFile = { kind: "humans"; id: "humans"; expected: { either: number; both: number } } & ReturnType<typeof humanAgreement>;

export interface ThinkingMetricsFile {
  kind: "thinking";
  id: string;
  model: string;
  /** Settings of the thinking-on runs (the original thinking-off runs are the brief 004 main runs; arms (b) and (d) use their settings). */
  onSettings: { thinking: string; effort: string; maxTokens: number };
  selection: Record<string, { pool: string; criteriaSha256: string; records: number; offRuns: string[]; controlRuns: string[]; onRuns: string[]; pairedOffRuns: string[]; pairedOnRuns: string[] }>;
  perReview: Record<string, ThinkingComparison>;
  combined: ThinkingComparison;
}

export type MetricsFile = RunMetricsFile | VoteMetricsFile | HumanMetricsFile | ThinkingMetricsFile;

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
const mmPct = (x: Spread) => (x.mean === null ? "n/a" : `${pct(x.mean)} (${pct(x.min)}-${pct(x.max)})`);
const mmNum = (x: Spread, dp = 3) => (x.mean === null ? "n/a" : `${num(x.mean, dp)} (${num(x.min, dp)}-${num(x.max, dp)})`);
const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
const head = (cells: string[]) => [row(cells), row(cells.map(() => "---"))];
const short = (model: string) => model.replace(/^claude-/, "");
const setLabel = (review: string, pool: string) => (pool === review ? review : `${review} rules on ${pool}`);
/** Vote ids end in a hash of their runs; without it, versions of the same set sort together. */
const stem = (id: string) => id.replace(/-vote\d+-[0-9a-f]{8}$/, "");

function errorCategorySection(counts: readonly CategoryCounts[]): string[] {
  const out = ["## Error categories", ""];
  if (!counts.length) return [...out, "No errors categorised yet.", ""];
  const types = ["FN", "FP"] as const;
  const anyUncategorised = counts.some((c) => types.some((t) => c.byType[t].uncategorised > 0));
  const cells = (c: Counts) => [c.rows, ...ERROR_CATEGORIES.map((k) => c.categories[k]), ...(anyUncategorised ? [c.uncategorised] : []), c.noAbstract];
  const sum = (parts: Counts[]) => parts.map(cells).reduce((a, b) => a.map((x, i) => x + b[i]!));
  out.push(
    "Each row of an error export is one record in one run, so the same study can be counted under several runs.",
    "The \"Distinct studies\" lines count each study (PMID) once across these runs. A study with different",
    "categories, or with both error types, in different runs counts once under each.",
    "",
    "- FN (missed gold records) are all listed; FP (kept records not in the gold list) are a random sample of up to " + FP_SAMPLE_SIZE + " per run.",
    "- Categories were proposed by Claude chat and decided by the owner (see `docs/decisions.md`).",
    `- "abstract lacks detail" includes the no-abstract records kept automatically; the last column gives that part separately (notes starting "${NO_ABSTRACT_NOTE}").`,
    "",
    ...head(["Id", "Type", "Rows", ...ERROR_CATEGORIES, ...(anyUncategorised ? ["not categorised yet"] : []), "of \"abstract lacks detail\": no abstract, kept automatically"]),
  );
  for (const c of counts) for (const t of types) if (c.byType[t].rows) out.push(row([`\`${c.id}\``, t, ...cells(c.byType[t])]));
  for (const t of types) out.push(row(["**Total**", t, ...sum(counts.map((c) => c.byType[t]))]));
  out.push(row(["**Total**", "FN + FP", ...sum(counts.flatMap((c) => types.map((t) => c.byType[t])))]));
  const annotated = counts.flatMap((c) => c.annotated);
  for (const t of types) out.push(row(["**Distinct studies**", t, ...cells(countStudies(annotated.filter((r) => r.errorType === t)))]));
  out.push(row(["**Distinct studies**", "FN or FP", ...cells(countStudies(annotated))]), "");
  return out;
}

/** `versions`: criteria version by criteria sha256 (criteria/versions.json); an unlisted file shows as its short hash. */
export function renderSummary(files: readonly MetricsFile[], categories: readonly CategoryCounts[] = [], versions: ReadonlyMap<string, number> = new Map()): string {
  const version = (sha: string) => (versions.has(sha) ? `v${versions.get(sha)}` : sha.slice(0, 8));
  const voteVersion = (f: VoteMetricsFile) => version(f.runs[0]!.criteriaSha256);
  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  const runs = files.filter((f): f is RunMetricsFile => f.kind === "run").sort(byId);
  const votes = files.filter((f): f is VoteMetricsFile => f.kind === "vote").sort((a, b) => stem(a.id).localeCompare(stem(b.id)) || voteVersion(a).localeCompare(voteVersion(b)) || byId(a, b));
  const humans = files.find((f): f is HumanMetricsFile => f.kind === "humans");
  const poolOf = (f: RunMetricsFile) => f.run.pool ?? f.run.review;

  const out: string[] = [
    "# Metrics summary",
    "",
    "Generated by `pnpm sarc score`; do not edit by hand. Numbers and definitions only: findings and",
    "conclusions are written by the owner in README.md and EVALUATION.md. Definitions are at the end.",
    "",
    "## Headline: mean over repeated runs",
    "",
    "Mean over the runs, with the lowest and highest run in brackets (owner decision 2026-12-13). WSS@95",
    "is the worst case for tied scores, with the best case alongside. Criteria: the version of the review's",
    "criteria file the runs used (`criteria/versions.json`; changes are listed in each file).",
    "",
  ];
  if (!votes.length) out.push("No repeated runs scored yet.", "");
  else {
    out.push(...head(["Record set", "Criteria", "Model", "Mode", "Runs", "Records", "Gold", "Recall", "Precision, lower bound", "Work saved at decisions", "WSS@95 worst", "WSS@95 best", "US$ per 1,000 records"]));
    for (const f of votes) {
      const c = f.consistency;
      out.push(row([setLabel(f.review, f.pool), voteVersion(f), short(f.model), f.mode, c.runs, c.records, f.vote.all.gold, mmPct(c.recall), mmPct(c.precisionLowerBound), mmPct(c.workSavedAtDecisions), mmPct(c.wss95Worst), mmPct(c.wss95Best), num(f.cost.meanUsdPer1000Records, 3)]));
    }
    out.push(
      "",
      "## Majority vote across the runs (secondary)",
      "",
      ...head(["Id", "Record set", "Criteria", "Model", "Records", "Gold", "Recall (95% CI)", "Missed gold", "Precision, lower bound (95% CI)", "Work saved at decisions", "WSS@95 worst / best"]),
    );
    for (const f of votes) {
      const e = f.vote.all;
      out.push(row([`\`${f.id}\``, setLabel(f.review, f.pool), voteVersion(f), short(f.model), e.records, e.gold, ci(e.recall), e.missedGold.join(", ") || "none", ci(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e)]));
    }
    out.push("", "Majority vote without the no-abstract (pass-through) records:", "", ...head(["Id", "Criteria", "Records", "Gold", "Gold among pass-through", "Recall (95% CI)", "Precision, lower bound", "Work saved at decisions", "WSS@95 worst / best"]));
    for (const f of votes) {
      const e = f.vote.excludingPassThrough;
      out.push(row([`\`${f.id}\``, voteVersion(f), e.records, e.gold, e.goldAmongPassThrough, ci(e.recall), prop(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e)]));
    }
    out.push("", "## Consistency between runs", "", ...head(["Id", "Criteria", "Runs", "Records", "Same decision in every run", "Same side (in/out) in every run", "Fleiss' kappa", "Records that flip", "Score spread median / 90th pct"]));
    for (const f of votes) {
      const c = f.consistency;
      out.push(row([`\`${f.id}\``, voteVersion(f), c.runs, c.records, pct(c.sameDecisionAllRuns), pct(c.sameScreeningAllRuns), num(c.fleissKappa.kappa, 3), c.flips.count, `${num(c.scoreSpread.median, 1)} / ${num(c.scoreSpread.p90, 1)}`]));
    }
    out.push("");
  }

  const fullVotes = votes.filter((f) => f.pool === f.review && f.mode === "abstract");
  const inVote = new Set(votes.flatMap((v) => v.runs.map((r) => r.runId)));
  const singleFull = runs.filter((f) => poolOf(f) === f.run.review && f.run.mode === "abstract" && (f.run.sample ?? null) === null && !inVote.has(f.id));
  out.push("## Single full-review runs (not repeated)", "");
  if (!singleFull.length) out.push("None scored yet.", "");
  else {
    out.push(...head(["Id", "Review", "Criteria", "Model", "Records", "Gold", "Recall (95% CI)", "Missed gold", "Precision, lower bound (95% CI)", "Work saved at decisions", "WSS@95 worst / best", "US$ per 1,000 records"]));
    for (const f of singleFull) {
      const e = f.metrics.all;
      out.push(row([`\`${f.id}\``, f.run.review, version(f.run.criteriaSha256), short(f.run.model), e.records, e.gold, ci(e.recall), e.missedGold.join(", ") || "none", ci(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e), num(f.cost.usdPer1000Records, 3)]));
    }
    out.push("");
  }

  const runDates = (fs: ThinkingMetricsFile[], arm: "offRuns" | "controlRuns" | "onRuns" | "pairedOffRuns" | "pairedOnRuns") =>
    [...new Set(fs.flatMap((f) => Object.values(f.selection).flatMap((s) => s[arm])).map((id) => id.replace(/^.*-(\d{4})(\d{2})(\d{2})-\d{6}Z$/, "$1-$2-$3")))].sort().join(", ");
  const thoughtCell = ({ responsesWithThinking: t }: ArmSummary) => (t.of ? `${pct(t.count / t.of)} (${t.count}/${t.of})` : "n/a");
  const thinking = files.filter((f): f is ThinkingMetricsFile => f.kind === "thinking").sort(byId);
  out.push("## Thinking-on side test", "");
  if (!thinking.length) out.push("Not run yet.", "");
  else {
    out.push(
      "Records whose in/out decision differed across the five thinking-off runs (plus a random top-up where a",
      "model had fewer than 40), 40 per model. Five arms on the same records, five runs each:",
      "",
      "- **(a) Off, original:** the five main thinking-off runs, restricted to these records. The records were",
      "  chosen because these runs disagreed on them, so their consistency here is low by construction.",
      "- **(b) Off, fresh (control):** five new thinking-off runs with the same settings as (a).",
      "- **(c) On:** five runs with the thinking setting on.",
      "- **(d) Off and (e) on, side by side:** five new runs of each, with the settings of (b) and (c),",
      "  submitted alternately.",
      "",
      "**(d) vs (e) is the comparison that isolates the setting:** neither arm was used to choose the records,",
      "and both ran at the same time (chosen as the main comparison before these runs were made).",
      "(b) vs (c) is also free of the selection, but those arms ran on different dates. (a) vs (c) mixes the",
      "setting with the way the records were chosen.",
      `Run dates (UTC): (a) ${runDates(thinking, "offRuns")}; (b) ${runDates(thinking, "controlRuns")}; (c) ${runDates(thinking, "onRuns")}; (d) ${runDates(thinking, "pairedOffRuns")}; (e) ${runDates(thinking, "pairedOnRuns")}. Criteria version in every arm: ${[...new Set(thinking.flatMap((f) => Object.values(f.selection).map((s) => version(s.criteriaSha256))))].sort().join(", ")}.`,
      "",
      ...head(["Model", "Set", "Records", "Arm", "Same decision in every run", "Same side in every run", "Records that flip", "Fleiss' kappa", "Majority vote screened in", "Responses with a thinking block", "Output tokens per record", "US$ per record"]),
    );
    for (const f of thinking) {
      const sets: [string, ThinkingComparison][] = [...Object.entries(f.perReview), ["both reviews", f.combined]];
      for (const [label, c] of sets) {
        for (const [arm, a] of [["(a) off, original", c.off], ["(b) off, fresh", c.control], ["(c) on", c.on], ["(d) off, side by side", c.pairedOff], ["(e) on, side by side", c.pairedOn]] as const) {
          out.push(row([short(f.model), label, c.records, arm, pct(a.sameDecisionAllRuns), pct(a.sameScreeningAllRuns), a.flips, num(a.fleissKappa.kappa, 3), a.voteScreenedIn, thoughtCell(a), num(a.meanOutputTokensPerRecord, 0), num(a.meanCostUsdPerRecord, 5)]));
        }
      }
    }
    out.push("", "Majority-vote changes, both reviews together:", "", ...head(["Model", "Comparison", "Records", "Records whose majority vote changed side", "Out with thinking off, in with it on", "In with thinking off, out with it on"]));
    for (const f of thinking) {
      const c = f.combined;
      for (const [label, v] of [["(d) vs (e)", c.voteChangedPaired], ["(b) vs (c)", c.voteChangedFromControl], ["(a) vs (c)", c.voteChanged]] as const) {
        out.push(row([short(f.model), label, c.records, v.count, v.offOutOnIn, v.offInOnOut]));
      }
    }
    const gold = thinking.map((f) => `${short(f.model)} ${f.combined.gold.map((g) => `${g.pmid} (a) ${g.offIncluded}/${g.runs}, (b) ${g.controlIncluded}/${g.runs}, (c) ${g.onIncluded}/${g.runs}, (d) ${g.pairedOffIncluded}/${g.runs}, (e) ${g.pairedOnIncluded}/${g.runs}`).join("; ") || "none"}`);
    out.push("", `Gold records among the selected ones (runs that included them, per arm): ${gold.join("; ")}.`);
    for (const f of thinking.filter((f) => f.combined.on.responsesWithThinking.count + f.combined.pairedOn.responsesWithThinking.count === 0)) {
      out.push("", `${short(f.model)}: no thinking-on response contained a thinking block, so its thinking-off and thinking-on arms differ in the request setting only, not in whether the model reasoned first.`);
    }
    out.push("", `Thinking-on settings: ${thinking.map((f) => `${short(f.model)} thinking ${f.onSettings.thinking}, effort ${f.onSettings.effort}, max_tokens ${f.onSettings.maxTokens}`).join("; ")}.`, "");
  }

  out.push("## Agreement between the two expert teams", "");
  if (!humans) out.push("Not computed yet (`pnpm sarc score --humans`).", "");
  else {
    const o = humans.overlap;
    const k = humans.approximateKappa;
    out.push(
      `Shared scope: entered PubMed on or before ${humans.scope.enteredPubmedOnOrBefore}; ${humans.scope.excludes} left out.`,
      "",
      ...head(["Measure", "Value"]),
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

  // Hard cases: every individual run that holds a hard-case PMID, grouped by criteria and model.
  const groups = new Map<string, { criteria: string; version: string; model: string; perPmid: Map<string, { runs: number; included: number; scores: number[] }> }>();
  for (const f of runs) {
    const h = f.metrics.hardCases;
    if (!h) continue;
    const v = version(f.run.criteriaSha256);
    const key = `${h.criteriaReview}|${v}|${f.run.model}`;
    const g = groups.get(key) ?? { criteria: h.criteriaReview, version: v, model: f.run.model, perPmid: new Map() };
    for (const r of h.records) {
      const p = g.perPmid.get(r.pmid) ?? { runs: 0, included: 0, scores: [] };
      p.runs++;
      if (r.decision !== "exclude") p.included++;
      if (r.score !== null) p.scores.push(r.score);
      g.perPmid.set(r.pmid, p);
    }
    groups.set(key, g);
  }
  out.push("## Hard cases", "");
  if (!groups.size) out.push("None scored yet.", "");
  else {
    out.push(
      "JAHA included studies that the rebuilt PubMed search does not find, screened directly. Decisions and",
      "scores only, over every run that held them (the brief 002 pilots used ERJ's criteria).",
      "",
      ...head(["Criteria used", "Version", "Model", "PMID", "Runs", "Included in", "Scores"]),
    );
    for (const g of [...groups.values()].sort((a, b) => `${a.criteria}${a.model}${a.version}`.localeCompare(`${b.criteria}${b.model}${b.version}`))) {
      for (const [pmid, p] of [...g.perPmid].sort(([a], [b]) => Number(a) - Number(b))) {
        out.push(row([g.criteria, g.version, short(g.model), pmid, p.runs, p.included, p.scores.map((s) => num(s, 0)).join(", ") || "n/a"]));
      }
    }
    out.push("");
  }

  const titleOnly = runs.filter((f) => f.run.mode === "title_only");
  out.push("## Title-only side test", "");
  if (!titleOnly.length) out.push("None scored yet.", "");
  else {
    out.push(
      "Records with no abstract, screened on title and metadata only (in the main runs they pass through as",
      "include). Per-record decisions and scores are in each run's metrics file.",
      "",
      ...head(["Id", "Criteria", "Model", "Records", "Gold", "Recall (95% CI)", "Missed gold", "Precision, lower bound", "Work saved at decisions", "US$ per 1,000 records"]),
    );
    for (const f of titleOnly) {
      const e = f.metrics.all;
      out.push(row([`\`${f.id}\``, version(f.run.criteriaSha256), short(f.run.model), e.records, e.gold, ci(e.recall), e.missedGold.join(", ") || "none", prop(e.precisionLowerBound), prop(e.workSavedAtDecisions), num(f.cost.usdPer1000Records, 3)]));
    }
    out.push("");
  }

  out.push("## Claude against the review team (not comparable with the expert-team figure)", "");
  if (!fullVotes.length && !singleFull.length) out.push("No full-review runs scored yet.", "");
  else {
    out.push(
      "This compares Claude's first-screen (title and abstract) decisions with each team's final, full-text",
      "included list, so it is not comparable with the agreement between the two teams above, which compares",
      "two full-text lists. Claude's list is the records it screened in. Mean of runs: mean (min-max) over runs.",
      "",
      ...head(["Review", "Criteria", "Model", "Scope", "Records", "Overlap, mean of runs", "Cohen's kappa, mean of runs", "Overlap, majority vote or single run", "Cohen's kappa, majority vote or single run"]),
    );
    for (const f of fullVotes) {
      for (const scope of ["allRecords", "sharedScope"] as const) {
        const v = f.vote.agreementWithTeam[scope];
        const mr = f.agreementMeanOfRuns[scope];
        out.push(row([f.review, voteVersion(f), short(f.model), scope === "allRecords" ? "all records" : "shared scope", v.records, mmNum(mr.overlap), mmNum(mr.kappa), num(v.overlap.jaccard, 3), num(v.kappa.kappa, 3)]));
      }
    }
    for (const f of singleFull) {
      for (const scope of ["allRecords", "sharedScope"] as const) {
        const v = f.metrics.agreementWithTeam[scope];
        out.push(row([f.run.review, version(f.run.criteriaSha256), `${short(f.run.model)} (1 run)`, scope === "allRecords" ? "all records" : "shared scope", v.records, "n/a", "n/a", num(v.overlap.jaccard, 3), num(v.kappa.kappa, 3)]));
      }
    }
    out.push("");
  }

  out.push(...errorCategorySection([...categories].sort(byId)));

  out.push("## Single runs", "");
  if (!runs.length) out.push("No runs scored yet.", "");
  else {
    out.push(
      "<details>",
      `<summary>All ${runs.length} scored runs</summary>`,
      "",
      ...head(["Id", "Record set", "Criteria", "Model", "Mode", "Records", "Gold", "Recall (95% CI)", "Missed gold", "Precision, lower bound (95% CI)", "Work saved at decisions", "WSS@95 worst / best", "US$ per 1,000 records"]),
    );
    for (const f of runs) {
      const e = f.metrics.all;
      out.push(row([`\`${f.id}\``, setLabel(f.run.review, poolOf(f)), version(f.run.criteriaSha256), short(f.run.model), f.run.mode, e.records, e.gold, ci(e.recall), e.missedGold.join(", ") || "none", ci(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e), num(f.cost.usdPer1000Records, 3)]));
    }
    out.push("", "Without the no-abstract (pass-through) records:", "", ...head(["Id", "Records", "Gold", "Gold among pass-through", "Recall (95% CI)", "Precision, lower bound", "Work saved at decisions", "WSS@95 worst / best"]));
    for (const f of runs) {
      const e = f.metrics.excludingPassThrough;
      out.push(row([`\`${f.id}\``, e.records, e.gold, e.goldAmongPassThrough, ci(e.recall), prop(e.precisionLowerBound), prop(e.workSavedAtDecisions), wssCell(e)]));
    }
    out.push("", "</details>", "");
  }

  out.push(
    "## Definitions",
    "",
    "- **Records:** the run's records that are in the pinned record set it was run on (`gold/pools/<name>.pmids.txt`: the review's own search, or the hard cases). Records outside that set are not counted. Hard-case decisions are also listed on their own.",
    "- **Gold:** the review's included studies (`gold/<review>.csv`) among those records.",
    "- **Included (screened in):** Claude answered include or unsure, gave no valid answer after a retry, or the record has no abstract and passed through unscreened. All other records are excluded (screened out).",
    "- **TP, FP, FN, TN:** gold and included; not gold and included; gold and excluded; not gold and excluded.",
    "- **Recall:** TP / (TP + FN), the share of the review's included studies that Claude kept. Undefined when there are no gold records. 95% CI: Wilson score interval.",
    "- **Precision, lower bound:** TP / (TP + FP). The gold lists hold full-text decisions, so records rightly kept at the abstract stage count as FP; true abstract-stage precision is at least this. 95% CI: Wilson.",
    "- **Work saved at decisions:** (TN + FN) / N, the share of records a person would not read if they read only what Claude kept.",
    "- **WSS@95 (work saved over sampling at 95% recall):** records ranked with unscored records (pass-through, no valid answer) first and always read, then by Claude's inclusion score from high to low. The cut is the shortest top part of the ranking that holds at least 95% of gold records (rounded up). WSS@95 = (TN + FN) / N - 0.05 at that cut. Records sharing the score at the cut are ordered gold-last (worst) and gold-first (best). Headline tables use the worst case (owner decision 2026-12-13).",
    "- **US$ per 1,000 records:** actual cost from the run manifest (Batch API prices) divided by the records that got a decision (sent to Claude or passed through), times 1,000. For repeated runs, the mean over runs.",
    "- **Same decision / same side in every run:** share of records with the identical include/unsure/exclude answer, or the same in/out outcome, in all runs.",
    "- **Fleiss' kappa:** agreement among the runs on in/out, corrected for chance (runs as raters).",
    "- **Records that flip:** records screened in by some runs and out by others.",
    "- **Score spread:** for each record scored in every run, highest minus lowest score.",
    "- **Majority vote:** a record is included when at least half the runs included it (ties count as include); its ranking score is the mean of the runs' scores.",
    "- **Overlap:** studies included by both lists divided by studies included by either (Jaccard index).",
    "- **Cohen's kappa (approximate):** agreement on include/exclude over a set of records, corrected for chance, where a record not in a list counts as excluded by it.",
    "- **Thinking-on side test:** thinking off = no thinking (Haiku `disabled`, Sonnet `between_tools`); thinking on = adaptive thinking, the model decides whether and how much to think. Responses with a thinking block: count over runs and records. Output tokens and US$ per record come from each request's usage in the raw batch results (thinking tokens are billed as output), averaged over runs and records, at Batch API prices.",
    "- **Shared scope:** entered PubMed on or before 30 June 2019 and not a TNF-alpha inhibitor study (owner decision, 2026-12-12).",
    "",
  );
  return out.join("\n");
}
