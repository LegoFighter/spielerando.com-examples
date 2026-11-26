/* Action points: a small budget of whole points that a character spends on its turn. Every action has
   a price. When the turn ends, a few unspent points carry over, and the next turn starts with a fresh
   allowance plus that carry, within a floor and a ceiling. A heavy action that costs more than a whole
   turn can give may still be taken, but only on an untouched turn, and it uses the turn up. Taking an
   action back returns at most what was spent this turn.

   There is no time and no randomness here: each action is one value in and the new turn state out. */

export interface Params {
  /** Points a turn starts with, before carry and effects. */
  pointsPerTurn: number;
  /** Most unspent points that carry into the next turn. */
  carryLimit: number;
  /** The fewest points a turn can start with, even under a slowing effect. */
  minPoints: number;
  /** The most points a turn can start with, even with carry and a speed-up. */
  maxPoints: number;
}

export const DEFAULT_PARAMS: Params = { pointsPerTurn: 3, carryLimit: 1, minPoints: 1, maxPoints: 8 };

export interface State {
  turn: number;
  /** Points left to spend. */
  points: number;
  /** What this turn started with. */
  allowance: number;
  /** Points spent so far this turn, after any taken back. */
  spent: number;
  /** What the last action did. */
  outcome: "ok" | "refused" | "ignored";
  /** What the last action changed the points by, positive or negative. */
  change: number;
}

export type Action = { type: "spend"; cost: number } | { type: "undo"; cost: number } | { type: "endTurn"; modifier?: number };

/** The points a new turn starts with: the base and the carry, moved by an effect, then held between floor and ceiling. */
function startingPoints(base: number, params: Params): number {
  const ceiling = Math.max(0, Math.floor(params.maxPoints));
  const floor = Math.min(Math.max(0, Math.floor(params.minPoints)), ceiling);
  return Math.min(ceiling, Math.max(floor, base));
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  const points = startingPoints(Math.floor(params.pointsPerTurn), params);
  return { turn: 1, points, allowance: points, spent: 0, outcome: "ok", change: 0 };
}

export type Phase = "fresh" | "mid" | "out";

/** Which state of the diagram the turn is in. */
export function phase(state: State): Phase {
  if (state.points === 0) return "out";
  return state.spent > 0 ? "mid" : "fresh";
}

export function reduce(state: State, action: Action, params: Params): State {
  const done = (over: Partial<State>): State => ({ ...state, outcome: "ok", change: 0, ...over });

  if (action.type === "endTurn") {
    const carry = Math.min(state.points, Math.max(0, Math.floor(params.carryLimit)));
    const effect = Number.isFinite(action.modifier) ? Math.trunc(action.modifier as number) : 0;
    const points = startingPoints(Math.floor(params.pointsPerTurn) + carry + effect, params);
    return { turn: state.turn + 1, points, allowance: points, spent: 0, outcome: "ok", change: points - state.points };
  }

  // A cost is a finite number of zero or more. Below zero it would pay points, so it counts for nothing.
  if (!(Number.isFinite(action.cost) && action.cost >= 0)) return done({ outcome: "ignored" });
  // A cost with a fraction is rounded up: nobody acts for less than the price.
  const cost = Math.ceil(action.cost);

  if (action.type === "undo") {
    const back = Math.min(cost, state.spent);
    if (back === 0) return done({ outcome: "ignored" });
    return done({ points: state.points + back, spent: state.spent - back, change: back });
  }

  // Free actions always work, even with no points left.
  if (cost === 0) return done({});
  if (cost <= state.points) return done({ points: state.points - cost, spent: state.spent + cost, change: -cost });
  // Too heavy for any turn: on an untouched turn it takes everything, otherwise it is refused.
  if (state.spent === 0 && state.points > 0) return done({ points: 0, spent: state.points, change: -state.points });
  return done({ outcome: "refused" });
}
