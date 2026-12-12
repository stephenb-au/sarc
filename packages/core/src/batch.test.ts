import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildParams, runBatchScreening, type BatchApi, type BatchRequest, type BatchResult } from "./batch.ts";
import { buildDecisions, countDecisions } from "./decisions.ts";
import { defaultSettings } from "./settings.ts";

const ids = ["I1", "E1"];
const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 500, cache_creation_input_tokens: 0, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } };

function succeeded(customId: string, body: unknown): BatchResult {
  return {
    custom_id: customId,
    result: { type: "succeeded", message: { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(body) }], usage } },
  } as unknown as BatchResult;
}

/** Fake Batches API. `answer(pmid, round)` gives the body (or null for an errored result). */
function fakeApi(answer: (pmid: string, round: number) => unknown) {
  const created: BatchRequest[][] = [];
  const batches = new Map<string, BatchRequest[]>();
  const api: BatchApi = {
    async create(requests) {
      created.push(requests);
      const id = `batch_${created.length}`;
      batches.set(id, requests);
      return { id };
    },
    async retrieve() {
      return { processing_status: "ended", request_counts: { succeeded: 1 } };
    },
    async results(id) {
      const reqs = batches.get(id)!;
      return (async function* () {
        for (const r of reqs) {
          const [, pmid, round] = /^pmid-(\d+)-r(\d+)$/.exec(r.custom_id)!;
          const body = answer(pmid!, Number(round));
          yield body === null
            ? ({ custom_id: r.custom_id, result: { type: "errored", error: { type: "error", error: { type: "api_error", message: "x" } } } } as unknown as BatchResult)
            : succeeded(r.custom_id, body);
        }
      })();
    },
  };
  return { api, created };
}

const ok = (decision: string) => ({ reason: "Synthetic.", criteria: ["I1"], decision, inclusion_score: 40 });
const params = (pmid: string) => buildParams(defaultSettings("claude-haiku-5-5"), "SYSTEM", `record ${pmid}`, {});

describe("runBatchScreening", () => {
  it("retries invalid responses once, then records them as failed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sarc-batch-"));
    const { api, created } = fakeApi((pmid, round) => {
      if (pmid === "1") return ok("exclude");
      if (pmid === "2") return round === 1 ? { bad: true } : ok("include"); // fixed on retry
      if (pmid === "3") return null; // errors both times
      return { ...ok("unsure"), inclusion_score: 500 }; // invalid both times
    });
    const res = await runBatchScreening({ dir, api, pmids: ["1", "2", "3", "4"], paramsFor: params, ruleIds: ids, sleep: async () => {} });
    expect(created.map((c) => c.map((r) => r.custom_id))).toEqual([
      ["pmid-1-r1", "pmid-2-r1", "pmid-3-r1", "pmid-4-r1"],
      ["pmid-2-r2", "pmid-3-r2", "pmid-4-r2"],
    ]);
    expect(res.retried).toBe(3);
    expect(res.outcomes.map((o) => [o.pmid, o.source, o.round])).toEqual([
      ["1", "model", 1],
      ["2", "model", 2],
      ["3", "failed", 2],
      ["4", "failed", 2],
    ]);
    // Usage counts every succeeded response, valid or not: 1+2+4 in round 1, 2+4 in round 2.
    expect(res.tokens).toEqual({ input: 500, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 2500, output: 100 });
    const state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
    expect(state.rounds.map((r: { batchId: string; collected: boolean }) => [r.batchId, r.collected])).toEqual([["batch_1", true], ["batch_2", true]]);
  });

  it("resumes a submitted batch without creating a new one", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sarc-batch-"));
    const first = fakeApi(() => ok("include"));
    await runBatchScreening({ dir, api: first.api, pmids: ["1"], paramsFor: params, ruleIds: ids });
    const second = fakeApi(() => ok("include"));
    const res = await runBatchScreening({ dir, api: second.api, pmids: ["1"], paramsFor: params, ruleIds: ids });
    expect(second.created).toHaveLength(0);
    expect(res.outcomes[0]).toMatchObject({ pmid: "1", source: "model" });
  });

  it("builds requests with a cached system prompt, structured output and the model's thinking setting", () => {
    const p = buildParams(defaultSettings("claude-sonnet-5-5"), "SYS", "REC", { type: "object" });
    expect(p.system).toEqual([{ type: "text", text: "SYS", cache_control: { type: "ephemeral", ttl: "1h" } }]);
    expect(p.output_config).toEqual({ effort: "high", format: { type: "json_schema", schema: { type: "object" } } });
    expect(p.thinking).toEqual({ type: "between_tools" });
    expect(buildParams(defaultSettings("claude-haiku-5-5"), "S", "R", {}).thinking).toEqual({ type: "disabled" });
  });
});

describe("decisions", () => {
  it("passes no-abstract records through as include and counts failed as unsure", () => {
    const ds = buildDecisions(
      [
        { pmid: "5", source: "model", round: 1, output: { reason: "r", criteria: ["E1"], decision: "exclude", inclusion_score: 3 } },
        { pmid: "6", source: "model", round: 1, output: { reason: "r", criteria: [], decision: "unsure", inclusion_score: 50 } },
        { pmid: "7", source: "failed", round: 2, error: "schema" },
      ],
      ["8"],
    );
    expect(ds.find((d) => d.pmid === "8")).toMatchObject({ source: "pass_through", decision: "include", reason: "no_abstract" });
    expect(ds.find((d) => d.pmid === "7")).toMatchObject({ source: "failed", decision: "unsure" });
    expect(countDecisions(ds)).toEqual({ include: 0, exclude: 1, unsure: 1, passThroughInclude: 1, failedAsUnsure: 1, screenedIn: 3, screenedOut: 1 });
  });
});
