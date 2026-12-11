// @sarc/cli — Command-line entry point: fetch | screen | score.
//   pnpm sarc fetch --review erj-2022 | jaha-2021 | all [--refresh]
//   pnpm sarc fetch --pmids 21427276,29610956,32184028 --name jaha-2021-hard-cases [--refresh]
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fetchPmidSet, fetchReview } from "./fetch.ts";
import { findRepoRoot, listReviewsWithSearch } from "./review.ts";

const USAGE = `Usage:
  sarc fetch --review <id>|all [--refresh]
  sarc fetch --pmids <pmid,pmid,...> --name <set-name> [--refresh]`;

const log = (msg: string) => console.error(msg);

function printSummary(s: {
  name: string;
  search: { count: number; previousCount: { date: string; records: number } | null; phrasesNotFound: string[] } | null;
  records: { fetched: number; fromCache: number; fromNetwork: number; withAbstract: number; withoutAbstract: number; notReturnedByPubmed: string[] };
  gold: { includedTotal: number; found: number; missing: string[] } | null;
  requests: { esearch: number; efetch: number };
}) {
  const lines = [`== ${s.name}`];
  if (s.search) {
    const prev = s.search.previousCount;
    lines.push(
      `records: ${s.search.count}` +
        (prev ? ` (was ${prev.records} on ${prev.date}${prev.records === s.search.count ? ", unchanged" : ", CHANGED"})` : ""),
    );
    if (s.search.phrasesNotFound.length) lines.push(`phrases not found (warning only): ${s.search.phrasesNotFound.length}`);
  }
  const r = s.records;
  lines.push(`fetched: ${r.fetched} (cache ${r.fromCache}, network ${r.fromNetwork}); with abstract ${r.withAbstract}, without ${r.withoutAbstract}`);
  if (r.notReturnedByPubmed.length) lines.push(`not returned by PubMed: ${r.notReturnedByPubmed.join(", ")}`);
  if (s.gold) lines.push(`gold: ${s.gold.found}/${s.gold.includedTotal} found` + (s.gold.missing.length ? `; missing ${s.gold.missing.join(", ")}` : ""));
  lines.push(`requests: esearch ${s.requests.esearch}, efetch ${s.requests.efetch}`);
  console.log(lines.join("\n"));
}

async function main(argv: string[]): Promise<number> {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      review: { type: "string" },
      pmids: { type: "string" },
      name: { type: "string" },
      refresh: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command] = positionals;
  if (values.help || command !== "fetch") {
    console.error(USAGE);
    return values.help ? 0 : 2;
  }

  const root = findRepoRoot();
  const envFile = join(root, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const opts = { root, refresh: values.refresh, log };

  if (values.review && values.pmids) throw new Error("Use either --review or --pmids, not both.");
  if (values.review) {
    const ids = values.review === "all" ? listReviewsWithSearch(root) : [values.review];
    for (const id of ids) printSummary(await fetchReview(id, opts));
    return 0;
  }
  if (values.pmids) {
    if (!values.name || !/^[a-z0-9][a-z0-9-]*$/.test(values.name)) {
      throw new Error("--pmids needs --name <set-name> (lowercase letters, digits and hyphens).");
    }
    const pmids = values.pmids.split(",").map((p) => p.trim()).filter(Boolean);
    const bad = pmids.filter((p) => !/^\d+$/.test(p));
    if (bad.length) throw new Error(`Not PMIDs: ${bad.join(", ")}`);
    printSummary(await fetchPmidSet(values.name, pmids, opts));
    return 0;
  }
  console.error(USAGE);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
