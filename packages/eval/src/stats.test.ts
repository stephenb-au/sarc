import { describe, expect, it } from "vitest";
import { cohenKappa, fleissKappa, proportion, quantile, wilson } from "./stats.ts";

describe("wilson", () => {
  // Newcombe RG. Two-sided confidence intervals for the single proportion. Stat Med 1998;17:857-72, Table I (method 3).
  it.each([
    [81, 263, 0.2553, 0.3662],
    [15, 148, 0.0624, 0.1605],
    [0, 20, 0.0, 0.1611],
    [1, 29, 0.0061, 0.1718],
    [29, 29, 0.883, 1.0],
  ])("%i/%i matches Newcombe 1998", (k, n, lo, hi) => {
    const [l, h] = wilson(k, n)!;
    expect(l).toBeCloseTo(lo, 4);
    expect(h).toBeCloseTo(hi, 4);
  });

  it("is undefined (null), not zero, when n is 0", () => {
    expect(wilson(0, 0)).toBeNull();
    expect(proportion(0, 0)).toEqual({ k: 0, n: 0, value: null, ci95: null });
  });
});

describe("kappa", () => {
  it("Cohen: 20 both yes, 5 + 10 disagreements, 15 both no -> po 0.7, pe 0.5, kappa 0.4", () => {
    const r = cohenKappa({ both: 20, onlyA: 5, onlyB: 10, neither: 15 });
    expect(r.po).toBeCloseTo(0.7, 10);
    expect(r.pe).toBeCloseTo(0.5, 10);
    expect(r.kappa).toBeCloseTo(0.4, 10);
  });

  it("Cohen is undefined when chance agreement is 1", () => {
    expect(cohenKappa({ both: 0, onlyA: 0, onlyB: 0, neither: 9 }).kappa).toBeNull();
  });

  it("Fleiss: the 10 items x 14 raters x 5 categories textbook table gives kappa 0.210", () => {
    // Fleiss JL. Measuring nominal scale agreement among many raters. Psychol Bull 1971 (worked example as reproduced widely).
    const r = fleissKappa([
      [0, 0, 0, 0, 14],
      [0, 2, 6, 4, 2],
      [0, 0, 3, 5, 6],
      [0, 3, 9, 2, 0],
      [2, 2, 8, 1, 1],
      [7, 7, 0, 0, 0],
      [3, 2, 6, 3, 0],
      [2, 5, 3, 2, 2],
      [6, 5, 2, 1, 0],
      [0, 2, 2, 3, 7],
    ]);
    expect(r.po).toBeCloseTo(0.378, 3);
    expect(r.pe).toBeCloseTo(0.213, 3);
    expect(r.kappa).toBeCloseTo(0.21, 3);
  });

  it("Fleiss refuses rows with different rater totals", () => {
    expect(() => fleissKappa([[2, 1], [1, 1]])).toThrow(/equal rater totals/);
  });
});

describe("quantile", () => {
  it("interpolates between order statistics (R type 7)", () => {
    expect(quantile([0, 20, 40], 0.5)).toBe(20);
    expect(quantile([40, 0, 20], 0.9)).toBeCloseTo(36, 10);
    expect(quantile([], 0.5)).toBeNull();
  });
});
