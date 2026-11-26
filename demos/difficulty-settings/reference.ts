/* Difficulty settings: the player picks how hard the game is, and the choice is a few multipliers
   (damage taken, enemy health, loot) that every other rule asks. The picker holds no rules about
   fighting; it only answers "how much" when the fight asks.

   Rules that go wrong. A hit never rounds down to nothing, however low the damage multiplier, or
   the relaxed setting would be invincible. An enemy never has zero health. Loot is rounded by a
   roll that comes in as a value, so a small amount times a small multiplier still averages out
   instead of always rounding the same way. Changing the setting in the middle of a fight keeps the
   share of health an enemy has left, instead of healing or hurting it. And a locked choice stays.

   `phase` names the choice (or "locked"), for the model in mechanic.json. */

export interface Params {
  /** How far damage taken moves from normal: relaxed takes 1 - step, hard takes 1 + step. */
  damageStep: number;
  /** How far enemy health moves from normal: relaxed has 1 - step, hard has 1 + step. */
  healthStep: number;
  /** How far loot moves from normal, the other way round: relaxed gets 1 + step, hard gets 1 - step. */
  lootStep: number;
  /** The least damage a hit that was meant to hurt can do. */
  minDamage: number;
}

export const DEFAULT_PARAMS: Params = { damageStep: 0.5, healthStep: 0.25, lootStep: 0.25, minDamage: 1 };

export const LEVELS = ["relaxed", "normal", "hard"] as const;
export type Level = (typeof LEVELS)[number];
export type Phase = Level | "locked";

export interface State {
  level: Level;
  /** Once locked, the choice cannot change. */
  locked: boolean;
  /** How many times the level was really changed. */
  changes: number;
}

export type Action = { type: "choose"; level: Level } | { type: "lock" };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { level: "normal", locked: false, changes: 0 };
}

export const phase = (state: State): Phase => (state.locked ? "locked" : state.level);

export function reduce(state: State, action: Action, _params: Params = DEFAULT_PARAMS): State {
  if (action.type === "lock") return state.locked ? state : { ...state, locked: true };
  if (state.locked || !LEVELS.includes(action.level) || action.level === state.level) return state;
  return { ...state, level: action.level, changes: state.changes + 1 };
}

export interface Multipliers {
  damage: number;
  health: number;
  loot: number;
}

export function multipliers(level: Level, params: Params): Multipliers {
  const side = level === "relaxed" ? -1 : level === "hard" ? 1 : 0;
  return { damage: 1 + side * params.damageStep, health: 1 + side * params.healthStep, loot: 1 - side * params.lootStep };
}

/** Damage the player takes from a hit of `base`. A hit that was meant to hurt always does at least
    minDamage; a hit of zero stays zero. */
export function damageTaken(base: number, level: Level, params: Params): number {
  if (!(base > 0)) return 0;
  return Math.max(params.minDamage, Math.round(base * multipliers(level, params).damage));
}

/** Health an enemy of `base` health starts with. Never below 1. */
export function enemyHealth(base: number, level: Level, params: Params): number {
  return Math.max(1, Math.round(base * multipliers(level, params).health));
}

/** Loot from a drop of `base`. `roll` is a value from 0 up to but not including 1, so the fraction
    is paid out in the long run: 3.75 gives 3 on a low roll and 4 on a high one. */
export function lootAmount(base: number, level: Level, roll: number, params: Params): number {
  if (!(base > 0)) return 0;
  return Math.floor(base * multipliers(level, params).loot + roll);
}

/** Health left after the setting changes in the middle of a fight: the same share of the new
    maximum. An enemy that was alive stays alive. */
export function rescaleHealth(current: number, oldMax: number, newMax: number): number {
  if (current <= 0) return 0;
  return Math.min(newMax, Math.max(1, Math.round((current / oldMax) * newMax)));
}
