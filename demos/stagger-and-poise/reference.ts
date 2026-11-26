/* Stagger and poise: a hidden bar that hits wear down. Small hits do not interrupt a character;
   enough of them in a row, or one heavy hit, break the bar and the character reels for a set time.
   The bar waits a moment after each hit before it fills back. While reeling, hits change nothing
   (no longer reel, no chain). When the reel ends the bar is full and a short brace follows in which
   the character cannot be staggered again, so no chain of hits can lock it in place for good.

   Order inside one tick: time passes first, then the hit. A hit in the very tick a reel ends meets
   the brace and is ignored. Time and hits come in as values. */

export interface Params {
  /** The most poise the character can have. */
  maxPoise: number;
  /** Poise that comes back each second once the wait is over. */
  regenRate: number;
  /** Seconds after a hit before poise starts to come back. */
  regenDelay: number;
  /** Seconds a broken character reels. */
  staggerTime: number;
  /** Seconds after a reel in which poise cannot be worn down. */
  braceTime: number;
}

export const DEFAULT_PARAMS: Params = { maxPoise: 40, regenRate: 15, regenDelay: 2, staggerTime: 1.2, braceTime: 2 };

export interface State {
  poise: number;
  /** Seconds before poise starts to come back. */
  delayLeft: number;
  /** Seconds of reeling left. Above zero means staggered. */
  staggerLeft: number;
  /** Seconds of brace left. Above zero means hits cannot wear poise down. */
  braceLeft: number;
  /** The poise broke in this tick. True on exactly the tick the reel starts. */
  broke: boolean;
}

export interface Input {
  /** How hard the hit pushes on poise. 0 means no hit. */
  poiseDamage: number;
}

export const NOTHING: Input = { poiseDamage: 0 };

export type Phase = "steady" | "worn" | "staggered" | "braced";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { poise: params.maxPoise, delayLeft: 0, staggerLeft: 0, braceLeft: 0, broke: false };
}

export function phase(state: State, params: Params): Phase {
  if (state.staggerLeft > 0) return "staggered";
  if (state.braceLeft > 0) return "braced";
  return state.poise >= params.maxPoise ? "steady" : "worn";
}

/** A number that is finite and above zero, or 0. */
function amount(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const time = amount(dt);
  let { poise, delayLeft, staggerLeft, braceLeft } = state;
  let broke = false;

  if (staggerLeft > 0) {
    staggerLeft = Math.max(0, staggerLeft - time);
    if (staggerLeft === 0) {
      poise = params.maxPoise;
      delayLeft = 0;
      braceLeft = params.braceTime;
    }
  } else if (braceLeft > 0) {
    braceLeft = Math.max(0, braceLeft - time);
  } else if (poise < params.maxPoise) {
    // The wait uses up its share of the tick first; only the rest of the tick refills the bar.
    const waited = Math.min(delayLeft, time);
    delayLeft -= waited;
    poise = Math.min(params.maxPoise, poise + params.regenRate * (time - waited));
    if (poise >= params.maxPoise) delayLeft = 0;
  }

  const damage = amount(input.poiseDamage);
  if (damage > 0 && staggerLeft === 0 && braceLeft === 0) {
    poise -= damage;
    delayLeft = params.regenDelay;
    if (poise <= 0) {
      poise = 0;
      delayLeft = 0;
      staggerLeft = params.staggerTime;
      broke = true;
    }
  }
  return { poise, delayLeft, staggerLeft, braceLeft, broke };
}
