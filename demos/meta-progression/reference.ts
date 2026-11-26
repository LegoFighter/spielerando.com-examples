/* Meta-progression: progress that outlives a single run. A run pays out shards when it ends, the
   shards are banked, and between runs they buy permanent upgrades that make the next runs stronger.

   Three rules carry it. A run pays out exactly once, on the tick it ends, and a run that did
   nothing pays nothing. Upgrades can only be bought between runs, never during one, so a run plays
   with the strength it started with. And no shard appears or vanishes: the shards in the bank plus
   the price of every upgrade level bought always equal everything ever earned.

   `phase` names where the game is, for the model in mechanic.json. */

export interface Params {
  /** Shards every run that did something is worth before its score is counted. */
  baseReward: number;
  /** Score points that make one more shard. */
  scorePerShard: number;
  /** Reward multiplier for finishing the run. */
  winMultiplier: number;
  /** Share of the reward kept when the player gives up the run. */
  abandonShare: number;
  /** Price of an upgrade's first level, in shards. */
  baseCost: number;
  /** Each level costs this many times the one before. */
  costGrowth: number;
  /** The highest level of every upgrade. */
  maxLevel: number;
  /** What one level adds to an upgrade's strength, as a share of the starting strength. */
  bonusPerLevel: number;
}

export const DEFAULT_PARAMS: Params = {
  baseReward: 3,
  scorePerShard: 100,
  winMultiplier: 1.5,
  abandonShare: 0.5,
  baseCost: 10,
  costGrowth: 1.5,
  maxLevel: 5,
  bonusPerLevel: 0.1,
};

export const UPGRADES = ["vigor", "might", "swiftness"] as const;
export type UpgradeId = (typeof UPGRADES)[number];
export type Outcome = "won" | "died" | "quit";
export type Phase = "hub" | "run" | "summary";

export interface State {
  phase: Phase;
  /** Shards in the bank, ready to spend. */
  shards: number;
  /** Every shard ever paid out. */
  earnedTotal: number;
  /** Score of the run in progress. */
  runScore: number;
  /** What the last run paid, shown on the summary. */
  lastReward: number;
  levels: Record<UpgradeId, number>;
  /** Runs finished so far. */
  runs: number;
}

export type Action =
  | { type: "startRun" }
  | { type: "score"; points: number }
  | { type: "endRun"; outcome: Outcome }
  | { type: "buy"; upgrade: UpgradeId }
  | { type: "leave" };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { phase: "hub", shards: 0, earnedTotal: 0, runScore: 0, lastReward: 0, levels: { vigor: 0, might: 0, swiftness: 0 }, runs: 0 };
}

export const phase = (state: State): Phase => state.phase;

/** Whole shards a run is worth. A run with no score is worth nothing, so starting and quitting
    again and again earns nothing. */
export function reward(score: number, outcome: Outcome, params: Params): number {
  if (!(score > 0)) return 0;
  const share = outcome === "won" ? params.winMultiplier : outcome === "quit" ? params.abandonShare : 1;
  return Math.floor((params.baseReward + score / params.scorePerShard) * share);
}

/** Price of the next level for an upgrade that is at `level` now. */
export function cost(level: number, params: Params): number {
  return Math.round(params.baseCost * params.costGrowth ** level);
}

/** Total price of everything bought to reach `level`. */
export function spentOn(level: number, params: Params): number {
  let total = 0;
  for (let l = 0; l < level; l++) total += cost(l, params);
  return total;
}

/** Multiplier on the starting strength of an upgrade: 1 with no levels. */
export function bonus(state: State, upgrade: UpgradeId, params: Params): number {
  return 1 + state.levels[upgrade] * params.bonusPerLevel;
}

export function reduce(state: State, action: Action, params: Params = DEFAULT_PARAMS): State {
  switch (action.type) {
    case "startRun":
      if (state.phase === "run") return state;
      return { ...state, phase: "run", runScore: 0, lastReward: 0 };
    case "score":
      if (state.phase !== "run" || !Number.isFinite(action.points) || action.points <= 0) return state;
      return { ...state, runScore: state.runScore + action.points };
    case "endRun": {
      // Only a run in progress can end: a second call finds the phase already changed.
      if (state.phase !== "run") return state;
      const paid = reward(state.runScore, action.outcome, params);
      return { ...state, phase: "summary", shards: state.shards + paid, earnedTotal: state.earnedTotal + paid, lastReward: paid, runs: state.runs + 1 };
    }
    case "buy": {
      if (state.phase === "run" || !(action.upgrade in state.levels)) return state;
      const level = state.levels[action.upgrade];
      const price = cost(level, params);
      if (level >= params.maxLevel || state.shards < price) return state;
      return { ...state, shards: state.shards - price, levels: { ...state.levels, [action.upgrade]: level + 1 } };
    }
    case "leave":
      return state.phase === "summary" ? { ...state, phase: "hub" } : state;
  }
}
