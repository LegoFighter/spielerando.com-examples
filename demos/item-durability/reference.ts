/* Item durability: an item wears down with use until it breaks, and a repair brings it back. Every
   repair also lowers the most the item can hold, down to a floor, so an item cannot be mended for
   ever and a repair always costs something.

   The last use still lands. An item with 5 left that takes a hit of 12 does its job and ends at
   exactly 0; it is not refused for being short, and it does not go below zero. A broken item does
   nothing until it is repaired.

   There is no time and no randomness: a use or a repair goes in, the new item comes out. */

export interface Params {
  /** The most a new item holds, units. */
  maxDurability: number;
  /** The item counts as worn below this, units. Held back to the item's own ceiling, so a new item is never worn. */
  wornBelow: number;
  /** How much the ceiling drops with each repair that does something, units. */
  repairLoss: number;
  /** The ceiling never drops below this, units. Held back to maxDurability, so the floor cannot sit above the start. */
  lowestMax: number;
}

export const DEFAULT_PARAMS: Params = { maxDurability: 100, wornBelow: 25, repairLoss: 8, lowestMax: 30 };

/** Summing small costs leaves dust like 1e-16. Below this an item counts as used up. */
const DUST = 1e-9;

export interface State {
  /** What is left, from 0 to the ceiling. */
  durability: number;
  /** The most the item can hold now. It shrinks with every repair and stops at the floor. */
  ceiling: number;
  /** Above zero and below the warning level. */
  worn: boolean;
  /** How the last action went: it did its job, a broken item refused it, or it changed nothing and was ignored. */
  outcome: "ok" | "refused" | "ignored";
  /** What the last action did to the durability, positive or negative. */
  change: number;
}

export type Action = { type: "use"; cost: number } | { type: "repair"; amount: number | "full" };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { durability: params.maxDurability, ceiling: params.maxDurability, worn: false, outcome: "ok", change: 0 };
}

export type Phase = "sound" | "worn" | "broken";

/** Which state of the diagram the item is in. */
export function phase(state: State): Phase {
  if (state.durability === 0) return "broken";
  return state.worn ? "worn" : "sound";
}

export function reduce(state: State, action: Action, params: Params): State {
  const make = (durability: number, ceiling: number, outcome: State["outcome"]): State => {
    const level = durability < DUST ? 0 : durability;
    return { durability: level, ceiling, worn: level > 0 && level < Math.min(params.wornBelow, ceiling), outcome, change: level - state.durability };
  };
  const same = (outcome: State["outcome"]): State => ({ ...state, outcome, change: 0 });

  if (action.type === "use") {
    if (!Number.isFinite(action.cost) || action.cost <= 0) return same("ignored");
    if (state.durability === 0) return same("refused");
    return make(Math.max(0, state.durability - action.cost), state.ceiling, "ok");
  }

  const wanted = action.amount === "full" ? Number.POSITIVE_INFINITY : action.amount;
  if (!(wanted > 0) || (action.amount !== "full" && !Number.isFinite(wanted))) return same("ignored");
  const floor = Math.min(params.lowestMax, params.maxDurability);
  const ceiling = Math.min(state.ceiling, Math.max(floor, state.ceiling - params.repairLoss));
  // Nothing to mend, so nothing is charged. That includes an item above the lowered ceiling: a repair
  // there would cut its durability down to the new ceiling and leave it worse than before.
  if (state.durability >= ceiling) return same("ignored");
  return make(Math.min(ceiling, state.durability + wanted), ceiling, "ok");
}
