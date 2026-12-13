// Thinking-on side test (brief 005): pin the records to test, and compare thinking-off with
// thinking-on runs on them. Reads committed manifests, local raw outputs and pinned pools only.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { costUsd, isModelId, tokensFromUsage } from "@sarc/core";
import { compareThinking, consistency, selectThinkingSample, type RecordUsage, type RunRecords, type ThinkingMetricsFile } from "@sarc/eval";
import { readPool } from "./fetch.ts";
import { loadGoldStudies } from "./review.ts";
import { loadDecisions, loadManifest, save, toScored, type Manifest } from "./score.ts";

export const THINKING_SAMPLE_SIZE = 40;
const REVIEWS = ["erj-2022", "jaha-2021"] as const;
const short = (model: string) => model.replace(/^claude-/, "");
export const thinkingPoolName = (model: string, review: string) => `thinking-test-${short(model)}-${review}`;

interface Ctx {
  root: string;
  log: (msg: string) => void;
}

type FullManifest = Manifest & { selection: Manifest["selection"] & { sample: number | null } };

function manifests(root: string): FullManifest[] {
  const dir = join(root, "results", "runs");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => loadManifest(root, f.slice(0, -5)) as FullManifest);
}

const poolOf = (m: Manifest) => /gold\/pools\/(.+)\.pmids\.txt$/.exec(m.selection.poolFile)?.[1] ?? m.review;

/** The five thinking-off runs of a model on a review's full pool (brief 004). */
function offRuns(root: string, model: string, review: string): string[] {
  const ids = manifests(root)
    .filter((m) => m.model === model && m.review === review && m.mode === "abstract" && poolOf(m) === review && m.selection.sample === null && m.settings.thinking === "off")
    .map((m) => m.runId)
    .sort();
  if (ids.length !== 5) throw new Error(`Expected 5 thinking-off runs of ${model} on ${review}, found ${ids.length}.`);
  return ids;
}

function onRuns(root: string, model: string, review: string): string[] {
  const pool = thinkingPoolName(model, review);
  return manifests(root)
    .filter((m) => m.model === model && m.review === review && poolOf(m) === pool && m.settings.thinking === "adaptive")
    .map((m) => m.runId)
    .sort();
}

export function selectThinkingTest(ctx: Ctx, model: string, seed: number) {
  if (!isModelId(model) || model === "claude-opus-5-5") throw new Error("--model must be claude-haiku-5-5 or claude-sonnet-5-5");
  const candidates: Record<string, string[]> = {};
  const nonCandidates: Record<string, string[]> = {};
  for (const review of REVIEWS) {
    const pool = new Set(readPool(ctx.root, review));
    const runs = offRuns(ctx.root, model, review).map((id) => loadDecisions(ctx.root, id).filter((d) => pool.has(d.pmid)));
    const c = consistency(runs.map((r, i) => ({ runId: String(i), records: r.map(toScored) })), new Set());
    const flips = new Set(c.flips.pmids);
    candidates[review] = c.flips.pmids;
    nonCandidates[review] = runs[0]!.filter((d) => d.source === "model" && !flips.has(d.pmid)).map((d) => d.pmid);
  }
  const sel = selectThinkingSample(candidates, nonCandidates, THINKING_SAMPLE_SIZE, seed);
  for (const review of REVIEWS) {
    const s = sel.perReview[review]!;
    if (!s.pmids.length) continue;
    const name = thinkingPoolName(model, review);
    const file = join(ctx.root, "gold", "pools", `${name}.pmids.txt`);
    const body =
      [
        `# Thinking-on side test (brief 005): ${model}, ${review} rules.`,
        `# ${s.fromCandidates} of ${s.candidates} records whose in/out decision differed across the five thinking-off runs`,
        `# (${offRuns(ctx.root, model, review).join(", ")}),`,
        `# plus ${s.topUp} random top-up from the other screened records. ${THINKING_SAMPLE_SIZE} per model, split by candidate counts.`,
        `# Seed ${seed}; selection by \`pnpm sarc thinking-test --model ${model} --seed ${seed}\`.`,
        ...s.pmids,
      ].join("\n") + "\n";
    if (existsSync(file) && readFileSync(file, "utf8") !== body) throw new Error(`${file} exists with different content; not overwriting a pinned pool.`);
    writeFileSync(file, body);
    console.log(`${name}: ${s.pmids.length} records (${s.fromCandidates} of ${s.candidates} candidates + ${s.topUp} top-up)`);
  }
  return sel;
}

/** Per-record output tokens and cost from a run's raw batch results (last successful round wins). */
function recordUsage(root: string, runId: string, model: string): Map<string, RecordUsage> {
  if (!isModelId(model)) throw new Error(`Unknown model ${model}`);
  const dir = join(root, "results", "raw", runId);
  const out = new Map<string, RecordUsage>();
  for (const f of readdirSync(dir).filter((x) => /^raw-r\d+\.jsonl$/.test(x)).sort()) {
    for (const line of readFileSync(join(dir, f), "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line) as { custom_id: string; result: { type: string; message?: { usage: Parameters<typeof tokensFromUsage>[0] } } };
      const m = /^pmid-(\d+)-r\d+$/.exec(r.custom_id);
      if (!m || r.result.type !== "succeeded" || !r.result.message) continue;
      const t = tokensFromUsage(r.result.message.usage);
      out.set(m[1]!, { outputTokens: t.output, costUsd: costUsd(model, t) });
    }
  }
  return out;
}

export function scoreThinking(ctx: Ctx, model: string): ThinkingMetricsFile {
  const perReview: ThinkingMetricsFile["perReview"] = {};
  const selection: ThinkingMetricsFile["selection"] = {};
  const offAll: { runs: RunRecords[]; usage: Map<string, RecordUsage>[] }[] = [];
  const onAll: typeof offAll = [];
  const goldAll = new Set<string>();
  const reviews: string[] = [];
  let settings: ThinkingMetricsFile["onSettings"] | null = null;
  for (const review of REVIEWS) {
    const name = thinkingPoolName(model, review);
    if (!existsSync(join(ctx.root, "gold", "pools", `${name}.pmids.txt`))) continue;
    const pmids = new Set(readPool(ctx.root, name));
    const offIds = offRuns(ctx.root, model, review);
    const onIds = onRuns(ctx.root, model, review);
    if (onIds.length !== 5) throw new Error(`Expected 5 thinking-on runs on ${name}, found ${onIds.length}.`);
    const m0 = loadManifest(ctx.root, onIds[0]!) as Manifest & { settings: { maxTokens: number } };
    settings = { thinking: m0.settings.thinking, effort: m0.settings.effort, maxTokens: m0.settings.maxTokens };
    const arm = (ids: string[]) => ({
      runs: ids.map((id) => ({ runId: id, records: loadDecisions(ctx.root, id).filter((d) => pmids.has(d.pmid)).map(toScored) })),
      usage: ids.map((id) => recordUsage(ctx.root, id, model)),
    });
    const off = arm(offIds);
    const on = arm(onIds);
    const gold = new Set(loadGoldStudies(ctx.root, review).map((s) => s.pmid));
    for (const p of pmids) if (gold.has(p)) goldAll.add(`${review}:${p}`);
    reviews.push(review);
    perReview[review] = compareThinking(off, on, gold);
    selection[review] = { pool: name, records: pmids.size, offRuns: offIds, onRuns: onIds };
    offAll.push(off);
    onAll.push(on);
  }
  if (!offAll.length || !settings) throw new Error(`No thinking-test pools for ${model}. Run: pnpm sarc thinking-test --model ${model} --seed <seed>`);
  // Both reviews together: run i of each review joined into one run (per-record figures do not depend on the pairing).
  // A PMID can be selected for both reviews (the pools overlap); it is screened under each review's rules,
  // so in the combined figures each (review, PMID) pair counts as its own record.
  const join5 = (arms: typeof offAll) => ({
    runs: arms[0]!.runs.map((_, i) => ({
      runId: `combined-${i + 1}`,
      records: arms.flatMap((a, k) => a.runs[i]!.records.map((r) => ({ ...r, pmid: `${reviews[k]}:${r.pmid}` }))),
    })),
    usage: arms[0]!.usage.map((_, i) => new Map(arms.flatMap((a, k) => [...a.usage[i]!].map(([p, u]) => [`${reviews[k]}:${p}`, u] as const)))),
  });
  const file: ThinkingMetricsFile = {
    kind: "thinking",
    id: `thinking-test-${short(model)}`,
    model,
    onSettings: settings,
    selection,
    perReview,
    combined: compareThinking(join5(offAll), join5(onAll), goldAll),
  };
  save(ctx.root, file);
  const c = file.combined;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  console.log(
    [
      `== ${file.id}: ${c.records} records, thinking off (5 runs) vs on (5 runs)`,
      `same decision in every run: off ${pct(c.off.sameDecisionAllRuns)}, on ${pct(c.on.sameDecisionAllRuns)}; flips: off ${c.off.flips}, on ${c.on.flips}`,
      `Fleiss' kappa: off ${c.off.fleissKappa.kappa?.toFixed(3) ?? "n/a"}, on ${c.on.fleissKappa.kappa?.toFixed(3) ?? "n/a"}`,
      `majority vote screened in: off ${c.off.voteScreenedIn}, on ${c.on.voteScreenedIn}; vote changed side on ${c.voteChanged.count}`,
      `gold among them: ${c.gold.map((g) => `${g.pmid} off ${g.offIncluded}/${g.runs} on ${g.onIncluded}/${g.runs}`).join("; ") || "none"}`,
      `output tokens per record: off ${c.off.meanOutputTokensPerRecord?.toFixed(0)}, on ${c.on.meanOutputTokensPerRecord?.toFixed(0)}; US$ per record: off ${c.off.meanCostUsdPerRecord?.toFixed(5)}, on ${c.on.meanCostUsdPerRecord?.toFixed(5)}`,
    ].join("\n"),
  );
  return file;
}
