import { describe, expect, it } from "vitest";
import { decisionJsonSchema, parseScreeningMessage } from "./schema.ts";

const ids = ["I1", "I2", "E1"];
const msg = (obj: unknown, stop = "end_turn") => ({ stop_reason: stop, content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj) }] });
const good = { reason: "Synthetic reason.", criteria: ["I2"], decision: "unsure", inclusion_score: 55 };

describe("parseScreeningMessage", () => {
  it("accepts a valid response", () => {
    expect(parseScreeningMessage(msg(good), ids)).toEqual({ ok: true, value: good });
  });

  it.each([
    ["score out of range", { ...good, inclusion_score: 101 }],
    ["non-integer score", { ...good, inclusion_score: 5.5 }],
    ["unknown rule id", { ...good, criteria: ["X9"] }],
    ["bad decision", { ...good, decision: "maybe" }],
    ["empty reason", { ...good, reason: " " }],
    ["extra field", { ...good, extra: 1 }],
    ["missing field", { reason: "r", criteria: [], decision: "include" }],
  ])("rejects %s", (_, obj) => {
    expect(parseScreeningMessage(msg(obj), ids).ok).toBe(false);
  });

  it("rejects non-JSON text and abnormal stops", () => {
    expect(parseScreeningMessage(msg("not json"), ids)).toEqual({ ok: false, error: "response is not JSON" });
    expect(parseScreeningMessage(msg(good, "max_tokens"), ids)).toEqual({ ok: false, error: "stop_reason max_tokens" });
    expect(parseScreeningMessage(msg(good, "refusal"), ids).ok).toBe(false);
  });

  it("ignores thinking blocks", () => {
    const m = { stop_reason: "end_turn", content: [{ type: "thinking" }, { type: "text", text: JSON.stringify(good) }] };
    expect(parseScreeningMessage(m, ids).ok).toBe(true);
  });
});

describe("decisionJsonSchema", () => {
  it("restricts criteria to the review's rule ids and requires every field", () => {
    const s = decisionJsonSchema(ids) as { required: string[]; properties: { criteria: { items: { enum: string[] } } }; additionalProperties: boolean };
    expect(s.properties.criteria.items.enum).toEqual(ids);
    expect(s.required).toEqual(["reason", "criteria", "decision", "inclusion_score"]);
    expect(s.additionalProperties).toBe(false);
  });
});
