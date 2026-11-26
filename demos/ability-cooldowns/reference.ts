/* Ability cooldowns: an ability that can be used again only after a wait, with room for several
   charges. Each charge comes back after one cooldown, one at a time. The wait is kept as progress
   from 0 to 1 and not as seconds left, so a change of speed in the middle of a wait scales the rest
   of it instead of restarting it. With one charge this is a plain cooldown.

   Order inside one tick: time passes first, then the use. A charge that arrives in a tick can be
   used in that same tick. Time and the player's presses come in as values. */

export interface Params {
  /** Seconds one charge takes to come back at normal speed. Above zero: it is a divisor. */
  cooldown: number;
  /** Charges the ability can hold. 1 makes it a plain cooldown. */
  maxCharges: number;
}

export const DEFAULT_PARAMS: Params = { cooldown: 4, maxCharges: 2 };

export interface State {
  /** Charges ready to use, from 0 to maxCharges. */
  charges: number;
  /** How far the next charge is, from 0 up to just under 1. It is 0 while all charges are ready. */
  progress: number;
  /** The ability went off this tick. */
  used: boolean;
}

export interface Input {
  /** The player presses the button. */
  use: boolean;
  /** How fast cooldowns run: 1 is normal, 2 is twice as fast, 0 freezes them. Below zero counts as 0, and a value that is not a finite number counts as 1. */
  haste: number;
}

export const NOTHING: Input = { use: false, haste: 1 };

export type Phase = "ready" | "recharging" | "empty";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { charges: params.maxCharges, progress: 0, used: false };
}

export function phase(state: State, params: Params): Phase {
  if (state.charges <= 0) return "empty";
  return state.charges >= params.maxCharges ? "ready" : "recharging";
}

/** Seconds until the next charge at the given speed. Zero when all charges are ready, infinite when
    cooldowns are frozen. */
export function secondsToNextCharge(state: State, params: Params, haste = 1): number {
  if (state.charges >= params.maxCharges) return 0;
  const speed = Number.isFinite(haste) ? Math.max(0, haste) : 1;
  return speed === 0 ? Infinity : ((1 - state.progress) * params.cooldown) / speed;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const speed = Number.isFinite(input.haste) ? Math.max(0, input.haste) : 1;
  let { charges, progress } = state;

  if (charges < params.maxCharges) {
    progress += (dt * speed) / params.cooldown;
    // A long tick can bring back several charges, and the time left over counts toward the next.
    while (progress >= 1 && charges < params.maxCharges) {
      progress -= 1;
      charges += 1;
    }
    if (charges >= params.maxCharges) progress = 0;
  }

  const used = input.use && charges >= 1;
  if (used) charges -= 1;
  return { charges, progress, used };
}
