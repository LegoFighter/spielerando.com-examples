/* Daily rewards: one payment per calendar day, a streak that grows with each day in a row, and a
   cycle (a week by default) whose last day pays a big prize. A few missed days in a row can be
   forgiven. The cycle only decides how much a claim pays: the streak itself keeps counting.

   The day arrives as a number from one trusted clock, never read here. The game keeps the newest
   day it has seen and never goes below it, so turning a device clock back changes nothing.

   `phase` names where the player is, for the model in mechanic.json. Nothing here needs more than
   the saved state to answer it, which is why `aliveUntil` is saved and not worked out later. */

export interface Params {
  /** What the first day of a cycle pays, coins. */
  baseReward: number;
  /** How much more each further day of the cycle pays, coins. */
  rewardStep: number;
  /** Days in one cycle. At least 2: a cycle of one day would be all prize and no climb. */
  cycleLength: number;
  /** Missed days in a row that the streak survives. */
  graceDays: number;
  /** The last day of the cycle pays this many times its normal amount. */
  finaleMultiplier: number;
}

export const DEFAULT_PARAMS: Params = { baseReward: 20, rewardStep: 10, cycleLength: 7, graceDays: 1, finaleMultiplier: 3 };

export interface State {
  /** The newest whole day number seen. Never goes down. */
  today: number;
  /** The day of the last claim, or null if there never was one. */
  lastClaimDay: number | null;
  /** The last day on which a claim still continues the streak. */
  aliveUntil: number;
  /** Claims in a row, counted across cycles. */
  streak: number;
  /** The last claim was the final day of a cycle. */
  finale: boolean;
  /** What the last call paid. Zero means nothing was given. */
  paid: number;
}

export interface Input {
  /** The day number from one trusted clock. */
  day: number;
  /** The player pressed claim. */
  claim: boolean;
}

export function initialState(): State {
  return { today: 0, lastClaimDay: null, aliveUntil: 0, streak: 0, finale: false, paid: 0 };
}

/** Where a streak stands in the cycle, from 1 to cycleLength. */
export function placeInCycle(streak: number, params: Params): number {
  return ((streak - 1) % params.cycleLength) + 1;
}

/** What a claim pays for a streak of this length. */
export function rewardFor(streak: number, params: Params): number {
  const place = placeInCycle(streak, params);
  const normal = params.baseReward + params.rewardStep * (place - 1);
  return place === params.cycleLength ? normal * params.finaleMultiplier : normal;
}

export function phase(state: State): "ready" | "claimed" | "finale" | "lapsed" {
  if (state.lastClaimDay === null) return "ready";
  if (state.lastClaimDay === state.today) return state.finale ? "finale" : "claimed";
  return state.today <= state.aliveUntil ? "ready" : "lapsed";
}

export function step(state: State, input: Input, params: Params): State {
  // A day that is not a number changes nothing; a day in the past is read as today.
  const today = Number.isFinite(input.day) ? Math.max(state.today, Math.floor(input.day)) : state.today;
  if (!input.claim || state.lastClaimDay === today) return { ...state, today, paid: 0 };

  const alive = state.lastClaimDay !== null && today <= state.aliveUntil;
  const streak = alive ? state.streak + 1 : 1;
  return {
    today,
    lastClaimDay: today,
    aliveUntil: today + 1 + params.graceDays,
    streak,
    finale: placeInCycle(streak, params) === params.cycleLength,
    paid: rewardFor(streak, params),
  };
}
