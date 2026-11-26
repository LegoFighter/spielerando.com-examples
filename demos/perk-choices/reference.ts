/* Perk choices: each level-up puts a small hand of different upgrades in front of the player, who
   keeps one. The hand is drawn from a weighted pool. Randomness comes in as values (`rolls`, each
   from 0 up to but not including 1), so the same rolls always give the same hand.

   Three things go wrong by themselves: an upgrade that is already at its limit still shows up, a
   locked upgrade shows up before the one it needs, and a level-up with nothing left to offer opens
   a choice with nothing in it. `eligible` is the one place that decides what may be offered. */

export interface Params {
  /** How many upgrades a hand holds at most. */
  offerSize: number;
  /** Rerolls the player owns at the start of a run. */
  startingRerolls: number;
  /** Rerolls given back when the player skips a hand. */
  skipRerolls: number;
}

export const DEFAULT_PARAMS: Params = { offerSize: 3, startingRerolls: 2, skipRerolls: 1 };

export interface Perk {
  id: string;
  /** How often it shows up compared with the others. Zero or below: never offered. */
  weight: number;
  /** How many times it can be taken. */
  maxStacks: number;
  /** Another perk that must be taken at least once first. */
  requires?: string;
}

export const EXAMPLE_PERKS: Perk[] = [
  { id: "sturdy", weight: 10, maxStacks: 3 },
  { id: "swift", weight: 10, maxStacks: 3 },
  { id: "keen-eye", weight: 8, maxStacks: 2 },
  { id: "lucky", weight: 4, maxStacks: 1 },
  { id: "thorns", weight: 6, maxStacks: 2, requires: "sturdy" },
  { id: "second-wind", weight: 3, maxStacks: 1, requires: "swift" },
  { id: "jackpot", weight: 1, maxStacks: 1, requires: "lucky" },
];

export type Outcome = "ok" | "ignored" | "refused";

export interface State {
  pool: Perk[];
  level: number;
  /** Choices the player has earned and not yet made, the open one included. */
  owed: number;
  /** The hand on the table, as perk ids. Empty when no choice is open. */
  offer: string[];
  /** How often each perk was taken; a perk without an entry was never taken. */
  taken: Record<string, number>;
  rerolls: number;
  /** What the last action did. */
  outcome: Outcome;
}

export type Action =
  | { type: "levelUp"; rolls: number[] }
  | { type: "open"; rolls: number[] }
  | { type: "pick"; perk: string }
  | { type: "reroll"; rolls: number[] }
  | { type: "skip" };

export function initialState(params: Params = DEFAULT_PARAMS, pool: Perk[] = EXAMPLE_PERKS): State {
  return { pool, level: 0, owed: 0, offer: [], taken: {}, rerolls: Math.max(0, Math.floor(params.startingRerolls)), outcome: "ok" };
}

export const stacksOf = (state: Pick<State, "taken">, id: string) => state.taken[id] ?? 0;

/** What may be offered right now: it has weight, room left, and its requirement is taken. */
export function eligible(state: Pick<State, "pool" | "taken">): Perk[] {
  return state.pool.filter(
    (p) => Number.isFinite(p.weight) && p.weight > 0 && stacksOf(state, p.id) < p.maxStacks && (p.requires === undefined || stacksOf(state, p.requires) >= 1),
  );
}

/** A roll as a number from 0 up to, not including, 1. Anything else counts as 0. */
function unit(roll: number | undefined): number {
  return typeof roll === "number" && Number.isFinite(roll) ? Math.min(Math.max(roll, 0), 1 - 1e-12) : 0;
}

/** Draws up to `count` different perks by weight, one roll each. */
export function draw(candidates: Perk[], count: number, rolls: number[]): string[] {
  const left = [...candidates];
  const hand: string[] = [];
  for (let i = 0; i < count && left.length > 0; i++) {
    const total = left.reduce((sum, p) => sum + p.weight, 0);
    const target = unit(rolls[i]) * total;
    let at = left.length - 1;
    let reached = 0;
    for (let j = 0; j < left.length; j++) {
      reached += left[j].weight;
      if (target < reached) {
        at = j;
        break;
      }
    }
    hand.push(left[at].id);
    left.splice(at, 1);
  }
  return hand;
}

const handSize = (params: Params) => Math.max(1, Math.floor(params.offerSize));

/** Which state of the diagram the player is in. */
export function phase(state: State): "idle" | "choosing" | "waiting" | "full" {
  if (state.offer.length > 0) return "choosing";
  if (state.owed > 0) return "waiting";
  return eligible(state).length === 0 ? "full" : "idle";
}

/** Opens the next hand if a choice is owed and none is open. With nothing to offer, the debt goes. */
function openNext(state: State, rolls: number[], params: Params): State {
  if (state.offer.length > 0 || state.owed === 0) return state;
  const pool = eligible(state);
  if (pool.length === 0) return { ...state, owed: 0 };
  return { ...state, offer: draw(pool, handSize(params), rolls) };
}

export function reduce(state: State, action: Action, params: Params): State {
  const done = (over: Partial<State>): State => ({ ...state, outcome: "ok", ...over });
  const no = (outcome: Outcome): State => ({ ...state, outcome });

  switch (action.type) {
    case "levelUp":
      return { ...openNext({ ...state, level: state.level + 1, owed: state.owed + 1 }, action.rolls, params), outcome: "ok" };
    case "open":
      if (state.offer.length > 0 || state.owed === 0) return no("ignored");
      return { ...openNext(state, action.rolls, params), outcome: "ok" };
    case "pick": {
      if (!state.offer.includes(action.perk)) return no("ignored");
      const taken = { ...state.taken, [action.perk]: stacksOf(state, action.perk) + 1 };
      const after = { ...state, taken, offer: [], owed: Math.max(0, state.owed - 1) };
      return { ...after, owed: eligible(after).length === 0 ? 0 : after.owed, outcome: "ok" };
    }
    case "skip":
      if (state.offer.length === 0) return no("ignored");
      return done({ offer: [], owed: Math.max(0, state.owed - 1), rerolls: state.rerolls + Math.max(0, Math.floor(params.skipRerolls)) });
    case "reroll": {
      if (state.offer.length === 0) return no("ignored");
      if (state.rerolls < 1) return no("refused");
      const all = eligible(state);
      const fresh = all.filter((p) => !state.offer.includes(p.id));
      if (fresh.length === 0) return no("refused");
      const size = Math.min(handSize(params), all.length);
      const hand = draw(fresh, size, action.rolls);
      // Too few new ones: the old cards fill the gap, so a reroll never shrinks the hand.
      for (const id of state.offer) if (hand.length < size && !hand.includes(id)) hand.push(id);
      return done({ offer: hand, rerolls: state.rerolls - 1 });
    }
  }
}
