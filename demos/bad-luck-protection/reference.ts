/* Bad luck protection: the chance of a rare prize starts low, stays flat for a while, then rises with
   every miss, and on the last allowed try it is certain. A hit, and only a hit, sets the count of
   misses back to zero.

   The chance is worked out from the count of misses each time, never built up by adding to the last
   chance, so it cannot drift. The roll comes in as a value from 0 up to, not including, 1.

   Exports phase(state, params), the model state of the counter, for the model test. */

export interface Params {
  /** The chance of a hit on a fresh counter, from 0 to 1. Above zero, or a long dry spell would not rise out of it. */
  baseChance: number;
  /** Misses in a row that still leave the chance at its base. */
  softStart: number;
  /** What every further miss adds to the chance, from 0 to 1. */
  softStep: number;
  /** The try that is certain: after hardCap - 1 misses in a row, the next try always hits. At least 2. */
  hardCap: number;
}

export const DEFAULT_PARAMS: Params = { baseChance: 0.02, softStart: 40, softStep: 0.02, hardCap: 60 };

export interface State {
  /** Misses in a row since the last hit. */
  misses: number;
  tries: number;
  hits: number;
  /** The last try was a hit. */
  hit: boolean;
  /** The chance the last try was made at. */
  lastChance: number;
}

export type Action = { type: "try"; roll: number };

export type Phase = "normal" | "rising" | "guaranteed";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { misses: 0, tries: 0, hits: 0, hit: false, lastChance: chanceAt(0, params) };
}

/** The chance of the next try after this many misses in a row. */
export function chanceAt(misses: number, params: Params): number {
  if (misses + 1 >= params.hardCap) return 1;
  return Math.min(1, params.baseChance + params.softStep * Math.max(0, misses - params.softStart));
}

/** A try hits when the roll is under the chance. A try at chance 1 hits whatever the roll is, even a roll that is not a number. */
export function reduce(state: State, action: Action, params: Params): State {
  const chance = chanceAt(state.misses, params);
  const hit = chance >= 1 || action.roll < chance;
  return { misses: hit ? 0 : state.misses + 1, tries: state.tries + 1, hits: state.hits + (hit ? 1 : 0), hit, lastChance: chance };
}

export function phase(state: State, params: Params): Phase {
  if (state.misses + 1 >= params.hardCap) return "guaranteed";
  return state.misses > params.softStart ? "rising" : "normal";
}

/** The average number of tries until a hit, and the share of runs that need the certain last try, worked out exactly. */
export function expectedTries(params: Params): { average: number; reachGuarantee: number } {
  let alive = 1;
  let average = 0;
  let reachGuarantee = 0;
  for (let misses = 0; misses < params.hardCap; misses++) {
    const chance = chanceAt(misses, params);
    if (chance >= 1) reachGuarantee = alive;
    average += alive * (misses + 1) * chance;
    alive *= 1 - chance;
  }
  return { average, reachGuarantee };
}
