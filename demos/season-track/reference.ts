/* Season track: a ladder of reward tiers filled by experience during a season. A free lane pays
   everyone, a paid lane pays more to whoever owns it. Tiers are claimed one by one, in any order.
   When the season ends experience stops, and for a few more days rewards can still be claimed.

   Only the experience is stored, never the tier: the tier is worked out from it, so one big award
   can cross many tiers and nothing can get out of step. Time comes in as a day number with every
   call; the newest day seen is kept and never goes down. `phase` names where the season stands,
   for the model in mechanic.json. */

export interface Params {
  /** Rungs on the ladder. */
  tiers: number;
  /** Experience one tier costs. */
  xpPerTier: number;
  /** Days of the season. Earning is possible on days 0 up to seasonLength - 1. */
  seasonLength: number;
  /** Days after the season ends in which rewards can still be claimed. */
  claimGraceDays: number;
  /** What a free reward pays, coins. */
  rewardPerTier: number;
  /** A paid reward pays this many times a free one. */
  premiumMultiplier: number;
}

export const DEFAULT_PARAMS: Params = { tiers: 30, xpPerTier: 1000, seasonLength: 56, claimGraceDays: 7, rewardPerTier: 50, premiumMultiplier: 2 };

export interface State {
  xp: number;
  /** The experience at the top of the ladder. */
  topXp: number;
  premium: boolean;
  /** Index 0 is tier 1. */
  claimedFree: boolean[];
  claimedPremium: boolean[];
  /** The newest whole day number seen. Never goes down. */
  day: number;
  /** From this day on, experience stops. */
  endDay: number;
  /** From this day on, nothing can be claimed. */
  closeDay: number;
  /** Total of all rewards taken. */
  coins: number;
  /** What the last call paid. Zero means nothing was given. */
  paid: number;
}

export type Action =
  | { type: "look"; day: number }
  | { type: "earn"; day: number; xp: number }
  | { type: "buy"; day: number }
  | { type: "claim"; day: number; tier: number; lane: "free" | "paid" };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return {
    xp: 0,
    topXp: params.tiers * params.xpPerTier,
    premium: false,
    claimedFree: Array.from({ length: params.tiers }, () => false),
    claimedPremium: Array.from({ length: params.tiers }, () => false),
    day: 0,
    endDay: params.seasonLength,
    closeDay: params.seasonLength + params.claimGraceDays,
    coins: 0,
    paid: 0,
  };
}

/** Adding fractions leaves rounding error (0.1 + 64.1 + 35.8 is 99.99999999999999): experience this
    close to a tier counts as having reached it. */
const XP_DUST = 1e-9;

/** The tier reached, from 0 (none yet) to the top. Always worked out, never stored. */
export function tierReached(state: State, params: Params): number {
  return Math.min(params.tiers, Math.floor(state.xp / params.xpPerTier + XP_DUST));
}

export function phase(state: State): "running" | "top" | "claiming" | "closed" {
  if (state.day >= state.closeDay) return "closed";
  if (state.day >= state.endDay) return "claiming";
  return state.xp / state.topXp + XP_DUST >= 1 ? "top" : "running";
}

export function reduce(state: State, action: Action, params: Params): State {
  // A day that is not a number changes nothing; a day in the past is read as the newest day.
  const day = Number.isFinite(action.day) ? Math.max(state.day, Math.floor(action.day)) : state.day;
  const now: State = { ...state, day, paid: 0 };
  const earning = phase(now) === "running" || phase(now) === "top";

  if (action.type === "look") return now;

  if (action.type === "earn") {
    if (!earning || !Number.isFinite(action.xp) || action.xp <= 0) return now;
    return { ...now, xp: Math.min(now.xp + action.xp, now.topXp) };
  }

  if (action.type === "buy") {
    if (!earning || now.premium) return now;
    // Every tier already reached is claimable on the paid lane, because only the experience is kept.
    return { ...now, premium: true };
  }

  const open = phase(now) !== "closed";
  const { tier, lane } = action;
  if (!open || !Number.isInteger(tier) || tier < 1 || tier > params.tiers || tier > tierReached(now, params)) return now;
  if (lane === "paid" && !now.premium) return now;
  const taken = lane === "paid" ? now.claimedPremium : now.claimedFree;
  if (taken[tier - 1]) return now;

  const paid = lane === "paid" ? params.rewardPerTier * params.premiumMultiplier : params.rewardPerTier;
  const marked = taken.map((value, i) => (i === tier - 1 ? true : value));
  return {
    ...now,
    claimedFree: lane === "free" ? marked : now.claimedFree,
    claimedPremium: lane === "paid" ? marked : now.claimedPremium,
    coins: now.coins + paid,
    paid,
  };
}
