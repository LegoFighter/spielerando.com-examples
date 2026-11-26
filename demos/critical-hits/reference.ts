/* Critical hits: now and then a hit does extra damage. Each hit gets one roll, a number from 0 up to
   but not including 1, that comes in as a value, so the same roll always gives the same result. The
   hit is a crit when the roll is below the crit chance. Gear and effects add to the chance and to the
   multiplier; both are added up first and capped after, never multiplied together.

   There is no model in mechanic.json: this is a one-step action. Each hit is judged on its own, the
   only memory is a pair of counters, and nothing changes over time, so there are no states for a
   diagram to show. */

export interface Params {
  /** The base chance that a hit crits, 0 to 1. */
  critChance: number;
  /** The base damage multiplier of a crit. */
  critMultiplier: number;
  /** The highest the chance can get after bonuses, 0 to 1. */
  chanceCap: number;
  /** The highest the multiplier can get after bonuses. */
  maxMultiplier: number;
}

export const DEFAULT_PARAMS: Params = { critChance: 0.1, critMultiplier: 2, chanceCap: 0.75, maxMultiplier: 4 };

export interface State {
  /** Hits that counted. */
  hits: number;
  /** Of those, the crits. */
  crits: number;
  /** What the last hit did. Zero when the last input was no hit. */
  lastDamage: number;
  lastWasCrit: boolean;
}

export interface Input {
  /** The damage the hit would do without a crit. Zero, below zero and not-a-number mean no hit. */
  damage: number;
  /** The roll for this hit: 0 up to but not including 1. */
  roll: number;
  /** Chance from gear and effects, added to the base chance. May be negative. */
  bonusChance: number;
  /** Multiplier from gear and effects, added to the base multiplier. May be negative. */
  bonusMultiplier: number;
  /** A hit that always crits, such as one from behind. It ignores the roll and the cap. */
  guaranteed: boolean;
}

export function initialState(): State {
  return { hits: 0, crits: 0, lastDamage: 0, lastWasCrit: false };
}

/** A number that may be missing or broken counts as zero. */
function orZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** The chance after bonuses: never below nothing, never above the cap. */
export function chanceOf(params: Params, bonusChance: number): number {
  return Math.min(Math.max(params.critChance + orZero(bonusChance), 0), params.chanceCap);
}

/** The multiplier after bonuses: never below 1 (a crit is never worse than a normal hit), never above the cap. */
export function multiplierOf(params: Params, bonusMultiplier: number): number {
  return Math.max(1, Math.min(params.maxMultiplier, params.critMultiplier + orZero(bonusMultiplier)));
}

/** The whole damage of a normal hit: rounded, and at least 1 for any hit that counts. */
export function normalDamage(damage: number): number {
  return Math.max(1, Math.round(damage));
}

/** A crit multiplies the damage the hit would have done, and always does at least one more. */
export function critDamage(damage: number, multiplier: number): number {
  const normal = normalDamage(damage);
  return Math.max(normal + 1, Math.round(normal * multiplier));
}

export function reduce(state: State, input: Input, params: Params): State {
  if (!Number.isFinite(input.damage) || input.damage <= 0) return { ...state, lastDamage: 0, lastWasCrit: false };
  // "Below", not "at or below": at a chance of zero even a roll of exactly zero is no crit.
  const crit = input.guaranteed || input.roll < chanceOf(params, input.bonusChance);
  const lastDamage = crit ? critDamage(input.damage, multiplierOf(params, input.bonusMultiplier)) : normalDamage(input.damage);
  return { hits: state.hits + 1, crits: state.crits + (crit ? 1 : 0), lastDamage, lastWasCrit: crit };
}
