// Monthly budget guard: this month's spend comes from committed run manifests (results/runs/*.json).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** "YYYY-MM" in UTC. */
export const monthKey = (d: Date) => d.toISOString().slice(0, 7);

export interface SpendEntry {
  runId: string;
  createdAt: string;
  costUsd: number;
}

/** Actual cost of every manifest in `dir`. Manifests without a numeric cost are skipped. */
export function readSpend(dir: string): SpendEntry[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      const m = JSON.parse(readFileSync(join(dir, f), "utf8")) as {
        runId?: string;
        createdAt?: string;
        cost?: { actualUsd?: unknown };
      };
      const cost = m.cost?.actualUsd;
      return typeof cost === "number" && m.createdAt ? [{ runId: m.runId ?? f, createdAt: m.createdAt, costUsd: cost }] : [];
    });
}

/**
 * Runs started but not finished: a raw run folder (results/raw/<id>/config.json) with no manifest
 * in `runsDir`. Each counts at its no-cache estimate, so runs started one after another cannot
 * together pass the guard while earlier ones are still in flight.
 */
export function readInFlight(rawDir: string, runsDir: string): SpendEntry[] {
  if (!existsSync(rawDir)) return [];
  return readdirSync(rawDir).flatMap((id) => {
    const cfg = join(rawDir, id, "config.json");
    if (!existsSync(cfg) || existsSync(join(runsDir, `${id}.json`))) return [];
    const c = JSON.parse(readFileSync(cfg, "utf8")) as { runId?: string; createdAt?: string; estimate?: { noCacheUsd?: unknown } };
    const est = c.estimate?.noCacheUsd;
    return typeof est === "number" && c.createdAt ? [{ runId: c.runId ?? id, createdAt: c.createdAt, costUsd: est }] : [];
  });
}

export function spentThisMonth(entries: readonly SpendEntry[], now = new Date()): number {
  const key = monthKey(now);
  return entries.filter((e) => e.createdAt.slice(0, 7) === key).reduce((s, e) => s + e.costUsd, 0);
}

export interface BudgetCheck {
  ok: boolean;
  budgetUsd: number;
  spentUsd: number;
  estimateUsd: number;
  message: string;
}

/** Refuse when this month's spend plus the run's estimate would exceed the budget. */
export function checkBudget(budgetUsd: number, spentUsd: number, estimateUsd: number): BudgetCheck {
  if (!Number.isFinite(budgetUsd) || budgetUsd < 0) {
    return { ok: false, budgetUsd, spentUsd, estimateUsd, message: "SARC_MONTHLY_BUDGET_USD is not a valid amount." };
  }
  const total = spentUsd + estimateUsd;
  const ok = total <= budgetUsd;
  const fmt = (n: number) => `US$${n.toFixed(4)}`;
  const message = ok
    ? `Budget OK: spent ${fmt(spentUsd)} this month + estimate ${fmt(estimateUsd)} = ${fmt(total)} <= cap ${fmt(budgetUsd)}.`
    : `REFUSED: spent ${fmt(spentUsd)} this month + estimate ${fmt(estimateUsd)} = ${fmt(total)} > cap ${fmt(budgetUsd)} (SARC_MONTHLY_BUDGET_USD).`;
  return { ok, budgetUsd, spentUsd, estimateUsd, message };
}
