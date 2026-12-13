// Small statistics helpers: proportions with Wilson intervals, Cohen's and Fleiss' kappa, quantiles.

/** z for a two-sided 95% interval. */
export const Z95 = 1.959963984540054;

export interface Proportion {
  k: number;
  n: number;
  /** k / n, or null when n is 0 (undefined, not zero). */
  value: number | null;
  /** Wilson score interval, or null when n is 0. */
  ci95: [number, number] | null;
}

/** Wilson score interval for k successes out of n (Wilson 1927; Newcombe 1998, method 3). */
export function wilson(k: number, n: number, z = Z95): [number, number] | null {
  if (n <= 0) return null;
  if (k < 0 || k > n) throw new Error(`wilson: k=${k} outside 0..${n}`);
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [k === 0 ? 0 : Math.max(0, centre - half), k === n ? 1 : Math.min(1, centre + half)];
}

export function proportion(k: number, n: number): Proportion {
  return { k, n, value: n > 0 ? k / n : null, ci95: wilson(k, n) };
}

/** 2x2 table of two raters' yes/no calls on the same items. */
export interface TwoByTwo {
  both: number;
  onlyA: number;
  onlyB: number;
  neither: number;
}

export interface KappaResult {
  /** Observed agreement. */
  po: number | null;
  /** Agreement expected by chance. */
  pe: number | null;
  /** Null when undefined (no items, or chance agreement is 1). */
  kappa: number | null;
}

/** Cohen's kappa for two raters and two categories. */
export function cohenKappa(t: TwoByTwo): KappaResult {
  const n = t.both + t.onlyA + t.onlyB + t.neither;
  if (n === 0) return { po: null, pe: null, kappa: null };
  const po = (t.both + t.neither) / n;
  const aYes = (t.both + t.onlyA) / n;
  const bYes = (t.both + t.onlyB) / n;
  const pe = aYes * bYes + (1 - aYes) * (1 - bYes);
  return { po, pe, kappa: pe === 1 ? null : (po - pe) / (1 - pe) };
}

/**
 * Fleiss' kappa. `counts[i][j]` = number of raters who put item i in category j; every row must
 * sum to the same number of raters (at least 2).
 */
export function fleissKappa(counts: readonly (readonly number[])[]): KappaResult {
  const N = counts.length;
  if (N === 0) return { po: null, pe: null, kappa: null };
  const n = counts[0]!.reduce((a, b) => a + b, 0);
  if (n < 2) throw new Error("fleissKappa: need at least 2 raters per item");
  const k = counts[0]!.length;
  const colTotals = new Array<number>(k).fill(0);
  let pSum = 0;
  for (const row of counts) {
    if (row.length !== k || row.reduce((a, b) => a + b, 0) !== n) throw new Error("fleissKappa: rows must have equal rater totals");
    let sq = 0;
    row.forEach((c, j) => {
      colTotals[j]! += c;
      sq += c * c;
    });
    pSum += (sq - n) / (n * (n - 1));
  }
  const po = pSum / N;
  const pe = colTotals.reduce((s, c) => s + (c / (N * n)) ** 2, 0);
  return { po, pe, kappa: pe === 1 ? null : (po - pe) / (1 - pe) };
}

/** Quantile by linear interpolation between order statistics (R type 7). Null for no data. */
export function quantile(xs: readonly number[], q: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const h = (s.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, s.length - 1);
  return s[lo]! + (h - lo) * (s[hi]! - s[lo]!);
}

export const median = (xs: readonly number[]) => quantile(xs, 0.5);

export interface Spread {
  mean: number | null;
  min: number | null;
  max: number | null;
}

export function spread(xs: readonly (number | null)[]): Spread {
  const v = xs.filter((x): x is number => x !== null);
  if (!v.length) return { mean: null, min: null, max: null };
  return { mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), max: Math.max(...v) };
}
