// Reproducible random samples (mulberry32 PRNG + Fisher-Yates over the numerically sorted input).

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` PMIDs chosen at random with `seed`; the same inputs always give the same sample (sorted). */
export function samplePmids(pmids: readonly string[], n: number, seed: number): string[] {
  const pool = [...new Set(pmids)].sort((a, b) => Number(a) - Number(b));
  if (n >= pool.length) return pool;
  const rand = mulberry32(seed);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, n).sort((a, b) => Number(a) - Number(b));
}
