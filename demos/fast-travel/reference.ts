/* Fast travel: jump to a place the player has already been to, for a price, behind a short fade
   of the screen. A place counts as known once the player has stood there. The player pays when the
   journey starts, not when it ends, and cannot start a second one while the first is running, while
   a fight is going on, or during a short wait after arriving. The price grows with the distance,
   up to a ceiling.

   Time comes in as the dt of a tick, and the journey and the wait are counted down from it. When one
   tick is long enough to finish the fade, the rest of that tick counts toward the wait. */

export interface Params {
  /** Coins every journey costs, however short. */
  baseCost: number;
  /** Extra coins per unit of distance. */
  costPerUnit: number;
  /** The most a journey can cost, coins. */
  maxCost: number;
  /** Seconds the screen fades while the player is carried over. */
  fadeTime: number;
  /** Seconds after arriving before the next journey. Zero means no wait. */
  cooldown: number;
}

export const DEFAULT_PARAMS: Params = { baseCost: 5, costPerUnit: 0.2, maxCost: 40, fadeTime: 1.2, cooldown: 8 };

/** A timer counts as run out below this: summing dt leaves rounding error. */
const TIMER_EPSILON = 1e-9;

export interface Spot {
  id: string;
  x: number;
  y: number;
}

export const EXAMPLE_SPOTS: Spot[] = [
  { id: "hearth", x: 0, y: 0 },
  { id: "mill", x: 30, y: 40 },
  { id: "harbour", x: 120, y: 0 },
  { id: "lighthouse", x: 60, y: -160 },
];

export type Outcome = "ok" | "ignored" | "refused";

export interface State {
  spots: Spot[];
  /** Places the player has stood at, each once. */
  known: string[];
  here: string;
  coins: number;
  /** A fight is going on. */
  danger: boolean;
  /** Where the player is being carried, or null when no journey is running. */
  to: string | null;
  /** Seconds of fade left. */
  fadeLeft: number;
  /** Seconds of waiting left after the last arrival. */
  waitLeft: number;
  /** What the last journey cost, coins. */
  paid: number;
  outcome: Outcome;
}

export type Action =
  | { type: "travel"; to: string }
  | { type: "discover"; id: string }
  | { type: "danger"; on: boolean }
  | { type: "earn"; coins: number }
  | { type: "tick"; dt: number };

export function initialState(_params: Params = DEFAULT_PARAMS, spots: Spot[] = EXAMPLE_SPOTS, coins = 100): State {
  return { spots, known: [spots[0].id], here: spots[0].id, coins, danger: false, to: null, fadeLeft: 0, waitLeft: 0, paid: 0, outcome: "ok" };
}

/** Which state of the diagram the player is in. A journey in progress comes before everything else. */
export function phase(s: State): "ready" | "blocked" | "fading" | "cooling" {
  if (s.to !== null) return "fading";
  if (s.danger) return "blocked";
  return s.waitLeft > TIMER_EPSILON ? "cooling" : "ready";
}

const find = (spots: readonly Spot[], id: string) => spots.find((p) => p.id === id);

/** What a journey between two places costs: whole coins, rounded up, never above the ceiling. */
export function cost(spots: readonly Spot[], from: string, to: string, params: Params): number {
  const a = find(spots, from);
  const b = find(spots, to);
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const raw = params.baseCost + params.costPerUnit * Math.hypot(a.x - b.x, a.y - b.y);
  return Math.max(0, Math.min(Math.ceil(raw - 1e-9), Math.floor(params.maxCost)));
}

/** Counts a stretch of time down: first the fade, then, with what is left over, the wait. */
function run(state: State, seconds: number, params: Params): State {
  let s = state;
  let left = seconds;
  if (s.to !== null) {
    const used = Math.min(left, s.fadeLeft);
    const fadeLeft = s.fadeLeft - used;
    left -= used;
    if (fadeLeft > TIMER_EPSILON) return { ...s, fadeLeft };
    s = { ...s, here: s.to, known: s.known.includes(s.to) ? s.known : [...s.known, s.to], to: null, fadeLeft: 0, waitLeft: Math.max(0, params.cooldown) };
  }
  return { ...s, waitLeft: Math.max(0, s.waitLeft - left) };
}

export function reduce(state: State, action: Action, params: Params): State {
  const same = (outcome: Outcome): State => ({ ...state, outcome });
  switch (action.type) {
    case "discover": {
      if (!find(state.spots, action.id) || state.known.includes(action.id)) return same("ignored");
      return { ...state, known: [...state.known, action.id], outcome: "ok" };
    }
    case "danger":
      return state.danger === action.on ? same("ignored") : { ...state, danger: action.on, outcome: "ok" };
    case "earn":
      return Number.isFinite(action.coins) && action.coins > 0 ? { ...state, coins: state.coins + action.coins, outcome: "ok" } : same("ignored");
    case "tick": {
      const dt = Number.isFinite(action.dt) ? Math.max(0, action.dt) : 0;
      return { ...run(state, dt, params), outcome: "ok" };
    }
    case "travel": {
      if (action.to === state.here && state.to === null) return same("ignored");
      if (phase(state) !== "ready" || !state.known.includes(action.to)) return same("refused");
      const price = cost(state.spots, state.here, action.to, params);
      if (price > state.coins) return same("refused");
      const started: State = { ...state, coins: state.coins - price, paid: price, to: action.to, fadeLeft: Math.max(0, params.fadeTime), outcome: "ok" };
      // A fade of zero is over before it starts.
      return params.fadeTime > TIMER_EPSILON ? started : { ...run(started, 0, params), outcome: "ok" };
    }
  }
}
