/* Multiple endings: the story keeps two tallies and a few marks, and at the end it picks one ending
   from a list that is checked in a fixed order. The list always ends in a fallback, so something
   always matches. An ending can be locked in earlier, at a point of no return, and dying overrides
   everything. Once decided, an ending is never recalculated.

   There is no clock and no randomness: every change is one value in and the new state out. */

export interface Params {
  /** The most a tally can hold. */
  tallyCap: number;
  /** A tally this high counts as "high". Above the cap it counts as the cap. */
  highAt: number;
}

export const DEFAULT_PARAMS: Params = { tallyCap: 10, highAt: 6 };

export type Tally = "mercy" | "boldness";
export type Ending = "true" | "kind" | "bold" | "quiet" | "fallen";

/** Every ending the story can reach, in the order the story lists them for the player. */
export const ENDINGS: readonly Ending[] = ["true", "kind", "bold", "quiet", "fallen"];

export interface State {
  mercy: number;
  boldness: number;
  /** Marks the story has set, such as "found-secret". */
  flags: string[];
  /** The point of no return has passed: the ending is chosen and stays. */
  locked: boolean;
  /** The ending, once it is decided (locked in or finished). */
  ending: Ending | null;
  finished: boolean;
  /** Endings the player has reached in all plays so far, oldest first. */
  seen: Ending[];
  outcome: "ok" | "ignored";
}

export type Action = { type: "add"; tally: Tally; amount: number } | { type: "flag"; name: string } | { type: "lockIn" } | { type: "finish" } | { type: "die" };

export type Phase = "playing" | "locked" | "ended";

export function initialState(_params: Params = DEFAULT_PARAMS, seen: Ending[] = []): State {
  return { mercy: 0, boldness: 0, flags: [], locked: false, ending: null, finished: false, seen, outcome: "ok" };
}

/** Which state of the diagram the story is in. */
export function phase(state: State): Phase {
  if (state.finished) return "ended";
  return state.locked ? "locked" : "playing";
}

/** A tally counts as high from this value. A threshold above the cap would never be reached, so it
    counts as the cap. */
export function highLine(params: Params): number {
  return Math.min(params.highAt, params.tallyCap);
}

/** Picks the ending. The list is checked from the top and the first match wins, so the rarest
    ending comes first and the fallback last. */
export function decide(state: Pick<State, "mercy" | "boldness" | "flags">, params: Params): Ending {
  const high = highLine(params);
  if (state.flags.includes("found-secret") && state.mercy >= high && state.boldness >= high) return "true";
  // A tie goes to mercy: this check comes before the bold one.
  if (state.mercy >= high && state.mercy >= state.boldness) return "kind";
  if (state.boldness >= high) return "bold";
  return "quiet";
}

export function reduce(state: State, action: Action, params: Params): State {
  const ignore = (): State => ({ ...state, outcome: "ignored" });
  if (state.finished) return ignore();

  const end = (ending: Ending): State => ({
    ...state,
    ending,
    locked: true,
    finished: true,
    seen: state.seen.includes(ending) ? state.seen : [...state.seen, ending],
    outcome: "ok",
  });

  // Dying ends the story at once, even after the ending was locked in.
  if (action.type === "die") return end("fallen");
  if (action.type === "finish") return end(state.ending ?? decide(state, params));

  if (action.type === "lockIn") {
    if (state.locked) return ignore();
    return { ...state, locked: true, ending: decide(state, params), outcome: "ok" };
  }

  // After the point of no return, tallies and marks no longer count.
  if (state.locked) return ignore();

  if (action.type === "flag") {
    if (typeof action.name !== "string" || action.name === "") return ignore();
    return { ...state, flags: state.flags.includes(action.name) ? state.flags : [...state.flags, action.name], outcome: "ok" };
  }

  if (!Number.isFinite(action.amount)) return ignore();
  const cap = Math.max(0, Math.floor(params.tallyCap));
  const next = Math.min(cap, Math.max(0, state[action.tally] + Math.trunc(action.amount)));
  return { ...state, [action.tally]: next, outcome: "ok" };
}

/** A new play: everything starts again except the endings the player has already seen. */
export function restart(state: State, params: Params = DEFAULT_PARAMS): State {
  return initialState(params, state.seen);
}
