// @sarc/cli — Command-line entry point: fetch | screen | score.
//   pnpm sarc fetch --review erj-2022 | jaha-2021 | all [--refresh] [--update-pool]
//   pnpm sarc fetch --pmids 21427276,29610956,32184028 --name jaha-2021-hard-cases [--refresh]
//   pnpm sarc fetch --pool erj-2022            (cache a pinned pool's records by PMID; no search)
//   pnpm sarc screen --review erj-2022 --model claude-haiku-5-5 [--sample 40 --seed 7] [--exclude-gold]
//        [--pmids-file f] [--title-only] [--estimate] [--effort e] [--thinking off|adaptive]
//   pnpm sarc screen --resume <run-id>
//   pnpm sarc score --run <run-id> | --runs <id,id,...> | --humans
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fetchPmidSet, fetchReview, refreshPool } from "./fetch.ts";
import { DEFAULT_PROMPT, resume, screen } from "./screen.ts";
import { findRepoRoot, listReviewsWithSearch } from "./review.ts";
import { scoreHumans, scoreRun, scoreRuns } from "./score.ts";
import { scoreThinking, selectThinkingTest } from "./thinking.ts";

const USAGE = `Usage:
  sarc fetch --review <id>|all [--refresh] [--update-pool]
  sarc fetch --pmids <pmid,pmid,...> --name <set-name> [--refresh]
  sarc fetch --pool <pool-name> [--refresh]
  sarc screen --review <id> --model <model> [--sample N --seed S] [--exclude-gold] [--pmids-file f]
              [--title-only] [--estimate] [--prompt file] [--effort e] [--thinking off|adaptive] [--pool name]
  sarc screen --resume <run-id>
  sarc score --run <run-id> | --runs <id,id,...> | --humans | --thinking-test <model>
  sarc thinking-test --model <model> --seed <seed>   (pin the thinking-on test records)`;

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
      "update-pool": { type: "boolean", default: false },
      pool: { type: "string" },
      model: { type: "string" },
      sample: { type: "string" },
      seed: { type: "string" },
      "exclude-gold": { type: "boolean", default: false },
      "pmids-file": { type: "string" },
      "title-only": { type: "boolean", default: false },
      estimate: { type: "boolean", default: false },
      prompt: { type: "string" },
      effort: { type: "string" },
      thinking: { type: "string" },
      resume: { type: "string" },
      run: { type: "string" },
      runs: { type: "string" },
      humans: { type: "boolean", default: false },
      "thinking-test": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command] = positionals;
  if (values.help || !["fetch", "screen", "score", "thinking-test"].includes(command ?? "")) {
    console.error(USAGE);
    return values.help ? 0 : 2;
  }

  const root = findRepoRoot();
  const envFile = join(root, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const opts = { root, refresh: values.refresh, updatePool: values["update-pool"], log };

  if (command === "score") {
    const ctx = { root, log };
    const chosen = [values.run, values.runs, values.humans || undefined, values["thinking-test"]].filter((v) => v !== undefined);
    if (chosen.length !== 1) throw new Error("score needs exactly one of --run <run-id>, --runs <id,id,...>, --humans or --thinking-test <model>.");
    if (values.run) scoreRun(ctx, values.run);
    else if (values["thinking-test"]) scoreThinking(ctx, values["thinking-test"]);
    else if (values.runs) scoreRuns(ctx, values.runs.split(",").map((s) => s.trim()).filter(Boolean));
    else scoreHumans(ctx);
    return 0;
  }

  if (command === "thinking-test") {
    if (!values.model || !values.seed || !/^\d+$/.test(values.seed)) throw new Error("thinking-test needs --model and --seed <whole number>.");
    selectThinkingTest({ root, log }, values.model, Number(values.seed));
    return 0;
  }

  if (command === "screen") {
    if (values.resume) return resume({ root, log }, values.resume);
    if (!values.review || !values.model) throw new Error("screen needs --review and --model (or --resume <run-id>).");
    const int = (v: string | undefined, name: string) => {
      if (v === undefined) return undefined;
      if (!/^\d+$/.test(v)) throw new Error(`--${name} must be a whole number`);
      return Number(v);
    };
    return screen(
      { root, log },
      {
        review: values.review,
        model: values.model,
        sample: int(values.sample, "sample"),
        seed: int(values.seed, "seed"),
        excludeGold: values["exclude-gold"],
        pmidsFile: values["pmids-file"],
        titleOnly: values["title-only"],
        estimate: values.estimate,
        prompt: values.prompt ?? DEFAULT_PROMPT,
        effort: values.effort,
        thinking: values.thinking,
        pool: values.pool,
      },
    );
  }

  if (values.pool) {
    console.log(JSON.stringify(await refreshPool(values.pool, opts), null, 2));
    return 0;
  }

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
