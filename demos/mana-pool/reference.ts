/* Mana pool: a store of magic that spells spend and time refills slowly. A spell costs its full
   price or does not happen at all. The pool refills at a steady rate, faster when the caster stands
   still, and it never refills in the same tick a spell went through.

   Time and the spells come in as values. */

export interface Params {
  /** The full pool, units. */
  maxMana: number;
  /** Refill per second while moving about, units/s. Above zero: a pool that never refills would lock the caster out for good. */
  regenRate: number;
  /** How many times faster the refill is while standing still. 1 means no bonus. */
  restBonus: number;
  /** The least any spell can cost, units. Above zero: discounts cannot make spells free. */
  minCost: number;
}

export const DEFAULT_PARAMS: Params = { maxMana: 100, regenRate: 4, restBonus: 2.5, minCost: 1 };

/** Summing dt leaves rounding error: a pool counts as full above this share of maxMana. */
const FULL_EPSILON = 1e-9;

export interface State {
  mana: number;
  /** What the last tick spent. Above zero means a spell went through. */
  spent: number;
}

export interface Input {
  /** The price of the spell the player tries this tick. Zero, below zero or not-a-number means none.
      A real price below `minCost` is raised to it. */
  cost: number;
  /** Standing still: the refill gets the rest bonus. */
  resting: boolean;
}

export const IDLE: Input = { cost: 0, resting: false };

export type Phase = "full" | "refill" | "cast" | "empty";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { mana: params.maxMana, spent: 0 };
}

/** A price after a discount between 0 (none) and 1 (all of it). It never drops below `minCost`, so a
    stack of discounts cannot make spells free. */
export function effectiveCost(base: number, discount: number, params: Params): number {
  const share = Number.isFinite(discount) ? Math.min(1, Math.max(0, discount)) : 0;
  return Math.max(params.minCost, base * (1 - share));
}

/** Changes the size of the pool. What is in it is cut down if the pool shrinks, and stays as it is
    if the pool grows, because new room is not new mana. */
export function withMaxMana(state: State, newMax: number): State {
  return { ...state, mana: Math.min(state.mana, newMax) };
}

export function phase(state: State, params: Params): Phase {
  if (state.mana <= 0) return "empty";
  if (state.spent > 0) return "cast";
  return state.mana >= params.maxMana * (1 - FULL_EPSILON) ? "full" : "refill";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const wanted = Number.isFinite(input.cost) && input.cost > 0 ? Math.max(params.minCost, input.cost) : 0;
  const spent = wanted > 0 && wanted <= state.mana ? wanted : 0;
  if (spent > 0) return { mana: state.mana - spent, spent };
  const rate = params.regenRate * (input.resting ? params.restBonus : 1);
  const mana = Math.min(params.maxMana, state.mana + rate * dt);
  return { mana, spent: 0 };
}
