/* World state flags: the game's memory of what has happened. A flag is a named yes or no ("the bridge
   is down"), a counter is a named number that stays between zero and its own top ("keys found").
   Doors, talk and cutscenes ask this store and never keep their own private notes.

   There is no "model" in mechanic.json on purpose: a flag store has no steps over time. Every action
   is one lookup and at most one change, and the result depends only on what went in.

   Names come from a catalog the game lists up front. A name that is not in it is refused and reported,
   never created: a mistyped name would otherwise become a second flag that nothing reads. */

export interface Params {
  /** How many recent changes are remembered, so a designer can see why a door opened. */
  historyLimit: number;
}

export const DEFAULT_PARAMS: Params = { historyLimit: 20 };

export interface Catalog {
  /** Every flag name the game knows. */
  flags: readonly string[];
  /** Every counter name, with the highest value it can reach. The lowest is always 0. */
  counters: Readonly<Record<string, number>>;
}

export interface Change {
  name: string;
  /** The new value: on or off for a flag, the number for a counter. */
  value: boolean | number;
}

export type Result = "changed" | "unchanged" | "unknown-name" | "bad-amount";

export interface State {
  /** The flags that are on, in alphabetical order. A flag that is off is not listed. */
  flags: string[];
  /** Counters that are above zero. A counter that is not listed is 0. */
  counters: Record<string, number>;
  /** The latest changes, oldest first, at most historyLimit. */
  history: Change[];
  /** What the last action did. */
  result: Result;
}

export type Action = { kind: "set"; flag: string } | { kind: "clear"; flag: string } | { kind: "add"; counter: string; by: number };

/** What a door, a line of talk or a cutscene needs. Every part that is left out, or is an empty list,
    asks for nothing. */
export interface Condition {
  /** All of these flags are on. */
  all?: readonly string[];
  /** At least one of these flags is on. */
  any?: readonly string[];
  /** None of these flags is on. */
  none?: readonly string[];
  /** Each counter is at least this high. */
  atLeast?: Readonly<Record<string, number>>;
}

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { flags: [], counters: {}, history: [], result: "unchanged" };
}

export function isOn(state: State, flag: string): boolean {
  return state.flags.includes(flag);
}

export function count(state: State, counter: string): number {
  // Own entries only: every object answers to names like "toString", and those are no counters.
  return Object.hasOwn(state.counters, counter) ? state.counters[counter] : 0;
}

function remember(history: Change[], change: Change, params: Params): Change[] {
  const limit = Math.max(1, Math.floor(params.historyLimit));
  return [...history, change].slice(-limit);
}

export function reduce(state: State, action: Action, catalog: Catalog, params: Params = DEFAULT_PARAMS): State {
  const refused = (result: Result): State => ({ ...state, result });

  if (action.kind === "add") {
    if (!Object.hasOwn(catalog.counters, action.counter)) return refused("unknown-name");
    const top = catalog.counters[action.counter];
    if (!Number.isInteger(action.by)) return refused("bad-amount");
    const before = count(state, action.counter);
    const after = Math.min(top, Math.max(0, before + action.by));
    if (after === before) return refused("unchanged");
    const counters = { ...state.counters, [action.counter]: after };
    if (after === 0) delete counters[action.counter];
    return { ...state, counters, history: remember(state.history, { name: action.counter, value: after }, params), result: "changed" };
  }

  if (!catalog.flags.includes(action.flag)) return refused("unknown-name");
  const on = isOn(state, action.flag);
  const wanted = action.kind === "set";
  if (on === wanted) return refused("unchanged");
  const flags = wanted ? [...state.flags, action.flag].sort() : state.flags.filter((f) => f !== action.flag);
  return { ...state, flags, history: remember(state.history, { name: action.flag, value: wanted }, params), result: "changed" };
}

/** Does the world satisfy this condition? A name that is not on or above zero counts as off or zero,
    so a mistyped name makes a condition fail: use `unknownNames` when the game loads to catch it. */
export function holds(state: State, condition: Condition): boolean {
  const { all = [], any = [], none = [], atLeast = {} } = condition;
  if (!all.every((f) => isOn(state, f))) return false;
  if (any.length > 0 && !any.some((f) => isOn(state, f))) return false;
  if (none.some((f) => isOn(state, f))) return false;
  return Object.entries(atLeast).every(([name, need]) => count(state, name) >= need);
}

/** The names in a condition that the catalog does not know: the typos to fix before shipping. */
export function unknownNames(catalog: Catalog, condition: Condition): string[] {
  const flags = [...(condition.all ?? []), ...(condition.any ?? []), ...(condition.none ?? [])].filter((f) => !catalog.flags.includes(f));
  const counters = Object.keys(condition.atLeast ?? {}).filter((c) => !Object.hasOwn(catalog.counters, c));
  return [...flags, ...counters];
}

/** Brings a saved state into line with the catalog of the game as it is now: names the game no longer
    has are dropped and counters are cut to their current top. */
export function restore(saved: Pick<State, "flags" | "counters">, catalog: Catalog, params: Params = DEFAULT_PARAMS): State {
  const fresh = initialState(params);
  const flags = [...new Set(saved.flags)].filter((f) => catalog.flags.includes(f)).sort();
  const counters: Record<string, number> = {};
  for (const [name, value] of Object.entries(saved.counters)) {
    if (!Object.hasOwn(catalog.counters, name) || !Number.isFinite(value)) continue;
    const top = catalog.counters[name];
    const kept = Math.min(top, Math.max(0, Math.floor(value)));
    if (kept > 0) counters[name] = kept;
  }
  return { ...fresh, flags, counters };
}
