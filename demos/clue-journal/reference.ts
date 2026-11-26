/* Clue journal: the player finds clues, the journal keeps each one once, and the player connects two
   of them to work out something new. A connection that fits is written down as a deduction, and a
   deduction can be connected like a clue. When every deduction the case asks for is made, the player
   can close the case. A connection that does not fit changes nothing except a counter: after a few
   misses the journal names pairs the player already holds and could try, never a clue not yet found.

   `unsolvable` and `missableProblems` look at the whole case instead of one play: they find a case
   that can no longer be closed because a clue was missed. */

export interface Params {
  /** Failed connections in a row before the journal offers a hint. */
  hintAfter: number;
  /** How many pairs a hint names. */
  revealPairs: number;
}

export const DEFAULT_PARAMS: Params = { hintAfter: 3, revealPairs: 1 };

export interface Link {
  a: string;
  b: string;
  /** The deduction these two make. */
  makes: string;
}

export interface Case {
  /** Every clue that can be found, red herrings included. */
  clues: string[];
  links: Link[];
  /** The deductions that must be made before the case can be closed. */
  need: string[];
}

export const EXAMPLE_CASE: Case = {
  clues: ["muddy-boots", "wet-cloak", "torn-letter", "ledger-page", "cellar-key", "lantern-oil"],
  links: [
    { a: "muddy-boots", b: "wet-cloak", makes: "came-over-the-marsh" },
    { a: "torn-letter", b: "ledger-page", makes: "owed-money" },
    { a: "cellar-key", b: "came-over-the-marsh", makes: "entered-the-cellar" },
  ],
  need: ["owed-money", "entered-the-cellar"],
};

export type Outcome = "ok" | "ignored" | "refused";
export type Pair = [string, string];

export interface State {
  case: Case;
  /** Clues found, in the order they were found, each once. */
  found: string[];
  /** Deductions made, in order, each once. */
  made: string[];
  /** Failed connections since the last good one. */
  misses: number;
  /** Pairs the journal suggests. Empty until enough connections have failed. */
  hint: Pair[];
  closed: boolean;
  /** What the last action did. */
  outcome: Outcome;
}

export type Action = { type: "find"; clue: string } | { type: "connect"; a: string; b: string } | { type: "close" };

export function initialState(_params: Params = DEFAULT_PARAMS, c: Case = EXAMPLE_CASE): State {
  return { case: c, found: [], made: [], misses: 0, hint: [], closed: false, outcome: "ok" };
}

/** Everything the player can connect: the clues found and the deductions made. */
export const known = (s: Pick<State, "found" | "made">): string[] => [...s.found, ...s.made];

/** The link for these two, whichever way round they come. */
export function linkFor(c: Case, x: string, y: string): Link | undefined {
  return c.links.find((l) => (l.a === x && l.b === y) || (l.a === y && l.b === x));
}

/** Whether every deduction the case asks for has been made. A case that asks for nothing counts as done. */
export const satisfied = (c: Case, made: readonly string[]): boolean => c.need.every((n) => made.includes(n));

/** Pairs that would make a new deduction and are both in hand. */
export function openPairs(c: Case, have: readonly string[], made: readonly string[]): Pair[] {
  return c.links.filter((l) => have.includes(l.a) && have.includes(l.b) && !made.includes(l.makes)).map((l): Pair => [l.a, l.b]);
}

function hintFor(c: Case, found: readonly string[], made: readonly string[], misses: number, params: Params): Pair[] {
  if (satisfied(c, made) || misses < Math.max(1, Math.floor(params.hintAfter))) return [];
  return openPairs(c, [...found, ...made], made).slice(0, Math.max(1, Math.floor(params.revealPairs)));
}

/** Which state of the diagram the journal is in. */
export function phase(s: State): "empty" | "gathering" | "hinted" | "ready" | "solved" {
  if (s.closed) return "solved";
  if (s.found.length === 0) return "empty";
  if (satisfied(s.case, s.made)) return "ready";
  return s.hint.length > 0 ? "hinted" : "gathering";
}

export function reduce(state: State, action: Action, params: Params): State {
  const same = (outcome: Outcome): State => ({ ...state, outcome });
  const c = state.case;
  switch (action.type) {
    case "find": {
      if (state.closed || !c.clues.includes(action.clue) || state.found.includes(action.clue)) return same("ignored");
      const found = [...state.found, action.clue];
      return { ...state, found, hint: hintFor(c, found, state.made, state.misses, params), outcome: "ok" };
    }
    case "connect": {
      const have = known(state);
      if (state.closed || action.a === action.b || !have.includes(action.a) || !have.includes(action.b)) return same("ignored");
      const link = linkFor(c, action.a, action.b);
      if (!link) {
        const misses = state.misses + 1;
        return { ...state, misses, hint: hintFor(c, state.found, state.made, misses, params), outcome: "refused" };
      }
      if (state.made.includes(link.makes)) return same("ignored");
      const made = [...state.made, link.makes];
      return { ...state, made, misses: 0, hint: hintFor(c, state.found, made, 0, params), outcome: "ok" };
    }
    case "close":
      if (state.closed) return same("ignored");
      // A case that asks for nothing counts as done only once the first clue is found.
      if (!satisfied(c, state.made) || state.found.length === 0) return same("refused");
      return { ...state, closed: true, hint: [], outcome: "ok" };
  }
}

/* The whole case instead of one play. */

/** The deductions the case asks for that cannot be made if these are the only clues ever found. Plays
    the links forward until nothing new comes out. */
export function unsolvable(c: Case, obtainable: readonly string[]): string[] {
  const have = new Set(obtainable.filter((x) => c.clues.includes(x)));
  let changed = true;
  while (changed) {
    changed = false;
    for (const l of c.links) {
      if (have.has(l.a) && have.has(l.b) && !have.has(l.makes)) {
        have.add(l.makes);
        changed = true;
      }
    }
  }
  return c.need.filter((n) => !have.has(n));
}

/** The clues that can be missed and, once missed, leave the case impossible to close. */
export function missableProblems(c: Case, missable: readonly string[]): string[] {
  return missable.filter((m) => unsolvable(c, c.clues.filter((x) => x !== m)).length > 0);
}
