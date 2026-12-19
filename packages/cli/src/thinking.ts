// Thinking-on side test (brief 005, control added by brief 007): pin the records to test, and compare
// the original thinking-off runs, fresh thinking-off runs (control), thinking-on runs, and a side-by-side
// pair of both settings on them. Reads committed manifests, local raw outputs and pinned pools only.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { costUsd, isModelId, tokensFromUsage } from "@sarc/core";
import { compareThinking, consistency, selectThinkingSample, type RecordUsage, type ThinkingArm, type ThinkingArms, type ThinkingMetricsFile } from "@sarc/eval";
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

type FullManifest = Manifest & {
  settings: Manifest["settings"] & { maxTokens: number };
  selection: Manifest["selection"] & { sample: number | null };
  outputSchemaSha256: string;
};

function manifests(root: string): FullManifest[] {
  const dir = join(root, "results", "runs");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => loadManifest(root, f.slice(0, -5)) as FullManifest);
}

const poolOf = (m: Manifest) => /gold\/pools\/(.+)\.pmids\.txt$/.exec(m.selection.poolFile)?.[1] ?? m.review;

/**
 * The five thinking-off runs of a model on a review's full pool (brief 004), oldest first. Full runs made later
 * with a new criteria version are left out: the test keeps the version of the first full run.
 */
function offRuns(root: string, model: string, review: string): string[] {
  const full = manifests(root)
    .filter((m) => m.model === model && m.review === review && m.mode === "abstract" && poolOf(m) === review && m.selection.sample === null && m.settings.thinking === "off")
    .sort((a, b) => a.runId.localeCompare(b.runId));
  const ids = full.filter((m) => m.criteria.sha256 === full[0]!.criteria.sha256).map((m) => m.runId);
  if (ids.length !== 5) throw new Error(`Expected 5 thinking-off runs of ${model} on ${review}, found ${ids.length}.`);
  return ids;
}

/**
 * A model's ten runs at one setting on its thinking-test records, oldest first (run ids end in the start time):
 * the first five are thinking on (brief 005) or the control (brief 007), the last five the side-by-side rerun.
 */
function testRuns(root: string, model: string, review: string, thinking: "adaptive" | "off"): { first: string[]; paired: string[] } {
  const pool = thinkingPoolName(model, review);
  const ids = manifests(root)
    .filter((m) => m.model === model && m.review === review && poolOf(m) === pool && m.settings.thinking === thinking)
    .map((m) => m.runId)
    .sort();
  if (ids.length !== 10) throw new Error(`Expected 10 runs with thinking ${thinking} on ${pool} (5, then 5 side by side), found ${ids.length}.`);
  return { first: ids.slice(0, 5), paired: ids.slice(5) };
}

/**
 * The arms may differ only in the thinking setting (and max_tokens, which the tool raises with thinking on):
 * same prompt, criteria, output schema and effort everywhere, and the control identical to the original runs.
 */
function checkSameInputs(root: string, off: string[], control: string[], on: string[]) {
  const load = (id: string) => loadManifest(root, id) as FullManifest;
  const inputs = (m: FullManifest) => [m.prompt.templateSha256, m.prompt.systemPromptSha256, m.criteria.sha256, m.outputSchemaSha256, m.settings.effort].join(" ");
  const settings = (m: FullManifest) => `${inputs(m)} ${m.settings.thinking} ${m.settings.maxTokens}`;
  const ref = load(off[0]!);
  for (const id of [...off, ...control]) if (settings(load(id)) !== settings(ref)) throw new Error(`${id} differs from ${ref.runId} in prompt, criteria, schema or settings.`);
  for (const id of on) if (inputs(load(id)) !== inputs(ref)) throw new Error(`${id} differs from ${ref.runId} in prompt, criteria, schema or effort.`);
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

/** Per-record output tokens, cost and whether the model thought, from a run's raw batch results (last successful round wins). */
function recordUsage(root: string, runId: string, model: string): Map<string, RecordUsage> {
  if (!isModelId(model)) throw new Error(`Unknown model ${model}`);
  const dir = join(root, "results", "raw", runId);
  const out = new Map<string, RecordUsage>();
  for (const f of readdirSync(dir).filter((x) => /^raw-r\d+\.jsonl$/.test(x)).sort()) {
    for (const line of readFileSync(join(dir, f), "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line) as { custom_id: string; result: { type: string; message?: { content: { type: string }[]; usage: Parameters<typeof tokensFromUsage>[0] } } };
      const m = /^pmid-(\d+)-r\d+$/.exec(r.custom_id);
      if (!m || r.result.type !== "succeeded" || !r.result.message) continue;
      const t = tokensFromUsage(r.result.message.usage);
      out.set(m[1]!, { outputTokens: t.output, costUsd: costUsd(model, t), thought: r.result.message.content.some((b) => b.type === "thinking" || b.type === "redacted_thinking") });
    }
  }
  return out;
}

export function scoreThinking(ctx: Ctx, model: string): ThinkingMetricsFile {
  const perReview: ThinkingMetricsFile["perReview"] = {};
  const selection: ThinkingMetricsFile["selection"] = {};
  const all: ThinkingArms[] = [];
  const goldAll = new Set<string>();
  const reviews: string[] = [];
  let settings: ThinkingMetricsFile["onSettings"] | null = null;
  for (const review of REVIEWS) {
    const name = thinkingPoolName(model, review);
    if (!existsSync(join(ctx.root, "gold", "pools", `${name}.pmids.txt`))) continue;
    const pmids = new Set(readPool(ctx.root, name));
    const offIds = offRuns(ctx.root, model, review);
    const { first: controlIds, paired: pairedOffIds } = testRuns(ctx.root, model, review, "off");
    const { first: onIds, paired: pairedOnIds } = testRuns(ctx.root, model, review, "adaptive");
    checkSameInputs(ctx.root, offIds, [...controlIds, ...pairedOffIds], [...onIds, ...pairedOnIds]);
    const m0 = loadManifest(ctx.root, onIds[0]!) as Manifest & { settings: { maxTokens: number } };
    settings = { thinking: m0.settings.thinking, effort: m0.settings.effort, maxTokens: m0.settings.maxTokens };
    const arm = (ids: string[]): ThinkingArm => ({
      runs: ids.map((id) => ({ runId: id, records: loadDecisions(ctx.root, id).filter((d) => pmids.has(d.pmid)).map(toScored) })),
      usage: ids.map((id) => recordUsage(ctx.root, id, model)),
    });
    const arms: ThinkingArms = { off: arm(offIds), control: arm(controlIds), on: arm(onIds), pairedOff: arm(pairedOffIds), pairedOn: arm(pairedOnIds) };
    const gold = new Set(loadGoldStudies(ctx.root, review).map((s) => s.pmid));
    for (const p of pmids) if (gold.has(p)) goldAll.add(`${review}:${p}`);
    reviews.push(review);
    perReview[review] = compareThinking(arms, gold);
    selection[review] = { pool: name, criteriaSha256: loadManifest(ctx.root, offIds[0]!).criteria.sha256, records: pmids.size, offRuns: offIds, controlRuns: controlIds, onRuns: onIds, pairedOffRuns: pairedOffIds, pairedOnRuns: pairedOnIds };
    all.push(arms);
  }
  if (!all.length || !settings) throw new Error(`No thinking-test pools for ${model}. Run: pnpm sarc thinking-test --model ${model} --seed <seed>`);
  // Both reviews together: run i of each review joined into one run (per-record figures do not depend on the pairing).
  // A PMID can be selected for both reviews (the pools overlap); it is screened under each review's rules,
  // so in the combined figures each (review, PMID) pair counts as its own record.
  const joinArm = (arms: ThinkingArm[]): ThinkingArm => ({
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
    combined: compareThinking(
      {
        off: joinArm(all.map((a) => a.off)),
        control: joinArm(all.map((a) => a.control)),
        on: joinArm(all.map((a) => a.on)),
        pairedOff: joinArm(all.map((a) => a.pairedOff)),
        pairedOn: joinArm(all.map((a) => a.pairedOn)),
      },
      goldAll,
    ),
  };
  save(ctx.root, file);
  const c = file.combined;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const armLine = (label: string, a: typeof c.off) =>
    `${label}: same decision in every run ${pct(a.sameDecisionAllRuns)}; flips ${a.flips}; Fleiss' kappa ${a.fleissKappa.kappa?.toFixed(3) ?? "n/a"}; ` +
    `vote screened in ${a.voteScreenedIn}; thinking block in ${a.responsesWithThinking.count}/${a.responsesWithThinking.of} responses; ` +
    `output tokens ${a.meanOutputTokensPerRecord?.toFixed(0)}, US$ ${a.meanCostUsdPerRecord?.toFixed(5)} per record`;
  console.log(
    [
      `== ${file.id}: ${c.records} records, 5 runs per arm`,
      armLine("(a) original off    ", c.off),
      armLine("(b) fresh off       ", c.control),
      armLine("(c) on              ", c.on),
      armLine("(d) off, side by side", c.pairedOff),
      armLine("(e) on, side by side ", c.pairedOn),
      `vote changed side, (d) vs (e): ${c.voteChangedPaired.count}; (b) vs (c): ${c.voteChangedFromControl.count}; (a) vs (c): ${c.voteChanged.count}`,
      `gold among them: ${c.gold.map((g) => `${g.pmid} (a) ${g.offIncluded}/${g.runs} (b) ${g.controlIncluded}/${g.runs} (c) ${g.onIncluded}/${g.runs} (d) ${g.pairedOffIncluded}/${g.runs} (e) ${g.pairedOnIncluded}/${g.runs}`).join("; ") || "none"}`,
    ].join("\n"),
  );
  return file;
}
