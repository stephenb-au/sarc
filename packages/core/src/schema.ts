// The structured decision the model returns, as a JSON schema for the API and a zod schema to check it.
import { z } from "zod";

export const DECISIONS = ["include", "exclude", "unsure"] as const;
export type Decision = (typeof DECISIONS)[number];

/**
 * JSON schema sent with output_config.format. `reason` comes first so the model states its reason
 * before committing to a decision. Range limits on the score are checked by zod afterwards.
 */
export function decisionJsonSchema(ruleIds: readonly string[]): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["reason", "criteria", "decision", "inclusion_score"],
    properties: {
      reason: { type: "string", description: "One sentence in your own words. Do not quote the record." },
      criteria: { type: "array", items: { type: "string", enum: [...ruleIds] } },
      decision: { type: "string", enum: [...DECISIONS] },
      inclusion_score: { type: "integer", description: "0 to 100" },
    },
  };
}

export function screeningOutputSchema(ruleIds: readonly string[]) {
  const ids = new Set(ruleIds);
  return z
    .object({
      reason: z.string().trim().min(1),
      criteria: z.array(z.string().refine((id) => ids.has(id), "unknown rule id")),
      decision: z.enum(DECISIONS),
      inclusion_score: z.number().int().min(0).max(100),
    })
    .strict();
}
export type ScreeningOutput = z.infer<ReturnType<typeof screeningOutputSchema>>;

/** The parts of a Messages API response the parser needs. */
export interface MessageLike {
  stop_reason: string | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
}

export type ParseResult = { ok: true; value: ScreeningOutput } | { ok: false; error: string };

/** Check one response: normal stop, one JSON text block, valid against the schema. */
export function parseScreeningMessage(msg: MessageLike, ruleIds: readonly string[]): ParseResult {
  if (msg.stop_reason !== "end_turn") return { ok: false, error: `stop_reason ${msg.stop_reason}` };
  const text = msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "response is not JSON" };
  }
  const parsed = screeningOutputSchema(ruleIds).safeParse(json);
  if (!parsed.success) return { ok: false, error: `schema: ${parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ")}` };
  return { ok: true, value: parsed.data };
}
