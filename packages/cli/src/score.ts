// `sarc score`: turn screening runs into metrics. Reads committed run manifests, local raw decisions
// (results/raw/<run-id>/decisions.jsonl) and the local PubMed cache. No Claude API calls.
// Writes results/metrics/<id>.json (numbers and ids only), results/error-analysis/<id>.csv
// (no titles or reasons), a local copy with titles and reasons under results/raw/error-analysis/,
// and regenerates results/metrics/SUMMARY.md. Categories and notes the owner added to an export are kept:
// they are carried over from the existing file and from results/error-analysis/categories-*.csv (the master).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256, type DecisionRecord } from "@sarc/core";
import {
  buildSetMetrics,
  consistency,
  countCategories,
  errorCsv,
  errorCsvLocal,
  humanAgreement,
  inSharedScope,
  majorityVote,
  mergeAnnotations,
  parseAnnotations,
  renderSummary,
  spread,
  teamAgreement,
  type AnnotatedRow,
  type ErrorRow,
  type HumanMetricsFile,
  type MetricsFile,
  type RunInfo,
  type RunMetricsFile,
  type ScoredRecord,
  type SetMetrics,
  type VoteMetricsFile,
} from "@sarc/eval";
import { RecordCache, type PubmedRecord } from "@sarc/sources";
import { readPool } from "./fetch.ts";
import { loadGoldStudies } from "./review.ts";

/** Shared-scope figures from gold/overlap.md that --humans must reproduce. */
export const EXPECTED_SHARED_SCOPE = { either: 33, both: 15 } as const;
const HARD_CASES_POOL = "jaha-2021-hard-cases";
const TEAM_REVIEWS = ["jaha-2021", "erj-2022"] as const;

interface Ctx {
  root: string;
  log: (msg: string) => void;
}

/** The fields of a run manifest (results/runs/<id>.json) that scoring uses. */
export interface Manifest {
  runId: string;
  review: string;
  mode: string;
  model: string;
  settings: { thinking: string; effort: string };
  selection: { selectedSha256: string; poolFile: string };
  prompt: { templateSha256: string; systemPromptSha256: string };
  criteria: { sha256: string };
  records: { selected: number; sent: number; passedThrough: number };
  cost: { actualUsd: number };
}

export function loadManifest(root: string, runId: string): Manifest {
  const file = join(root, "results", "runs", `${runId}.json`);
  if (!existsSync(file)) throw new Error(`No run manifest ${file}`);
  return JSON.parse(readFileSync(file, "utf8")) as Manifest;
}

export function loadDecisions(root: string, runId: string): DecisionRecord[] {
  const file = join(root, "results", "raw", runId, "decisions.jsonl");
  if (!existsSync(file)) throw new Error(`No raw decisions ${file} (results/raw is local to the machine that ran the batch).`);
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as DecisionRecord);
}

export const toScored = (d: DecisionRecord): ScoredRecord => ({ pmid: d.pmid, source: d.source, decision: d.decision, score: d.inclusion_score, criteria: d.criteria });

/** Pinned pool a run selected from: "gold/pools/<name>.pmids.txt" -> "<name>". */
const poolOf = (m: Manifest) => /gold\/pools\/(.+)\.pmids\.txt$/.exec(m.selection.poolFile)?.[1] ?? m.review;

/** Records that got a decision (sent to Claude, or passed through unscreened). */
const decided = (m: Manifest) => m.records.sent + m.records.passedThrough;

const runInfo = (m: Manifest): RunInfo => ({
  runId: m.runId,
  review: m.review,
  pool: poolOf(m),
  model: m.model,
  mode: m.mode,
  criteriaSha256: m.criteria.sha256,
  promptTemplateSha256: m.prompt.templateSha256,
  systemPromptSha256: m.prompt.systemPromptSha256,
  selectedSha256: m.selection.selectedSha256,
  sample: (m.selection as { sample?: number | null }).sample ?? null,
});

function cachedRecords(root: string, pmids: Iterable<string>, hint: string): Map<string, PubmedRecord> {
  const cache = new RecordCache(join(root, "data", "cache", "pubmed.sqlite"));
  try {
    const out = new Map<string, PubmedRecord>();
    const missing: string[] = [];
    for (const p of new Set(pmids)) {
      const c = cache.get(p);
      if (c) out.set(p, c.record);
      else missing.push(p);
    }
    if (missing.length) throw new Error(`${missing.length} record(s) not in the cache at the current parser version (e.g. ${missing.slice(0, 3).join(", ")}). Run: pnpm sarc fetch --pool ${hint}`);
    return out;
  } finally {
    cache.close();
  }
}

function tnfPmids(root: string): Set<string> {
  return new Set(TEAM_REVIEWS.flatMap((r) => loadGoldStudies(root, r)).filter((s) => s.tnf).map((s) => s.pmid));
}

const poolExists = (root: string, name: string) => existsSync(join(root, "gold", "pools", `${name}.pmids.txt`));

function writeJson(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

/** Shared by --run and --runs: metrics for one set of decisions on one review. */
/** Scoping helper shared by --run and --runs: shared-scope test from the cache's entry dates. */
function scopeFor(root: string, pmids: Iterable<string>, hint: string) {
  const meta = cachedRecords(root, pmids, hint);
  const tnf = tnfPmids(root);
  return { meta, scoped: (p: string) => inSharedScope(meta.get(p)!.entrezDate, tnf.has(p)) };
}

function setMetrics(ctx: Ctx, id: string, review: string, poolName: string, mode: string, records: ScoredRecord[], reasons: Map<string, string>) {
  const { root } = ctx;
  const pool = new Set(readPool(root, poolName));
  const gold = new Set(loadGoldStudies(root, review).map((s) => s.pmid));
  const hardCases = new Set(poolExists(root, HARD_CASES_POOL) ? readPool(root, HARD_CASES_POOL) : []);
  const { meta, scoped } = scopeFor(root, records.map((r) => r.pmid), poolName);
  const errorFile = `results/error-analysis/${id}.csv`;
  const { metrics, errorRows } = buildSetMetrics({
    id,
    records,
    pool,
    gold,
    hardCases,
    review,
    mode,
    scoped,
    meta: (p) => {
      const r = meta.get(p)!;
      return { year: r.year, publicationTypes: r.publicationTypes, title: r.title };
    },
    errorFile,
  });
  writeErrorFiles(ctx, id, errorRows, (p) => ({ reason: reasons.get(p) ?? "", title: meta.get(p)!.title }));
  return metrics;
}

const errorDir = (root: string) => join(root, "results", "error-analysis");

/** Master category rows for one run, oldest file first, and the date of the newest file that has any. */
function masterAnnotations(root: string, id: string): { rows: AnnotatedRow[]; decidedOn: string | null } {
  const rows: AnnotatedRow[] = [];
  let decidedOn: string | null = null;
  for (const f of readdirSync(errorDir(root)).filter((f) => /^categories-.*\.csv$/.test(f)).sort()) {
    const own = parseAnnotations(readFileSync(join(errorDir(root), f), "utf8"), f).filter((r) => r.runId === id);
    rows.push(...own);
    if (own.some((r) => r.category)) decidedOn = /\d{4}-\d{2}-\d{2}/.exec(f)?.[0] ?? decidedOn;
  }
  return { rows, decidedOn };
}

function exportAnnotations(root: string, id: string): AnnotatedRow[] {
  const file = join(errorDir(root), `${id}.csv`);
  return existsSync(file) ? parseAnnotations(readFileSync(file, "utf8"), `${id}.csv`) : [];
}

function writeErrorFiles({ root, log }: Ctx, id: string, rows: ErrorRow[], extra: (pmid: string) => { reason: string; title: string }) {
  mkdirSync(errorDir(root), { recursive: true });
  mkdirSync(join(root, "results", "raw", "error-analysis"), { recursive: true });
  const master = masterAnnotations(root, id);
  const merged = mergeAnnotations(rows, exportAnnotations(root, id), master.rows);
  const list = (xs: { pmid: string; errorType: string }[]) => xs.map((x) => `${x.pmid} (${x.errorType})`).join(", ");
  const warnDropped = (inMaster: boolean, where: string) => {
    const gone = merged.dropped.filter((d) => d.inMaster === inMaster);
    if (gone.length) log(`WARNING: ${id}: ${gone.length} categorised row(s) are no longer in the error export: ${list(gone)}. ${where}`);
  };
  warnDropped(true, "Their categories are still in the master file (results/error-analysis/categories-*.csv).");
  warnDropped(false, "Their categories were only in the previous version of this export; recover them from git if it was committed.");
  if (merged.overridden.length) log(`WARNING: ${id}: the master file replaced a different category or note on ${merged.overridden.length} row(s): ${list(merged.overridden)}.`);
  const owner = { annotations: merged.annotations, decidedOn: master.decidedOn };
  writeFileSync(join(errorDir(root), `${id}.csv`), errorCsv(id, rows, owner));
  writeFileSync(join(root, "results", "raw", "error-analysis", `${id}.csv`), errorCsvLocal(id, rows, extra, owner));
}

function printSet(id: string, s: SetMetrics) {
  const e = s.all;
  const pct = (x: number | null) => (x === null ? "undefined" : `${(x * 100).toFixed(1)}%`);
  const lines = [
    `== ${id}`,
    `records ${e.records} (outside pool ${s.records.outsidePool}; pass-through ${s.records.passThrough}; failed ${s.records.failed}); gold ${e.gold} of ${s.goldInPool} in pool`,
    `TP ${e.confusion.tp}  FP ${e.confusion.fp}  FN ${e.confusion.fn}  TN ${e.confusion.tn}`,
    `recall ${pct(e.recall.value)}${e.recall.ci95 ? ` (95% CI ${pct(e.recall.ci95[0])}-${pct(e.recall.ci95[1])})` : ""}; missed: ${e.missedGold.join(", ") || "none"}`,
    `precision (lower bound) ${pct(e.precisionLowerBound.value)}; work saved at decisions ${pct(e.workSavedAtDecisions.value)}`,
    `WSS@95 ${e.wss95 ? `worst ${pct(e.wss95.worst.wss)}, best ${pct(e.wss95.best.wss)} (${e.wss95.cut.recordsWithThisScore} record(s) share the score at the cut)` : "undefined (no gold)"}`,
    `exclusion rule ids: ${Object.entries(e.exclusionRuleIds).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`,
    `error analysis: ${s.errorAnalysis.falseNegatives} FN, ${s.errorAnalysis.falsePositivesExported} of ${s.errorAnalysis.falsePositives} FP -> ${s.errorAnalysis.file}`,
    ...s.notes.map((n) => `NOTE: ${n}`),
  ];
  console.log(lines.join("\n"));
}

export function scoreRun(ctx: Ctx, runId: string): RunMetricsFile {
  const m = loadManifest(ctx.root, runId);
  const decisions = loadDecisions(ctx.root, runId);
  const metrics = setMetrics(ctx, runId, m.review, poolOf(m), m.mode, decisions.map(toScored), new Map(decisions.map((d) => [d.pmid, d.reason])));
  const file: RunMetricsFile = {
    kind: "run",
    id: runId,
    run: runInfo(m),
    cost: {
      actualUsd: m.cost.actualUsd,
      records: decided(m),
      sent: m.records.sent,
      usdPer1000Records: decided(m) ? (m.cost.actualUsd / decided(m)) * 1000 : null,
      usdPer1000Sent: m.records.sent ? (m.cost.actualUsd / m.records.sent) * 1000 : null,
    },
    metrics,
  };
  save(ctx.root, file);
  printSet(runId, metrics);
  return file;
}

export function scoreRuns(ctx: Ctx, runIds: string[]): VoteMetricsFile {
  if (runIds.length < 2) throw new Error("--runs needs at least two run ids, comma-separated.");
  const manifests = runIds.map((id) => loadManifest(ctx.root, id));
  const first = manifests[0]!;
  const key = (m: Manifest) => ({
    review: m.review,
    model: m.model,
    mode: m.mode,
    thinking: m.settings.thinking,
    effort: m.settings.effort,
    promptTemplate: m.prompt.templateSha256,
    systemPrompt: m.prompt.systemPromptSha256,
    criteria: m.criteria.sha256,
    records: m.selection.selectedSha256,
    pool: poolOf(m),
  });
  for (const m of manifests.slice(1)) {
    const a = key(first);
    const b = key(m);
    const diff = (Object.keys(a) as (keyof typeof a)[]).filter((k) => a[k] !== b[k]);
    if (diff.length) throw new Error(`Refusing: ${m.runId} differs from ${first.runId} in ${diff.join(", ")}. Consistency needs the same review, model, settings, prompt, criteria and records.`);
  }
  const poolName = poolOf(first);
  const pool = new Set(readPool(ctx.root, poolName));
  const gold = new Set(loadGoldStudies(ctx.root, first.review).map((s) => s.pmid).filter((p) => pool.has(p)));
  const runs = runIds.map((id) => ({ runId: id, records: loadDecisions(ctx.root, id).map(toScored) }));
  const inPool = runs.map((r) => ({ runId: r.runId, records: r.records.filter((x) => pool.has(x.pmid)) }));
  const c = consistency(inPool, gold);
  // Claude vs team for each run, averaged (the repeated-run headline is the mean over runs).
  const { scoped } = scopeFor(ctx.root, inPool[0]!.records.map((r) => r.pmid), poolName);
  const perRunAgreement = inPool.map((r) => teamAgreement(r.records, gold, scoped));
  const meanOf = (scope: "allRecords" | "sharedScope") => ({
    overlap: spread(perRunAgreement.map((a) => a[scope].overlap.jaccard)),
    kappa: spread(perRunAgreement.map((a) => a[scope].kappa.kappa)),
  });
  const vote = majorityVote(runs);
  const sorted = [...runIds].sort();
  const id = `${first.review}${poolName !== first.review ? `-on-${poolName}` : ""}-${first.model.replace(/^claude-/, "")}-${first.mode === "abstract" ? "abs" : "title"}-vote${runIds.length}-${sha256(sorted.join(",")).slice(0, 8)}`;
  // Reasons for the local export: from the first run that agrees with the vote.
  const reasons = new Map<string, string>();
  const decs = runIds.map((rid) => new Map(loadDecisions(ctx.root, rid).map((d) => [d.pmid, d])));
  for (const v of vote) {
    const agree = decs.map((m) => m.get(v.pmid)!).find((d) => (d.decision !== "exclude") === (v.decision !== "exclude"));
    reasons.set(v.pmid, agree?.reason ?? "");
  }
  const metrics = setMetrics(ctx, id, first.review, poolName, first.mode, vote, reasons);
  const totalUsd = manifests.reduce((s, m) => s + m.cost.actualUsd, 0);
  const per1000 = manifests.map((m) => (decided(m) ? (m.cost.actualUsd / decided(m)) * 1000 : null)).filter((x): x is number => x !== null);
  const file: VoteMetricsFile = {
    kind: "vote",
    id,
    review: first.review,
    model: first.model,
    mode: first.mode,
    pool: poolName,
    runs: manifests.map(runInfo),
    consistency: c,
    agreementMeanOfRuns: { allRecords: meanOf("allRecords"), sharedScope: meanOf("sharedScope") },
    cost: { totalUsd, meanUsdPer1000Records: per1000.length ? per1000.reduce((a, b) => a + b, 0) / per1000.length : null },
    vote: metrics,
  };
  save(ctx.root, file);
  const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);
  console.log(
    [
      `== consistency over ${c.runs} runs, ${c.records} records`,
      `same decision in every run ${pct(c.sameDecisionAllRuns)}; same side ${pct(c.sameScreeningAllRuns)}; Fleiss' kappa ${c.fleissKappa.kappa?.toFixed(3) ?? "n/a"}`,
      `records that flip: ${c.flips.count}; score spread median ${c.scoreSpread.median ?? "n/a"}, 90th pct ${c.scoreSpread.p90 ?? "n/a"}`,
      `recall mean ${pct(c.recall.mean)} (min ${pct(c.recall.min)}, max ${pct(c.recall.max)})`,
    ].join("\n"),
  );
  printSet(`${id} (majority vote)`, metrics);
  return file;
}

export function scoreHumans(ctx: Ctx): HumanMetricsFile {
  const { root } = ctx;
  const [a, b] = TEAM_REVIEWS;
  const pools = [a, b, HARD_CASES_POOL].filter((p) => poolExists(root, p));
  const universe = pools.flatMap((p) => readPool(root, p));
  const studies = { a: loadGoldStudies(root, a), b: loadGoldStudies(root, b) };
  const all = [...universe, ...studies.a.map((s) => s.pmid), ...studies.b.map((s) => s.pmid)];
  const recs = cachedRecords(root, all, pools.join(", --pool "));
  const result = humanAgreement({
    a: { id: a, studies: studies.a },
    b: { id: b, studies: studies.b },
    entrez: new Map([...recs].map(([p, r]) => [p, r.entrezDate])),
    universe,
  });
  const o = result.overlap;
  if (o.either !== EXPECTED_SHARED_SCOPE.either || o.both !== EXPECTED_SHARED_SCOPE.both) {
    throw new Error(
      `Shared-scope check FAILED: ${o.either} studies in scope and ${o.both} included by both; gold/overlap.md says ${EXPECTED_SHARED_SCOPE.either} and ${EXPECTED_SHARED_SCOPE.both}. Nothing written.`,
    );
  }
  const file: HumanMetricsFile = { kind: "humans", id: "humans", expected: { ...EXPECTED_SHARED_SCOPE }, ...result };
  save(root, file);
  const k = result.approximateKappa;
  console.log(
    [
      `== human vs human (shared scope: in PubMed by ${result.scope.enteredPubmedOnOrBefore}, no TNF-alpha inhibitor studies)`,
      `studies either team included: ${o.either}; both: ${o.both}; ${a} only ${o.onlyA}; ${b} only ${o.onlyB}; overlap ${o.jaccard!.toFixed(2)} (matches gold/overlap.md)`,
      `approximate Cohen's kappa ${k.kappa?.toFixed(3) ?? "n/a"} over ${k.records} records (both ${k.table.both}, ${a} only ${k.table.onlyA}, ${b} only ${k.table.onlyB}, neither ${k.table.neither})`,
      `CAVEAT (gold/overlap.md): approximate. Records one team never saw count as its exclusions, and many easy shared exclusions inflate kappa.`,
    ].join("\n"),
  );
  return file;
}

export function save(root: string, file: MetricsFile) {
  const dir = join(root, "results", "metrics");
  mkdirSync(dir, { recursive: true });
  writeJson(join(dir, `${file.id}.json`), file);
  writeSummary(root);
}

/** criteria/versions.json: which version of a review's criteria file each sha256 in the run manifests is. */
export function criteriaVersions(root: string): Map<string, number> {
  const file = join(root, "criteria", "versions.json");
  if (!existsSync(file)) return new Map();
  return new Map((JSON.parse(readFileSync(file, "utf8")) as { sha256: string; version: number }[]).map((v) => [v.sha256, v.version]));
}

export function writeSummary(root: string) {
  const dir = join(root, "results", "metrics");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as MetricsFile);
  const categories = files.flatMap((f) => {
    const counts = f.kind === "run" || f.kind === "vote" ? countCategories(f.id, exportAnnotations(root, f.id)) : null;
    return counts ? [counts] : [];
  });
  writeFileSync(join(dir, "SUMMARY.md"), renderSummary(files, categories, criteriaVersions(root)));
}
