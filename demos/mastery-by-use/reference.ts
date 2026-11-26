/* Mastery by use: a skill grows by being used, not by spending points. Every use adds experience
   to that skill alone, and enough experience raises its level.

   Practice has to be worth something, or it turns into a grind. So a use teaches less when the task
   is easier than the skill, and nothing at all when it is far too easy; a task harder than the skill
   teaches no more than one at its level. And a skill gets tired: each use adds tiredness, rest takes
   it away over time, and a tired skill learns little, never nothing. Rest comes in as time, so
   spamming the same move gains a fraction of what the same moves spread over a minute do.

   When a use lifts the skill over a level, the experience that is left over carries into the next
   level, and one big gain may lift it more than one level. The top level stops gaining.

   `phase` names how the skill is learning, for the model in mechanic.json. */

export interface Params {
  /** Experience needed to leave level 0. */
  baseXp: number;
  /** Each level needs this many times the one before. */
  xpGrowth: number;
  /** The top level. */
  maxLevel: number;
  /** Experience from one fresh use of a task at the skill's level. */
  baseGain: number;
  /** How many levels below the skill a task must be to teach nothing. */
  easyGap: number;
  /** Tiredness one use adds, on a scale where 1 is as tired as it gets. */
  tirePerUse: number;
  /** Tiredness that goes away each second. */
  recovery: number;
  /** The least a tired skill still learns, as a share of a fresh use. */
  minFreshness: number;
}

export const DEFAULT_PARAMS: Params = { baseXp: 10, xpGrowth: 1.3, maxLevel: 10, baseGain: 1, easyGap: 3, tirePerUse: 0.15, recovery: 0.5, minFreshness: 0.1 };

export interface State {
  level: number;
  /** Experience towards the next level. */
  xp: number;
  /** From 0 (rested) to 1 (as tired as it gets). */
  tiredness: number;
}

export type Action = { type: "use"; challenge: number } | { type: "tick"; dt: number };
export type Phase = "fresh" | "worn" | "mastered";

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { level: 0, xp: 0, tiredness: 0 };
}

/** Experience needed to go from `level` to the next one. */
export function need(level: number, params: Params): number {
  return Math.round(params.baseXp * params.xpGrowth ** level);
}

/** Share of a full gain a skill with this much tiredness gets. */
export function freshness(tiredness: number, params: Params): number {
  return Math.max(params.minFreshness, 1 - tiredness);
}

/** How much a task of this challenge teaches a skill at `level`: 1 at or above the level, down to 0 at easyGap below. */
export function relevance(challenge: number, level: number, params: Params): number {
  if (challenge >= level) return 1;
  return Math.min(1, Math.max(0, 1 - (level - challenge) / params.easyGap));
}

export function phase(state: State, params: Params = DEFAULT_PARAMS): Phase {
  if (state.level >= params.maxLevel) return "mastered";
  return freshness(state.tiredness, params) <= params.minFreshness ? "worn" : "fresh";
}

export function reduce(state: State, action: Action, params: Params = DEFAULT_PARAMS): State {
  if (action.type === "tick") {
    if (!Number.isFinite(action.dt) || action.dt <= 0) return state;
    return { ...state, tiredness: Math.max(0, state.tiredness - params.recovery * action.dt) };
  }
  if (state.level >= params.maxLevel || Number.isNaN(action.challenge)) return state;
  const share = relevance(action.challenge, state.level, params);
  // A task that teaches nothing also tires nothing: the skill was not really used.
  if (share <= 0) return state;
  let xp = state.xp + params.baseGain * share * freshness(state.tiredness, params);
  let level = state.level;
  while (level < params.maxLevel && xp >= need(level, params)) {
    xp -= need(level, params);
    level++;
  }
  if (level >= params.maxLevel) xp = 0;
  return { level, xp, tiredness: Math.min(1, state.tiredness + params.tirePerUse) };
}
