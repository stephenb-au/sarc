// Screening through the Message Batches API: build requests, submit, poll, collect, retry failures once.
// State (batch ids) is saved in the run folder before polling, so an interrupted run can resume.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { parseScreeningMessage, type ScreeningOutput } from "./schema.ts";
import { addTokens, tokensFromUsage, zeroTokens, type TokenCounts } from "./pricing.ts";
import { thinkingParam, type ScreenSettings } from "./settings.ts";

export type BatchRequest = Anthropic.Messages.Batches.BatchCreateParams.Request;
export type BatchResult = Anthropic.Messages.Batches.MessageBatchIndividualResponse;
export type MessageParams = Anthropic.Messages.MessageCreateParamsNonStreaming;

/** The slice of the Batches API the runner uses (the SDK client, or a fake in tests). */
export interface BatchApi {
  create(requests: BatchRequest[]): Promise<{ id: string }>;
  retrieve(id: string): Promise<{ processing_status: string; request_counts: Record<string, number> }>;
  results(id: string): Promise<AsyncIterable<BatchResult>>;
}

export function sdkBatchApi(client: Anthropic): BatchApi {
  return {
    create: (requests) => client.messages.batches.create({ requests }),
    retrieve: async (id) => {
      const b = await client.messages.batches.retrieve(id);
      return { processing_status: b.processing_status, request_counts: { ...b.request_counts } };
    },
    results: (id) => client.messages.batches.results(id),
  };
}

/** One screening request: cached system prompt, one record, structured output. */
export function buildParams(
  s: ScreenSettings,
  systemPrompt: string,
  userMessage: string,
  jsonSchema: Record<string, unknown>,
): MessageParams {
  return {
    model: s.model,
    max_tokens: s.maxTokens,
    system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral", ttl: s.cacheTtl } }],
    messages: [{ role: "user", content: userMessage }],
    output_config: { effort: s.effort, format: { type: "json_schema", schema: jsonSchema } },
    thinking: thinkingParam(s),
  };
}

export const customId = (pmid: string, round: number) => `pmid-${pmid}-r${round}`;
export function pmidFromCustomId(id: string): string | null {
  return /^pmid-(\d+)-r\d+$/.exec(id)?.[1] ?? null;
}

export type Outcome =
  | { pmid: string; source: "model"; round: number; output: ScreeningOutput }
  | { pmid: string; source: "failed"; round: number; error: string };

export interface RoundState {
  round: number;
  batchId: string;
  pmids: string[];
  submittedAt: string;
  endedAt?: string;
  collected: boolean;
  requestCounts?: Record<string, number>;
}

interface RunState {
  rounds: RoundState[];
}

export interface RunnerOptions {
  dir: string;
  api: BatchApi;
  /** PMIDs to send to the model. */
  pmids: string[];
  /** Request params for a PMID (must be deterministic so retries and resumes match). */
  paramsFor: (pmid: string) => MessageParams;
  ruleIds: readonly string[];
  /** Total attempts per record (first try + retries). Default 2: retried once. */
  maxRounds?: number;
  pollMs?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
  now?: () => Date;
}

export interface RunnerResult {
  outcomes: Outcome[];
  rounds: RoundState[];
  tokens: TokenCounts;
  /** Records whose first response failed and were sent again. */
  retried: number;
}

const statePath = (dir: string) => join(dir, "state.json");
const rawPath = (dir: string, round: number) => join(dir, `raw-r${round}.jsonl`);

function loadState(dir: string): RunState {
  return existsSync(statePath(dir)) ? (JSON.parse(readFileSync(statePath(dir), "utf8")) as RunState) : { rounds: [] };
}
function saveState(dir: string, s: RunState): void {
  writeFileSync(statePath(dir), JSON.stringify(s, null, 2) + "\n");
}

/** Read one round's saved results and judge each one. Usage is counted for every result that cost tokens. */
function evaluateRound(dir: string, round: RoundState, ruleIds: readonly string[]) {
  const ok = new Map<string, ScreeningOutput>();
  const failed = new Map<string, string>();
  let tokens = zeroTokens();
  const seen = new Set<string>();
  const lines = readFileSync(rawPath(dir, round.round), "utf8").split("\n").filter(Boolean);
  for (const line of lines) {
    const r = JSON.parse(line) as BatchResult;
    const pmid = pmidFromCustomId(r.custom_id);
    if (!pmid || !round.pmids.includes(pmid)) continue;
    seen.add(pmid);
    if (r.result.type === "succeeded") {
      const msg = r.result.message;
      tokens = addTokens(tokens, tokensFromUsage(msg.usage));
      const parsed = parseScreeningMessage(msg, ruleIds);
      if (parsed.ok) ok.set(pmid, parsed.value);
      else failed.set(pmid, parsed.error);
    } else if (r.result.type === "errored") {
      failed.set(pmid, `errored: ${r.result.error.error.type}`);
    } else {
      failed.set(pmid, r.result.type);
    }
  }
  for (const p of round.pmids) if (!seen.has(p)) failed.set(p, "no result returned");
  return { ok, failed, tokens };
}

export async function runBatchScreening(o: RunnerOptions): Promise<RunnerResult> {
  const maxRounds = o.maxRounds ?? 2;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = o.log ?? (() => {});
  const now = o.now ?? (() => new Date());
  const pollMs = o.pollMs ?? 30_000;
  const state = loadState(o.dir);

  const outcomes = new Map<string, Outcome>();
  let tokens = zeroTokens();
  let pending = [...o.pmids];
  let retried = 0;

  for (let round = 1; round <= maxRounds && pending.length > 0; round++) {
    let rs = state.rounds.find((r) => r.round === round);
    if (!rs) {
      const requests = pending.map((pmid) => ({ custom_id: customId(pmid, round), params: o.paramsFor(pmid) }));
      const batch = await o.api.create(requests);
      rs = { round, batchId: batch.id, pmids: pending, submittedAt: now().toISOString(), collected: false };
      state.rounds.push(rs);
      saveState(o.dir, state); // saved before polling, so a crash can resume
      log(`round ${round}: submitted batch ${batch.id} (${pending.length} requests)`);
    } else {
      log(`round ${round}: resuming batch ${rs.batchId}`);
    }

    if (!rs.collected) {
      for (;;) {
        const b = await o.api.retrieve(rs.batchId);
        if (b.processing_status === "ended") {
          rs.requestCounts = b.request_counts;
          break;
        }
        log(`round ${round}: ${b.processing_status} ${JSON.stringify(b.request_counts)}`);
        await sleep(pollMs);
      }
      const out: string[] = [];
      for await (const r of await o.api.results(rs.batchId)) out.push(JSON.stringify(r));
      writeFileSync(rawPath(o.dir, round), out.join("\n") + (out.length ? "\n" : ""));
      rs.collected = true;
      rs.endedAt = now().toISOString();
      saveState(o.dir, state);
      log(`round ${round}: collected ${out.length} results`);
    }

    const ev = evaluateRound(o.dir, rs, o.ruleIds);
    tokens = addTokens(tokens, ev.tokens);
    for (const [pmid, output] of ev.ok) outcomes.set(pmid, { pmid, source: "model", round, output });
    for (const [pmid, error] of ev.failed) outcomes.set(pmid, { pmid, source: "failed", round, error });
    pending = [...ev.failed.keys()];
    if (pending.length && round < maxRounds) {
      retried += pending.length;
      log(`round ${round}: ${pending.length} failed; retrying (${[...ev.failed.values()].slice(0, 3).join("; ")})`);
    }
  }
  return { outcomes: o.pmids.map((p) => outcomes.get(p)!), rounds: state.rounds, tokens, retried };
}
