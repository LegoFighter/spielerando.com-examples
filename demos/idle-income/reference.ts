/* Idle income: money that keeps arriving while the player is away. Nothing runs in the background.
   The game keeps the last time it saw and, when the player comes back, works out the time between
   and pays for it, at a reduced rate and only up to a cap.

   Time comes in as a number of seconds with every call; the clock is never read here. A gap
   between two updates that is longer than `liveGap` means the app was asleep, so it is paid like
   time away. Before anything changes the income rate, the time up to now is paid at the old rate.
   Coins keep their fractions; only a display rounds them.

   `phase` names where the player is, for the model in mechanic.json. */

export interface Params {
  /** Income per upgrade level while playing, coins/s. */
  incomePerLevel: number;
  /** The longest time away that pays, hours. */
  offlineCapHours: number;
  /** The share of the playing rate paid while away, 0 to 1. */
  offlineEfficiency: number;
  /** The longest gap between two updates that still counts as playing, s. */
  liveGap: number;
  /** What the first upgrade costs, coins. */
  baseUpgradeCost: number;
  /** Each further upgrade costs this many times the one before. Above 1. */
  costGrowth: number;
}

export const DEFAULT_PARAMS: Params = { incomePerLevel: 2, offlineCapHours: 8, offlineEfficiency: 0.5, liveGap: 5, baseUpgradeCost: 50, costGrowth: 1.25 };

export interface State {
  coins: number;
  level: number;
  /** The last time seen, s. While away it never goes back. */
  now: number;
  away: boolean;
  /** When the player left, s. */
  leftAt: number;
  /** The longest time away that pays, s. */
  capSeconds: number;
  /** What the last call added from income. */
  earned: number;
  /** What the last return paid for the time away. */
  welcome: number;
}

export type Action = { type: "play"; now: number } | { type: "leave"; now: number } | { type: "return"; now: number } | { type: "upgrade"; now: number };

export function initialState(params: Params = DEFAULT_PARAMS, now = 0): State {
  return { coins: 0, level: 1, now, away: false, leftAt: now, capSeconds: params.offlineCapHours * 3600, earned: 0, welcome: 0 };
}

export function ratePerSecond(level: number, params: Params): number {
  return level * params.incomePerLevel;
}

/** What the upgrade from this level costs, in whole coins. Every upgrade costs at least one coin more
    than the one before: with a small base and a small growth, rounding up alone would give several
    upgrades in a row the same price. */
export function upgradeCost(level: number, params: Params): number {
  let cost = Math.ceil(params.baseUpgradeCost);
  for (let step = 1; step < level; step++) cost = Math.max(Math.ceil(params.baseUpgradeCost * params.costGrowth ** step), cost + 1);
  return cost;
}

/** What a time away of this many seconds pays. A negative time pays nothing. */
export function awayPay(level: number, seconds: number, state: Pick<State, "capSeconds">, params: Params): number {
  return ratePerSecond(level, params) * Math.min(Math.max(seconds, 0), state.capSeconds) * params.offlineEfficiency;
}

export function phase(state: State): "present" | "away" | "full" {
  if (!state.away) return "present";
  return state.now - state.leftAt >= state.capSeconds ? "full" : "away";
}

/** Pays the time up to `now` while the player is present. */
function settle(state: State, now: number, params: Params): State {
  const gap = now - state.now;
  const earned = gap <= params.liveGap ? ratePerSecond(state.level, params) * Math.max(gap, 0) : awayPay(state.level, gap, state, params);
  // A clock that went back is taken as the new time, so the player is not locked out.
  return { ...state, coins: state.coins + earned, now, earned, welcome: 0 };
}

export function reduce(state: State, action: Action, params: Params): State {
  if (!Number.isFinite(action.now)) return { ...state, earned: 0, welcome: 0 };
  const quiet: State = { ...state, earned: 0, welcome: 0 };

  if (state.away) {
    if (action.type === "return") {
      const welcome = awayPay(state.level, action.now - state.leftAt, state, params);
      return { ...state, coins: state.coins + welcome, now: action.now, away: false, earned: 0, welcome };
    }
    // Time moves on while away, but never backwards: an earlier clock could not undo the cap.
    return { ...quiet, now: Math.max(state.now, action.now) };
  }

  if (action.type === "return") return quiet;
  const settled = settle(state, action.now, params);
  if (action.type === "play") return settled;
  if (action.type === "leave") return { ...settled, away: true, leftAt: action.now };

  const cost = upgradeCost(settled.level, params);
  if (settled.coins < cost) return settled;
  return { ...settled, coins: settled.coins - cost, level: settled.level + 1 };
}
