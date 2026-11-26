/* Ability gates: a door, wall or gap that opens only for a player who owns the right ability. One
   record per gate, checked against the abilities the player owns. A try that fails bumps a counter,
   and after a few bumps the gate tells the player what is missing. A try that works starts the
   opening, which then finishes by itself and stays done for good.

   A gate is only passable when it is fully open, never while it is opening. `findSoftlocks` looks at
   the whole world instead of one gate: it finds abilities that sit behind a gate that needs them. */

export interface Params {
  /** Seconds the gate takes to open after a successful try. Zero opens it at once. */
  openTime: number;
  /** Failed tries before the gate shows what is missing. */
  hintAfter: number;
}

export const DEFAULT_PARAMS: Params = { openTime: 0.6, hintAfter: 2 };

/** A timer counts as run out below this: summing dt leaves rounding error. */
const TIMER_EPSILON = 1e-9;

export interface Gate {
  id: string;
  /** Abilities the gate asks for. Empty means it asks for nothing. */
  needs: string[];
  /** "all": every ability is needed. "any": one of them is enough. */
  mode: "all" | "any";
}

export const EXAMPLE_GATE: Gate = { id: "cracked-wall", needs: ["smash"], mode: "all" };

export type Status = "closed" | "opening" | "open";
export type Outcome = "ok" | "ignored" | "refused";

export interface State {
  gate: Gate;
  /** The abilities the player owns, each once. */
  owned: string[];
  status: Status;
  /** Seconds until the opening is done; zero when it is not opening. */
  left: number;
  /** Failed tries since the gate last opened or was tried successfully. */
  bumps: number;
  /** What the gate tells the player is missing. Empty until enough tries have failed. */
  hint: string[];
  /** What the last action did. */
  outcome: Outcome;
}

export type Action =
  | { type: "gain"; ability: string }
  | { type: "lose"; ability: string }
  | { type: "try" }
  | { type: "tick"; dt: number };

export function initialState(_params: Params = DEFAULT_PARAMS, gate: Gate = EXAMPLE_GATE, owned: string[] = []): State {
  return { gate, owned: [...new Set(owned)], status: "closed", left: 0, bumps: 0, hint: [], outcome: "ok" };
}

/** Whether these abilities satisfy the gate. A gate that asks for nothing is satisfied by anyone. */
export function satisfied(gate: Gate, owned: readonly string[]): boolean {
  if (gate.needs.length === 0) return true;
  return gate.mode === "any" ? gate.needs.some((a) => owned.includes(a)) : gate.needs.every((a) => owned.includes(a));
}

/** What the player still lacks. For an "any" gate that is every way in, since one of them will do. */
export function missing(gate: Gate, owned: readonly string[]): string[] {
  if (satisfied(gate, owned)) return [];
  return gate.mode === "any" ? [...gate.needs] : gate.needs.filter((a) => !owned.includes(a));
}

/** The player may walk through only when the gate is fully open. */
export const passable = (state: Pick<State, "status">) => state.status === "open";

/** Which state of the diagram the gate is in. */
export function phase(state: State): "locked" | "ready" | "opening" | "open" {
  if (state.status !== "closed") return state.status;
  return satisfied(state.gate, state.owned) ? "ready" : "locked";
}

/** The hint for these abilities: empty until enough tries have failed, and never naming what the player has. */
function hintFor(gate: Gate, owned: readonly string[], bumps: number, params: Params): string[] {
  return bumps >= Math.max(1, Math.floor(params.hintAfter)) ? missing(gate, owned) : [];
}

export function reduce(state: State, action: Action, params: Params): State {
  const same = (outcome: Outcome): State => ({ ...state, outcome });
  // A shown hint follows what the player owns, so it never asks for something already found.
  const withOwned = (from: State, owned: string[], p: Params): State => ({ ...from, owned, hint: from.status === "closed" ? hintFor(from.gate, owned, from.bumps, p) : from.hint, outcome: "ok" });

  switch (action.type) {
    case "gain":
      if (state.owned.includes(action.ability)) return same("ignored");
      return withOwned(state, [...state.owned, action.ability], params);
    case "lose":
      if (!state.owned.includes(action.ability)) return same("ignored");
      return withOwned(state, state.owned.filter((a) => a !== action.ability), params);
    case "try": {
      if (state.status !== "closed") return same("ignored");
      if (!satisfied(state.gate, state.owned)) {
        const bumps = state.bumps + 1;
        return { ...state, bumps, hint: hintFor(state.gate, state.owned, bumps, params), outcome: "refused" };
      }
      const wait = Number.isFinite(params.openTime) ? Math.max(0, params.openTime) : 0;
      return { ...state, status: wait > TIMER_EPSILON ? "opening" : "open", left: wait > TIMER_EPSILON ? wait : 0, bumps: 0, hint: [], outcome: "ok" };
    }
    case "tick": {
      if (state.status !== "opening") return same("ignored");
      const dt = Number.isFinite(action.dt) ? Math.max(0, action.dt) : 0;
      const left = state.left - dt;
      return left <= TIMER_EPSILON ? { ...state, status: "open", left: 0, outcome: "ok" } : { ...state, left, outcome: "ok" };
    }
  }
}

/* The whole world instead of one gate. */

export interface World {
  gates: Record<string, Pick<Gate, "needs" | "mode">>;
  /** Where each ability can be picked up: behind a gate by its id, or null when it lies in the open. */
  abilities: Record<string, { behind: string | null }>;
  /** What the player owns when the game starts. */
  start: string[];
}

export interface Softlocks {
  /** Abilities the player can never get. */
  abilities: string[];
  /** Gates the player can never open. */
  gates: string[];
  /** Names a gate asks for that no ability in the world has: a typo, listed even when the gate
      can still open through another of its abilities. */
  unknown: string[];
}

/** Plays the world forward: open every gate that can be opened, pick up every ability that can be
    reached, and repeat until nothing changes. What is left over can never be reached. A gate that
    names an ability that does not exist in the world counts as unreachable too, unless it wants any
    one of its abilities and another will do; either way the name is listed in `unknown`. */
export function findSoftlocks(world: World): Softlocks {
  const owned = new Set(world.start);
  const opened = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, gate] of Object.entries(world.gates)) {
      if (!opened.has(id) && satisfied({ id, ...gate }, [...owned])) {
        opened.add(id);
        changed = true;
      }
    }
    for (const [name, where] of Object.entries(world.abilities)) {
      if (!owned.has(name) && (where.behind === null || opened.has(where.behind))) {
        owned.add(name);
        changed = true;
      }
    }
  }
  return {
    abilities: Object.keys(world.abilities).filter((a) => !owned.has(a)),
    gates: Object.keys(world.gates).filter((g) => !opened.has(g)),
    // Own names only: `a in world.abilities` took "constructor" and "toString" for abilities.
    unknown: [...new Set(Object.values(world.gates).flatMap((g) => g.needs))].filter((a) => !Object.hasOwn(world.abilities, a) && !world.start.includes(a)),
  };
}
