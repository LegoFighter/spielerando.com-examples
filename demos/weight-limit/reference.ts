/* Weight limit: what the player carries has a weight, and the total sets how fast they move. Up to
   a comfortable load there is no cost. Past it, speed falls in a straight line down to a floor at the
   hard limit, and nothing more can be picked up. A pickup that only partly fits takes what fits.

   Weights are whole numbers, never fractions: adding tenths in floating point drifts, and a load
   that is 0.0000001 over the limit would flip the state. There is no time and no randomness. */

export interface Params {
  /** The comfortable load, in weight units. Moving is at full speed up to here. */
  capacity: number;
  /** The hard limit as a percentage of capacity. 100 means there is no slow band. */
  hardLimitPercent: number;
  /** Speed at the hard limit, as a percentage of full speed. Above zero: a player who cannot move cannot walk to a chest to drop things. */
  minSpeedPercent: number;
}

export const DEFAULT_PARAMS: Params = { capacity: 100, hardLimitPercent: 150, minSpeedPercent: 30 };

export type Tier = "light" | "burdened" | "full";
export type Outcome = "ok" | "partial" | "refused" | "ignored";

export interface Carried {
  count: number;
  /** Weight of one, whole number, zero allowed. */
  unit: number;
}

export interface State {
  /** The total weight carried. Always the sum of count times unit over everything carried. */
  load: number;
  items: Record<string, Carried>;
  /** Which band the load was in after the last action: light, burdened or full. */
  tier: Tier;
  /** What the last action did. */
  outcome: Outcome;
  /** How many the last pickup took, or the last drop dropped. */
  moved: number;
  /** How many of the last pickup did not fit. */
  rejected: number;
}

export type Action = { type: "pickup"; item: string; count: number; unit: number } | { type: "drop"; item: string; count: number };

/** The hard limit in weight units, rounded down to a whole number. */
export function hardLimit(params: Params): number {
  return Math.floor((params.capacity * params.hardLimitPercent) / 100);
}

/** The band a load is in. At the limit counts as full, even when the limit equals the capacity. */
export function tierOf(load: number, params: Params): Tier {
  if (load >= hardLimit(params)) return "full";
  return load > params.capacity ? "burdened" : "light";
}

/** Speed as a percentage of full speed: 100 up to the capacity, then a straight line down to the floor. */
export function speedPercent(load: number, params: Params): number {
  const limit = hardLimit(params);
  if (load <= params.capacity) return 100;
  if (load >= limit) return params.minSpeedPercent;
  return 100 - ((100 - params.minSpeedPercent) * (load - params.capacity)) / (limit - params.capacity);
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { load: 0, items: {}, tier: tierOf(0, params), outcome: "ok", moved: 0, rejected: 0 };
}

/** The diagram state the carrier is in. */
export function phase(state: State): Tier {
  return state.tier;
}

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const has = (items: Record<string, Carried>, item: string) => Object.hasOwn(items, item);

function ignored(state: State): State {
  return { ...state, outcome: "ignored", moved: 0, rejected: 0 };
}

function pickup(state: State, item: string, count: number, unit: number, params: Params): State {
  if (item === "" || !whole(count) || count <= 0 || !whole(unit) || unit < 0) return ignored(state);
  if (has(state.items, item) && state.items[item].unit !== unit) return ignored(state);
  const room = Math.max(0, hardLimit(params) - state.load);
  const fits = unit === 0 ? count : Math.min(count, Math.floor(room / unit));
  const load = state.load + fits * unit;
  const items = fits > 0 ? { ...state.items, [item]: { count: (has(state.items, item) ? state.items[item].count : 0) + fits, unit } } : state.items;
  return { load, items, tier: tierOf(load, params), outcome: fits === count ? "ok" : fits > 0 ? "partial" : "refused", moved: fits, rejected: count - fits };
}

function drop(state: State, item: string, count: number, params: Params): State {
  if (item === "" || !whole(count) || count <= 0) return ignored(state);
  // Dropping is all or nothing: you cannot put down more than you hold.
  if (!has(state.items, item) || state.items[item].count < count) return { ...state, outcome: "refused", moved: 0, rejected: 0 };
  const held = state.items[item];
  const items = { ...state.items };
  if (held.count === count) delete items[item];
  else items[item] = { ...held, count: held.count - count };
  const load = state.load - count * held.unit;
  return { load, items, tier: tierOf(load, params), outcome: "ok", moved: count, rejected: 0 };
}

export function reduce(state: State, action: Action, params: Params): State {
  if (action.type === "pickup") return pickup(state, action.item, action.count, action.unit, params);
  return drop(state, action.item, action.count, params);
}
