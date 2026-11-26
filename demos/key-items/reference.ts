/* Key items: things the story needs, like a key, that open one particular lock. They live in a
   pocket of their own, so a full bag never stops the player from taking one. They cannot be dropped,
   sold or thrown away, and a key that is used up cannot be picked up a second time. Each lock names
   the key it needs by id, not by what the key is called on screen.

   No model here: the state is two lists, keys held and doors opened, and every action is a single
   check followed by one change. Each key and door moves one way only, so there is no cycle to map.

   There is no time and no randomness.

   The thing to guard is a door that can never open again. `softLocks` lists those, so a game can
   check its own keys and doors before it ships. */

export interface Params {
  /** How many keys the pocket holds. Set it above the number of keys in the whole game: a key that does not fit is left behind in the world. */
  pocketSize: number;
}

export const DEFAULT_PARAMS: Params = { pocketSize: 16 };

export interface Lock {
  /** The id of the key that opens this door. */
  needs: string;
  /** The key is used up by opening the door. */
  consumes: boolean;
}

export type Reason = "" | "already-had" | "pocket-full" | "no-such-door" | "already-open" | "missing-key" | "cannot-discard" | "not-held";

export interface State {
  /** Keys in the pocket. */
  keys: string[];
  /** Keys that were used up. They never come back. */
  used: string[];
  /** Doors that are open. They stay open. */
  opened: string[];
  locks: Record<string, Lock>;
  /** What the last action did. */
  outcome: "ok" | "refused" | "ignored";
  reason: Reason;
}

export type Action =
  | { type: "pickup"; key: string }
  | { type: "unlock"; door: string }
  | { type: "discard"; key: string };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return {
    keys: [],
    used: [],
    opened: [],
    locks: {
      gate: { needs: "brass-key", consumes: true },
      vault: { needs: "vault-key", consumes: false },
      cellar: { needs: "cellar-key", consumes: true },
    },
    outcome: "ok",
    reason: "",
  };
}

/** Doors still shut whose key is already used up. Nothing can open them any more. A game runs this
    over its own keys and doors to find a story that cannot be finished. */
export function softLocks(state: State): string[] {
  return Object.keys(state.locks)
    .filter((door) => !state.opened.includes(door) && !state.keys.includes(state.locks[door].needs) && state.used.includes(state.locks[door].needs))
    .sort();
}

export function reduce(state: State, action: Action, params: Params): State {
  const done = (outcome: State["outcome"], reason: Reason, over: Partial<State> = {}): State => ({ ...state, outcome, reason, ...over });

  if (action.type === "pickup") {
    // The same key twice would fill the pocket, and a used-up key coming back would open the same door again.
    if (state.keys.includes(action.key) || state.used.includes(action.key)) return done("ignored", "already-had");
    if (state.keys.length >= params.pocketSize) return done("refused", "pocket-full");
    return done("ok", "", { keys: [...state.keys, action.key] });
  }

  if (action.type === "discard") {
    // Dropping, selling and throwing away all end here. A key is never lost on purpose.
    return state.keys.includes(action.key) ? done("refused", "cannot-discard") : done("ignored", "not-held");
  }

  if (!Object.hasOwn(state.locks, action.door)) return done("refused", "no-such-door");
  if (state.opened.includes(action.door)) return done("ignored", "already-open");
  const lock = state.locks[action.door];
  if (!state.keys.includes(lock.needs)) return done("refused", "missing-key");
  // The key is spent only now that the door has opened, never by a try that fails.
  return done("ok", "", {
    opened: [...state.opened, action.door],
    keys: lock.consumes ? state.keys.filter((k) => k !== lock.needs) : state.keys,
    used: lock.consumes ? [...state.used, lock.needs] : state.used,
  });
}
