/* Item rarity: five tiers from common to legendary, each one rarer than the one below, and each one
   stronger. A roll (a number from 0 up to, not including, 1) picks the tier, a luck value tilts the
   odds toward the higher tiers, and the tier then sets the item's power.

   There is no model here: a drop is a one-step action. The roll comes in, the tier and power come
   out, and nothing is left over that changes over time. The tally of past drops only counts.

   Randomness comes in as a value. Each tier's weight is ((1 + luck) / rarityStep) ^ tier, so luck 0
   makes every tier rarityStep times rarer than the one below, and luck only ever helps the higher
   tiers. Luck is capped: the common tier keeps a real chance, so the top tiers stay special. */

export const TIERS = ["common", "uncommon", "rare", "epic", "legendary"] as const;
export type Tier = (typeof TIERS)[number];

export interface Params {
  /** How many times rarer each tier is than the one below it, at luck 0. Above 1, or tiers would not rise in rarity. */
  rarityStep: number;
  /** The most luck that counts. Anything above is treated as this. */
  luckCap: number;
  /** How many times stronger each tier is than the one below it. */
  powerStep: number;
}

export const DEFAULT_PARAMS: Params = { rarityStep: 3, luckCap: 1, powerStep: 1.4 };

export interface State {
  /** Drops so far, per tier, in the order of TIERS. */
  counts: number[];
  rolls: number;
  /** Index into TIERS of the last drop, or null before any. */
  tier: number | null;
  /** Power of the last drop. */
  power: number;
}

export type Action = { type: "roll"; roll: number; luck?: number; basePower?: number };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { counts: TIERS.map(() => 0), rolls: 0, tier: null, power: 0 };
}

/** The luck that counts: never below 0 (a curse does not push drops below the normal table), never above the cap, and 0 for a value that is not a number. */
export function effectiveLuck(luck: number | undefined, params: Params): number {
  if (luck === undefined || Number.isNaN(luck)) return 0;
  return Math.min(Math.max(luck, 0), params.luckCap);
}

/** Each tier's chance at this luck, in the order of TIERS. They add up to 1. */
export function chances(luck: number | undefined, params: Params): number[] {
  const ratio = (1 + effectiveLuck(luck, params)) / params.rarityStep;
  const weights = TIERS.map((_, i) => ratio ** i);
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}

/** The tier a roll lands on. A roll that is not a number counts as 0, and a roll of 1 or more as just below 1. */
export function tierFor(roll: number, luck: number | undefined, params: Params): number {
  const r = Number.isNaN(roll) ? 0 : Math.min(Math.max(roll, 0), 1);
  let acc = 0;
  const odds = chances(luck, params);
  for (let i = 0; i < odds.length; i++) {
    acc += odds[i];
    if (r < acc) return i;
  }
  return odds.length - 1;
}

/** A tier's power: the base power times powerStep for every tier above common, rounded to a whole number. A base that is not a usable number counts as 0. */
export function powerOf(tier: number, basePower: number | undefined, params: Params): number {
  const base = basePower !== undefined && Number.isFinite(basePower) && basePower > 0 ? basePower : 0;
  return Math.round(base * params.powerStep ** tier);
}

export function reduce(state: State, action: Action, params: Params): State {
  const tier = tierFor(action.roll, action.luck, params);
  const counts = state.counts.map((n, i) => (i === tier ? n + 1 : n));
  return { counts, rolls: state.rolls + 1, tier, power: powerOf(tier, action.basePower, params) };
}
