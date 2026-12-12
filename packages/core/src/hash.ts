import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
export const sha256File = (path: string) => sha256(readFileSync(path));

/** Hash of a PMID list that does not depend on order or duplicates. */
export const sha256Pmids = (pmids: readonly string[]) =>
  sha256([...new Set(pmids)].sort((a, b) => Number(a) - Number(b)).join("\n") + "\n");

/** Stable JSON (sorted keys) for hashing objects such as the output schema. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}
