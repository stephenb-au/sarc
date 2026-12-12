// Build the screening prompt: a stable system prompt from the review's criteria (cacheable), and one
// user message per record. The review's title, journal and authors never appear in either.
import type { PubmedRecord } from "@sarc/sources";
import { rulesForStages, ruleIds, type Criteria, type Rule, type Stage } from "./criteria.ts";

export type ScreenMode = "abstract" | "title_only";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

function formatRules(rules: Rule[]): string {
  if (rules.length === 0) return "(none at this stage)";
  return rules
    .map((r) => `- ${r.id}: ${oneLine(r.rule)}` + (r.detail ? `\n  Note: ${oneLine(r.detail)}` : ""))
    .join("\n");
}

/** Fill the template's placeholders. Throws if any placeholder is left unfilled. */
export function renderSystemPrompt(template: string, criteria: Criteria, stages: readonly Stage[] = ["abstract"]): string {
  const rules = rulesForStages(criteria, stages);
  const values: Record<string, string> = {
    QUESTION: oneLine(criteria.question),
    INCLUDE_RULES: formatRules(rules.include),
    EXCLUDE_RULES: formatRules(rules.exclude),
    RULE_IDS: ruleIds(criteria, stages).join(", "),
  };
  const out = template.replace(/\{\{([A-Z_]+)\}\}/g, (whole, key: string) => {
    const v = values[key];
    if (v === undefined) throw new Error(`Unknown placeholder ${whole} in prompt template`);
    return v;
  });
  return out.trim() + "\n";
}

const LANGUAGES: Record<string, string> = {
  eng: "English", fre: "French", ger: "German", jpn: "Japanese", spa: "Spanish", ita: "Italian",
  chi: "Chinese", rus: "Russian", por: "Portuguese", pol: "Polish", dut: "Dutch", cze: "Czech",
  kor: "Korean", tur: "Turkish", swe: "Swedish", dan: "Danish", nor: "Norwegian", fin: "Finnish",
  hun: "Hungarian", heb: "Hebrew", gre: "Greek", srp: "Serbian", hrv: "Croatian", slv: "Slovenian",
  ukr: "Ukrainian", rum: "Romanian", bul: "Bulgarian", per: "Persian", ara: "Arabic", und: "Undetermined",
};

/**
 * One record as the user message. Deliberately leaves out PMID, DOI and authors, which could cue the
 * model to recall a specific paper. In title-only mode the abstract is withheld even if present.
 */
export function renderRecord(r: PubmedRecord, mode: ScreenMode = "abstract"): string {
  const mesh = r.meshHeadings.map(
    (h) => h.descriptor + (h.qualifiers.length ? ` / ${h.qualifiers.join(", ")}` : "") + (h.major ? " (major topic)" : ""),
  );
  const lines = [
    `Title: ${r.title || "(no title)"}`,
    `Journal: ${r.journal ?? "(not given)"}`,
    `Year: ${r.year ?? "(not given)"}`,
    `Publication types: ${r.publicationTypes.join("; ") || "(not given)"}`,
    `Language: ${r.languages.map((l) => LANGUAGES[l] ?? l).join(", ") || "(not given)"}`,
    `MeSH headings: ${mesh.join("; ") || "(none)"}`,
    "",
  ];
  if (mode === "title_only" || !r.abstract) {
    lines.push("Abstract: (no abstract available)");
  } else {
    lines.push("Abstract:", r.abstract);
  }
  return lines.join("\n");
}
