/* Experience and levels: the player earns experience points, and their level follows from the total.
   Going from level n to n + 1 costs round(baseXp * n ^ growth) points, so each level costs more than
   the last. Leftover points carry over, one big gain can cross several levels, and the top level
   keeps the bar full.

   The total is the only thing stored. The level, the progress inside it and the points to the next
   level are worked out from the total each time, so they cannot disagree with it. Gains are rounded
   to whole points once on the way in, so the totals stay whole numbers and a level line is hit
   exactly. No clock and no randomness.

   Exports phase(state, params), the model state of the player's progress, for the model test. */

export interface Params {
  /** Points the first level costs. Every later level is scaled from it. */
  baseXp: number;
  /** How fast the cost of a level grows with the level. At 1 the cost grows in even steps. */
  growth: number;
  /** The top level. Points beyond it are dropped. At least 2. */
  maxLevel: number;
}

export const DEFAULT_PARAMS: Params = { baseXp: 100, growth: 1.4, maxLevel: 30 };

export interface State {
  /** Everything earned, capped at the points the top level needs. */
  totalXp: number;
  /** From 1 up to maxLevel. */
  level: number;
  /** Points earned inside the current level. */
  intoLevel: number;
  /** Points still missing for the next level, or 0 at the top level. */
  toNext: number;
  /** Levels the last gain crossed. Above 0 means a level-up happened, and each level crossed has its own reward. */
  levelsGained: number;
}

export type Action = { type: "gain"; amount: number };

export type Phase = "fresh" | "climbing" | "levelup" | "maxed";

/** What it costs to go from this level to the next. Never below 1, so a level cannot be free. */
export function costOf(level: number, params: Params): number {
  return Math.max(1, Math.round(params.baseXp * level ** params.growth));
}

/** The total points needed to stand at each level: index 1 is level 1 at 0 points. */
export function thresholds(params: Params): number[] {
  const table = [0, 0];
  for (let level = 2; level <= params.maxLevel; level++) table.push(table[level - 1] + costOf(level - 1, params));
  return table;
}

function derive(totalXp: number, levelsGained: number, params: Params): State {
  const table = thresholds(params);
  let level = 1;
  while (level < params.maxLevel && totalXp >= table[level + 1]) level++;
  const atTop = level >= params.maxLevel;
  return { totalXp, level, intoLevel: totalXp - table[level], toNext: atTop ? 0 : table[level + 1] - totalXp, levelsGained };
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return derive(0, 0, params);
}

/** The whole points a gain counts for: negative and not-a-number count as 0, a fraction is rounded, and an endless gain is as big as the bar can hold. */
export function cleanGain(amount: number): number {
  if (Number.isNaN(amount) || amount <= 0) return 0;
  return amount === Infinity ? Infinity : Math.round(amount);
}

export function reduce(state: State, action: Action, params: Params): State {
  const cap = thresholds(params)[params.maxLevel];
  const totalXp = Math.min(state.totalXp + cleanGain(action.amount), cap);
  const next = derive(totalXp, 0, params);
  return { ...next, levelsGained: next.level - state.level };
}

export function phase(state: State, params: Params): Phase {
  if (state.level >= params.maxLevel) return "maxed";
  if (state.totalXp === 0) return "fresh";
  return state.levelsGained > 0 ? "levelup" : "climbing";
}
