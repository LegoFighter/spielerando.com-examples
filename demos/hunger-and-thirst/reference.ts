/* Hunger and thirst: two needs that drain with time and are refilled by eating and drinking. When a
   need is empty the character suffers damage for every second it stays empty. This mechanic only
   reports that damage and never owns a health bar, so the game can pass it through its own health
   rules.

   Order inside one tick: eating and drinking first, then the drain. Damage is counted for the exact
   time a need spent at zero, not per tick, so a long tick and many short ones come out the same.
   Time and the player's choices come in as values. */

export interface Params {
  /** The full level of each need, units. */
  maxNeed: number;
  /** Food lost per second at normal effort, units/s. */
  foodDrain: number;
  /** Water lost per second at normal effort, units/s. Faster than food: thirst comes first. */
  waterDrain: number;
  /** A need at or below this share of maxNeed counts as low, for a warning. */
  lowFraction: number;
  /** Damage per second for each need that is empty, health/s. Zero turns the harm off. */
  starveDamage: number;
}

export const DEFAULT_PARAMS: Params = { maxNeed: 100, foodDrain: 0.08, waterDrain: 0.15, lowFraction: 0.2, starveDamage: 1 };

/** Summing dt leaves rounding error: a need counts as empty at or below this. */
const EMPTY_EPSILON = 1e-9;

export interface State {
  food: number;
  water: number;
  /** Damage the last tick caused by empty needs, to hand to the health rules. */
  damage: number;
}

export interface Input {
  /** Food eaten this tick. Zero, below zero and not-a-number mean nothing. */
  eat: number;
  /** Water drunk this tick, same rule. */
  drink: number;
  /** How hard the character works: 1 is normal, 2 drains twice as fast, 0 stops the drain. Below zero counts as 0, and a value that is not a finite number counts as 1. */
  effort: number;
}

export const NOTHING: Input = { eat: 0, drink: 0, effort: 1 };

export type Phase = "fine" | "low" | "empty";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { food: params.maxNeed, water: params.maxNeed, damage: 0 };
}

export function lowLevel(params: Params): number {
  return params.maxNeed * params.lowFraction;
}

export function phase(state: State, params: Params): Phase {
  if (state.food <= EMPTY_EPSILON || state.water <= EMPTY_EPSILON) return "empty";
  return Math.min(state.food, state.water) <= lowLevel(params) ? "low" : "fine";
}

function counted(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** Seconds, out of the next `dt`, that a need spends at zero when it drains at `rate`. */
function secondsEmpty(level: number, rate: number, dt: number): number {
  if (level <= 0) return dt;
  return rate > 0 ? Math.max(0, dt - level / rate) : 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const effort = Number.isFinite(input.effort) ? Math.max(0, input.effort) : 1;
  const food = Math.min(params.maxNeed, state.food + counted(input.eat));
  const water = Math.min(params.maxNeed, state.water + counted(input.drink));
  const foodRate = params.foodDrain * effort;
  const waterRate = params.waterDrain * effort;
  const damage = params.starveDamage * (secondsEmpty(food, foodRate, dt) + secondsEmpty(water, waterRate, dt));
  return {
    food: Math.max(0, food - foodRate * dt),
    water: Math.max(0, water - waterRate * dt),
    damage,
  };
}
