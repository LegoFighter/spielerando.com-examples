/* Item upgrades: an item climbs from level to level by paying materials. Each level costs more than
   the one before, an attempt can fail and still costs its price, and every failure in a row raises
   the chance of the next try until it cannot miss. A failed try never lowers the level.

   The cost and the chance both come from one function each (`costFor`, `chanceAt`), and the game uses
   those same functions to show the price and the odds, so the screen cannot say one thing while the
   code does another.

   Randomness comes in as a value: each attempt carries a roll from 0 up to, not including, 1, and it
   succeeds when the roll is below the chance. There is no time.

   A level never goes down, and the top level is a dead end on purpose. */

export interface Params {
  /** The highest level. */
  maxLevel: number;
  /** What the first upgrade costs, in materials. */
  baseCost: number;
  /** How much each level costs compared with the one before. 1 keeps the price flat, and never below 1: a falling price would reward waiting. */
  costGrowth: number;
  /** The chance of success on a first try, from 0 to 1. Never 0: with no pity, an upgrade that can never succeed is a trap. */
  successChance: number;
  /** What each failure in a row adds to the chance of the next try. */
  pityBonus: number;
  /** How much power each level adds. */
  powerPerLevel: number;
}

export const DEFAULT_PARAMS: Params = { maxLevel: 5, baseCost: 40, costGrowth: 1.6, successChance: 0.75, pityBonus: 0.1, powerPerLevel: 4 };

export interface State {
  level: number;
  /** What the player can spend. */
  materials: number;
  /** Failures in a row since the last success. */
  streak: number;
  /** The item's power at this level. */
  power: number;
  /** The item is at its highest level. */
  maxed: boolean;
  outcome: "ok" | "upgraded" | "failed" | "refused" | "ignored";
  /** What the last action took from the materials. */
  spent: number;
}

export type Action = { type: "upgrade"; roll: number } | { type: "earn"; amount: number };

/** The price of going from this level to the next, in whole materials. */
export function costFor(level: number, params: Params): number {
  return Math.round(params.baseCost * params.costGrowth ** level);
}

/** Summing shares leaves rounding error: a chance this close to 1 counts as 1, so the try the help
    promises cannot miss (0.1 + 0.3 * 3 sums to 0.9999999999999999, not 1). */
const CHANCE_EPSILON = 1e-9;

/** The chance of success with this many failures in a row, never above 1. */
export function chanceAt(streak: number, params: Params): number {
  const chance = params.successChance + params.pityBonus * streak;
  return chance >= 1 - CHANCE_EPSILON ? 1 : chance;
}

export function powerAt(level: number, params: Params): number {
  return level * params.powerPerLevel;
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { level: 0, materials: 0, streak: 0, power: powerAt(0, params), maxed: params.maxLevel <= 0, outcome: "ok", spent: 0 };
}

export type Phase = "base" | "upgraded" | "maxed";

/** Which state of the diagram the item is in. */
export function phase(state: State): Phase {
  if (state.maxed) return "maxed";
  return state.level === 0 ? "base" : "upgraded";
}

export function reduce(state: State, action: Action, params: Params): State {
  const same = (outcome: State["outcome"]): State => ({ ...state, outcome, spent: 0 });

  if (action.type === "earn") {
    if (!Number.isInteger(action.amount) || action.amount <= 0) return same("ignored");
    return { ...state, materials: state.materials + action.amount, outcome: "ok", spent: 0 };
  }

  // The roll is a value from 0 up to, not including, 1. Anything else is a mistake, not a failed try.
  if (!(action.roll >= 0 && action.roll < 1)) return same("ignored");
  // The top level is checked before any price is worked out, so a maxed item charges nothing.
  if (state.maxed) return same("refused");
  const cost = costFor(state.level, params);
  if (state.materials < cost) return same("refused");

  const success = action.roll < chanceAt(state.streak, params);
  const level = success ? state.level + 1 : state.level;
  return {
    level,
    materials: state.materials - cost,
    streak: success ? 0 : state.streak + 1,
    power: powerAt(level, params),
    maxed: level >= params.maxLevel,
    outcome: success ? "upgraded" : "failed",
    spent: cost,
  };
}
