/* What the property tests share: a seeded generator, so a failure can be replayed, and `forAll`,
   which runs a property many times and says which case broke. No test library. */

import type { TestContext } from "node:test";

export type Rng = () => number;

/** A small seeded generator (mulberry32): the same seed gives the same numbers on every machine. */
export function seeded(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole number from lo to hi, both included. */
export function int(r: Rng, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}

/** A number from lo up to, not including, hi. */
export function real(r: Rng, lo: number, hi: number): number {
  return lo + r() * (hi - lo);
}

export function chance(r: Rng, p = 0.5): boolean {
  return r() < p;
}

export function pick<T>(r: Rng, list: readonly T[]): T {
  return list[int(r, 0, list.length - 1)];
}

/** Runs `body` once per case, each from its own seed. Reports the count as a diagnostic, which
    scripts/verify.mjs adds up, and names the failing case so it can be replayed alone. */
export function forAll(t: TestContext, seed: number, runs: number, body: (r: Rng, run: number) => void): void {
  for (let run = 0; run < runs; run++) {
    const caseSeed = (seed * 31 + run) >>> 0;
    try {
      body(seeded(caseSeed), run);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`case ${run} of ${runs} (seed ${caseSeed}): ${message}`, { cause: error });
    }
  }
  t.diagnostic(`cases=${runs}`);
}
