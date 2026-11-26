/* Prestige reset: the player gives up this run's progress and gets something permanent back. A run
   earns coins and buys upgrades. A reset throws coins and upgrades away and pays out prestige
   points, which stay for good and raise every later run's earnings.

   What goes wrong by itself is the payout. It is worked out from everything ever earned, and only
   the points not paid yet are handed over, so a second reset right away pays nothing. The count of
   points grows with the square root of what was earned, so doubling the effort never doubles the
   reward. There are no timers: the player decides when to reset. */

export interface Params {
  /** Lifetime coins that earn the first point. The nth point needs threshold * n * n in all. */
  threshold: number;
  /** How much each point adds to all earnings, in percent. */
  bonusPerPoint: number;
  /** A reset is refused when it would pay fewer points than this. */
  minGain: number;
  /** What the first upgrade costs, coins. */
  upgradeCost: number;
  /** How much dearer each further upgrade gets: price = upgradeCost * costGrowth ^ upgrades owned. */
  costGrowth: number;
}

export const DEFAULT_PARAMS: Params = { threshold: 1000, bonusPerPoint: 10, minGain: 1, upgradeCost: 10, costGrowth: 1.5 };

export type Outcome = "ok" | "ignored" | "refused";

export interface State {
  /** Coins to spend in this run. */
  coins: number;
  /** Coins earned in this run, spent or not. */
  runEarned: number;
  /** Upgrades bought in this run. Each one adds a full earning to every gain. */
  upgrades: number;
  /** Everything ever earned, over all runs. A reset does not touch it. */
  lifetime: number;
  /** Prestige points paid out so far. A reset does not touch them. */
  points: number;
  /** How many resets happened. */
  resets: number;
  /** What the last reset paid, points. */
  lastGain: number;
  outcome: Outcome;
}

export type Action = { type: "earn"; amount: number } | { type: "buy" } | { type: "prestige" };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { coins: 0, runEarned: 0, upgrades: 0, lifetime: 0, points: 0, resets: 0, lastGain: 0, outcome: "ok" };
}

/** Points that everything earned so far is worth in all, paid or not. A tiny nudge keeps an exact
    square from rounding down. */
export function pointsWorth(lifetime: number, params: Params): number {
  return Math.floor(Math.sqrt(Math.max(0, lifetime) / params.threshold) + 1e-9);
}

/** What a reset would pay right now. */
export const pendingGain = (state: State, params: Params): number => Math.max(0, pointsWorth(state.lifetime, params) - state.points);

/** How much every earning is multiplied by. Points add up, they do not compound. */
export const multiplier = (state: Pick<State, "points">, params: Params): number => (100 + params.bonusPerPoint * state.points) / 100;

export const upgradePrice = (state: Pick<State, "upgrades">, params: Params): number => Math.ceil(params.upgradeCost * params.costGrowth ** state.upgrades);

/** Lifetime coins still missing for the next point. */
export const toNextPoint = (state: State, params: Params): number => Math.max(0, params.threshold * (pointsWorth(state.lifetime, params) + 1) ** 2 - state.lifetime);

/** Which state of the diagram the run is in. */
export function phase(state: State, params: Params = DEFAULT_PARAMS): "fresh" | "building" | "ready" {
  if (pendingGain(state, params) >= Math.max(1, params.minGain)) return "ready";
  return state.runEarned > 0 || state.upgrades > 0 ? "building" : "fresh";
}

export function reduce(state: State, action: Action, params: Params): State {
  const no = (outcome: Outcome): State => ({ ...state, outcome });

  switch (action.type) {
    case "earn": {
      if (!Number.isFinite(action.amount) || action.amount <= 0) return no("ignored");
      const got = (action.amount * (1 + state.upgrades) * (100 + params.bonusPerPoint * state.points)) / 100;
      const lifetime = state.lifetime + got;
      if (!Number.isFinite(got) || !Number.isFinite(lifetime)) return no("ignored");
      return { ...state, coins: state.coins + got, runEarned: state.runEarned + got, lifetime, outcome: "ok" };
    }
    case "buy": {
      const price = upgradePrice(state, params);
      if (state.coins < price) return no("refused");
      return { ...state, coins: state.coins - price, upgrades: state.upgrades + 1, outcome: "ok" };
    }
    case "prestige": {
      const gain = pendingGain(state, params);
      if (gain < Math.max(1, params.minGain)) return no("refused");
      return { ...state, coins: 0, runEarned: 0, upgrades: 0, points: state.points + gain, resets: state.resets + 1, lastGain: gain, outcome: "ok" };
    }
  }
}
