// `sarc screen`: screen a review's pinned record set (or a sample of it) with Claude through the
// Message Batches API. Raw outputs go to results/raw/<run-id>/ (git-ignored); the run manifest with
// numbers only goes to results/runs/<run-id>.json (committed).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { parse as parseYaml } from "yaml";
import {
  buildDecisions,
  buildParams,
  checkBudget,
  costUsd,
  countDecisions,
  Criteria,
  decisionJsonSchema,
  defaultOutputTokens,
  defaultSettings,
  estimateRunCost,
  isModelId,
  PRICES_CHECKED,
  BATCH_DISCOUNT,
  readInFlight,
  readSpend,
  renderRecord,
  renderSystemPrompt,
  ruleIds as getRuleIds,
  runBatchScreening,
  samplePmids,
  sdkBatchApi,
  sha256,
  sha256File,
  sha256Pmids,
  spentThisMonth,
  stableStringify,
  thinkingParam,
  type Effort,
  type ModelId,
  type ScreenMode,
  type ScreenSettings,
  type ThinkingSetting,
} from "@sarc/core";
import { fetchWithCache, PARSER_VERSION, PubmedClient, RecordCache, type PubmedRecord } from "@sarc/sources";
import { readPmidList, readPool } from "./fetch.ts";
import { byNumber, loadGoldPmids } from "./review.ts";

export const DEFAULT_PROMPT = "packages/core/prompts/screen-v1.md";
const STAGES = ["abstract"] as const;

export interface ScreenArgs {
  review: string;
  model: string;
  sample?: number | undefined;
  seed?: number | undefined;
  excludeGold: boolean;
  pmidsFile?: string | undefined;
  titleOnly: boolean;
  estimate: boolean;
  prompt: string;
  effort?: string | undefined;
  thinking?: string | undefined;
  /** Pinned pool to select from (gold/pools/<pool>.pmids.txt); defaults to the review's own pool. */
  pool?: string | undefined;
}

/** Everything needed to rebuild identical requests when resuming. Saved in the raw run folder. */
interface RunConfig {
  runId: string;
  createdAt: string;
  args: ScreenArgs;
  mode: ScreenMode;
  settings: ScreenSettings;
  selected: string[];
  send: string[];
  passThrough: string[];
  hashes: { prompt: string; criteria: string; pool: string };
  estimate: { noCacheUsd: number; fullCacheUsd: number; meanInputTokens: number; prefixTokens: number; outputTokensPerRecord: number; outputSource: string };
  selection: Record<string, unknown>;
}

interface Ctx {
  root: string;
  log: (msg: string) => void;
}

function loadCriteria(root: string, review: string): { criteria: Criteria; file: string } {
  const file = `criteria/${review}.yaml`;
  const abs = join(root, file);
  if (!existsSync(abs)) throw new Error(`No criteria file ${file}`);
  return { criteria: Criteria.parse(parseYaml(readFileSync(abs, "utf8"))), file };
}

/** Gold PMIDs of every review (gold/*.csv), for --exclude-gold. */
function allGoldPmids(root: string): Set<string> {
  const ids = readdirSync(join(root, "gold")).filter((f) => f.endsWith(".csv")).map((f) => f.slice(0, -4));
  return new Set(ids.flatMap((id) => loadGoldPmids(root, id)));
}

function settingsFor(args: ScreenArgs): ScreenSettings {
  if (!isModelId(args.model)) throw new Error(`Unknown model ${args.model}. Use claude-haiku-5-5, claude-sonnet-5-5 or claude-opus-5-5.`);
  const s = defaultSettings(args.model);
  if (args.effort) s.effort = args.effort as Effort;
  if (args.thinking) {
    if (args.thinking !== "off" && args.thinking !== "adaptive") throw new Error("--thinking must be off or adaptive");
    s.thinking = args.thinking as ThinkingSetting;
    if (s.thinking === "adaptive") s.maxTokens = Math.max(s.maxTokens, 8192);
  }
  thinkingParam(s); // throws early for impossible combinations
  return s;
}

async function loadRecords(ctx: Ctx, pmids: string[]): Promise<Map<string, PubmedRecord>> {
  const cache = new RecordCache(join(ctx.root, "data", "cache", "pubmed.sqlite"));
  try {
    const client = new PubmedClient({
      apiKey: process.env["NCBI_API_KEY"] || undefined,
      email: process.env["NCBI_EMAIL"] || undefined,
      log: ctx.log,
    });
    const res = await fetchWithCache(client, cache, pmids);
    if (res.fromNetwork) ctx.log(`fetched ${res.fromNetwork} record(s) by PMID that were not in the cache`);
    if (res.missing.length) throw new Error(`PubMed did not return: ${res.missing.join(", ")}`);
    return new Map(res.records.map((r) => [r.pmid, r]));
  } finally {
    cache.close();
  }
}

/** Mean output tokens per sent record in earlier manifests of the same model and mode. */
function measuredOutputTokens(root: string, model: ModelId, mode: ScreenMode, thinking: ThinkingSetting): number | null {
  const dir = join(root, "results", "runs");
  if (!existsSync(dir)) return null;
  let out = 0;
  let n = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const m = JSON.parse(readFileSync(join(dir, f), "utf8"));
    if (m.model === model && m.mode === mode && m.settings?.thinking === thinking && m.records?.sentAttempts > 0) {
      out += m.tokens.output;
      n += m.records.sentAttempts;
    }
  }
  return n ? out / n : null;
}

function makeRunId(review: string, pool: string, model: string, mode: ScreenMode, sample: number | undefined, d: Date): string {
  const stamp = d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z").replace("T", "-");
  const m = model.replace(/^claude-/, "");
  return [review, pool !== review ? `on-${pool}` : null, m, mode === "abstract" ? "abs" : "title", sample !== undefined ? `s${sample}` : null, stamp].filter(Boolean).join("-");
}

function prepare(ctx: Ctx, args: ScreenArgs, criteria: Criteria) {
  const settings = settingsFor(args);
  const ids = getRuleIds(criteria, STAGES);
  const template = readFileSync(join(ctx.root, args.prompt), "utf8");
  const system = renderSystemPrompt(template, criteria, STAGES);
  const schema = decisionJsonSchema(ids);
  return { settings, ids, template, system, schema };
}

export async function screen(ctx: Ctx, args: ScreenArgs): Promise<number> {
  const { root, log } = ctx;
  const { criteria, file: criteriaFile } = loadCriteria(root, args.review);
  const mode: ScreenMode = args.titleOnly ? "title_only" : "abstract";

  // Selection: always the pinned pool, never a fresh search.
  const poolName = args.pool ?? args.review;
  const poolFile = `gold/pools/${poolName}.pmids.txt`;
  let candidates = readPool(root, poolName);
  const poolSize = candidates.length;
  let goldExcluded = 0;
  if (args.excludeGold) {
    const gold = allGoldPmids(root);
    const before = candidates.length;
    candidates = candidates.filter((p) => !gold.has(p));
    goldExcluded = before - candidates.length;
  }
  if (args.sample !== undefined) {
    if (args.seed === undefined) throw new Error("--sample needs --seed");
    candidates = samplePmids(candidates, args.sample, args.seed);
  }
  const extra = args.pmidsFile ? readPmidList(readFileSync(join(root, args.pmidsFile), "utf8")) : [];
  const selected = [...new Set([...candidates, ...extra])].sort(byNumber);

  const records = await loadRecords(ctx, selected);
  const withAbstract = selected.filter((p) => records.get(p)!.hasAbstract);
  const noAbstract = selected.filter((p) => !records.get(p)!.hasAbstract);
  const send = mode === "abstract" ? withAbstract : noAbstract;
  const passThrough = mode === "abstract" ? noAbstract : [];

  const { settings, system, schema } = prepare(ctx, args, criteria);
  const client = new Anthropic();
  const paramsFor = (pmid: string) => buildParams(settings, system, renderRecord(records.get(pmid)!, mode), schema);

  // Estimate with count_tokens (no Messages API call): mean over up to 20 sent records.
  log(`selected ${selected.length}: send ${send.length}, pass through ${passThrough.length} (no abstract)`);
  const countSample = samplePmids(send, 20, 1);
  const count = async (p: ReturnType<typeof paramsFor>) =>
    (await client.messages.countTokens({ model: p.model, system: p.system!, messages: p.messages, output_config: p.output_config!, thinking: p.thinking! }))
      .input_tokens;
  const counts: number[] = [];
  for (const p of countSample) counts.push(await count(paramsFor(p)));
  const prefixTokens = await count(buildParams(settings, system, ".", schema));
  const meanInputTokens = counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : prefixTokens;
  const measured = measuredOutputTokens(root, settings.model, mode, settings.thinking);
  const outputTokensPerRecord = measured ?? defaultOutputTokens(settings);
  const est = estimateRunCost({ model: settings.model, records: send.length, meanInputTokens, prefixTokens, outputTokensPerRecord, cacheTtl: settings.cacheTtl });
  const outputSource = measured === null ? "default (no earlier run)" : "measured from earlier runs";
  console.log(
    [
      `Estimate for ${send.length} request(s) on ${settings.model} (Batch API, prices checked ${PRICES_CHECKED}):`,
      `  input tokens per request: ${meanInputTokens.toFixed(0)} (of which shared prefix ${prefixTokens})`,
      `  output tokens per request: ${outputTokensPerRecord.toFixed(0)} (${outputSource})`,
      `  cost with no cache hits: US$${est.noCacheUsd.toFixed(4)}   with full cache hits: US$${est.fullCacheUsd.toFixed(4)}`,
    ].join("\n"),
  );
  if (args.estimate) return 0;

  const budget = Number(process.env["SARC_MONTHLY_BUDGET_USD"] ?? "50");
  const runsDir = join(root, "results", "runs");
  const finished = spentThisMonth(readSpend(runsDir));
  const month = new Date().toISOString().slice(0, 7);
  const inFlight = readInFlight(join(root, "results", "raw"), runsDir).filter((e) => e.createdAt.slice(0, 7) === month);
  const inFlightUsd = inFlight.reduce((a, e) => a + e.costUsd, 0);
  if (inFlight.length) console.log(`in flight: ${inFlight.length} run(s) counted at their no-cache estimate, US$${inFlightUsd.toFixed(4)}`);
  const spent = finished + inFlightUsd;
  const check = checkBudget(budget, spent, est.noCacheUsd);
  console.log(check.message);
  if (!check.ok) return 3;

  const now = new Date();
  const runId = makeRunId(args.review, poolName, settings.model, mode, args.sample, now);
  const dir = join(root, "results", "raw", runId);
  mkdirSync(dir, { recursive: true });
  const config: RunConfig = {
    runId,
    createdAt: now.toISOString(),
    args,
    mode,
    settings,
    selected,
    send,
    passThrough,
    hashes: { prompt: sha256File(join(root, args.prompt)), criteria: sha256File(join(root, criteriaFile)), pool: sha256File(join(root, poolFile)) },
    estimate: { noCacheUsd: est.noCacheUsd, fullCacheUsd: est.fullCacheUsd, meanInputTokens, prefixTokens, outputTokensPerRecord, outputSource },
    selection: {
      poolFile,
      poolSha256: sha256File(join(root, poolFile)),
      poolSize,
      excludeGold: args.excludeGold,
      goldExcluded,
      sample: args.sample ?? null,
      seed: args.seed ?? null,
      extraPmidsFile: args.pmidsFile ?? null,
      extraPmidsSha256: args.pmidsFile ? sha256File(join(root, args.pmidsFile)) : null,
      extraPmids: extra.length,
      selected: selected.length,
      selectedSha256: sha256Pmids(selected),
      ...(selected.length <= 100 ? { selectedPmids: selected } : {}),
    },
  };
  writeFileSync(join(dir, "config.json"), JSON.stringify(config, null, 2) + "\n");
  log(`run ${runId}: raw outputs in ${relative(root, dir)}`);
  return finishRun(ctx, config, client, paramsFor, criteriaFile);
}

export async function resume(ctx: Ctx, runId: string): Promise<number> {
  const dir = join(ctx.root, "results", "raw", runId);
  const config = JSON.parse(readFileSync(join(dir, "config.json"), "utf8")) as RunConfig;
  const { criteria, file: criteriaFile } = loadCriteria(ctx.root, config.args.review);
  if (sha256File(join(ctx.root, config.args.prompt)) !== config.hashes.prompt) throw new Error("Prompt file changed since the run started; cannot resume.");
  if (sha256File(join(ctx.root, criteriaFile)) !== config.hashes.criteria) throw new Error("Criteria file changed since the run started; cannot resume.");
  const records = await loadRecords(ctx, config.send);
  const { system, schema } = prepare(ctx, config.args, criteria);
  const paramsFor = (pmid: string) => buildParams(config.settings, system, renderRecord(records.get(pmid)!, config.mode), schema);
  return finishRun(ctx, config, new Anthropic(), paramsFor, criteriaFile);
}

async function finishRun(
  ctx: Ctx,
  config: RunConfig,
  client: Anthropic,
  paramsFor: (pmid: string) => ReturnType<typeof buildParams>,
  criteriaFile: string,
): Promise<number> {
  const { root, log } = ctx;
  const dir = join(root, "results", "raw", config.runId);
  const { criteria } = loadCriteria(root, config.args.review);
  const { ids, system, schema } = prepare(ctx, config.args, criteria);

  const res = await runBatchScreening({ dir, api: sdkBatchApi(client), pmids: config.send, paramsFor, ruleIds: ids, log });
  const decisions = buildDecisions(res.outcomes, config.passThrough);
  writeFileSync(join(dir, "decisions.jsonl"), decisions.map((d) => JSON.stringify(d)).join("\n") + "\n");

  const finishedAt = new Date();
  const actual = costUsd(config.settings.model, res.tokens);
  const failed = res.outcomes.filter((o) => o.source === "failed");
  const sentAttempts = res.rounds.reduce((s, r) => s + r.pmids.length, 0);
  const manifest = {
    runId: config.runId,
    createdAt: config.createdAt,
    finishedAt: finishedAt.toISOString(),
    wallTimeSeconds: Math.round((finishedAt.getTime() - new Date(config.createdAt).getTime()) / 1000),
    review: config.args.review,
    mode: config.mode,
    model: config.settings.model,
    settings: { ...config.settings, thinkingParam: thinkingParam(config.settings), api: "message-batches", structuredOutput: "output_config.format json_schema" },
    selection: config.selection,
    prompt: {
      templateFile: config.args.prompt,
      templateSha256: config.hashes.prompt,
      systemPromptSha256: sha256(system),
      stages: [...STAGES],
      ruleIds: ids,
    },
    criteria: { file: criteriaFile, sha256: config.hashes.criteria },
    outputSchemaSha256: sha256(stableStringify(schema)),
    parserVersion: PARSER_VERSION,
    batches: res.rounds.map((r) => ({ round: r.round, batchId: r.batchId, requests: r.pmids.length, submittedAt: r.submittedAt, endedAt: r.endedAt ?? null, requestCounts: r.requestCounts ?? null })),
    records: {
      selected: config.selected.length,
      sent: config.send.length,
      passedThrough: config.passThrough.length,
      validFirstTry: res.outcomes.filter((o) => o.source === "model" && o.round === 1).length,
      retried: res.retried,
      failedAfterRetry: failed.length,
      sentAttempts,
    },
    failures: failed.map((o) => ({ pmid: o.pmid, error: o.source === "failed" ? o.error : "" })),
    decisions: countDecisions(decisions),
    tokens: {
      input: res.tokens.input,
      cacheWrite5m: res.tokens.cacheWrite5m,
      cacheWrite1h: res.tokens.cacheWrite1h,
      cacheRead: res.tokens.cacheRead,
      output: res.tokens.output,
    },
    cost: { actualUsd: Number(actual.toFixed(6)), pricesChecked: PRICES_CHECKED, batchDiscount: BATCH_DISCOUNT, estimate: config.estimate },
  };
  mkdirSync(join(root, "results", "runs"), { recursive: true });
  writeFileSync(join(root, "results", "runs", `${config.runId}.json`), JSON.stringify(manifest, null, 2) + "\n");

  const d = manifest.decisions;
  console.log(
    [
      `== ${config.runId}`,
      `sent ${config.send.length}, passed through ${config.passThrough.length}; retried ${res.retried}, failed after retry ${failed.length}`,
      `decisions: include ${d.include}, unsure ${d.unsure}, exclude ${d.exclude}, pass-through ${d.passThroughInclude}, failed->unsure ${d.failedAsUnsure}`,
      `tokens: input ${res.tokens.input}, cache write ${res.tokens.cacheWrite5m + res.tokens.cacheWrite1h}, cache read ${res.tokens.cacheRead}, output ${res.tokens.output}`,
      `cost US$${actual.toFixed(4)}; wall time ${manifest.wallTimeSeconds}s`,
    ].join("\n"),
  );
  return 0;
}
