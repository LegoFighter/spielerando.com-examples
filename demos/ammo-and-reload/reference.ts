/* Ammo and reload: rounds in the weapon and rounds in reserve. A shot takes one round from the
   weapon, no faster than the fire interval allows. A reload takes time, and the rounds move from
   the reserve into the weapon only at its end, so stopping a reload halfway loses and duplicates
   nothing. Time and the player's presses come in as values. */

export interface Params {
  /** Rounds the weapon holds. */
  magazineSize: number;
  /** Rounds that can be carried in reserve. Zero means no spare rounds at all. */
  reserveMax: number;
  /** Seconds a reload takes. Above zero: an instant reload would make the pause meaningless. */
  reloadTime: number;
  /** Seconds between two shots. Above zero, and a tick can never fire twice. */
  fireInterval: number;
}

export const DEFAULT_PARAMS: Params = { magazineSize: 12, reserveMax: 120, reloadTime: 1.6, fireInterval: 0.25 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  /** Rounds in the weapon. */
  magazine: number;
  /** Rounds in reserve. */
  reserve: number;
  /** Seconds left in a running reload. Above zero means reloading. */
  reloadLeft: number;
  /** Seconds before the next shot is allowed. */
  cooldownLeft: number;
  /** A shot left the weapon this tick. */
  fired: boolean;
  /** The player pulled the trigger with nothing to shoot at all, so play the empty click. */
  dryClick: boolean;
  /** Rounds from a pickup that did not fit in the reserve this tick. */
  leftOver: number;
}

export interface Input {
  /** The trigger is held. */
  fire: boolean;
  /** The reload button is pressed. */
  reload: boolean;
  /** Stop a running reload, for example when switching weapon. */
  cancel: boolean;
  /** Rounds picked up this tick. Fractions are dropped, zero, below zero and not-a-number mean none. */
  pickup: number;
}

export const NOTHING: Input = { fire: false, reload: false, cancel: false, pickup: 0 };

export type Phase = "ready" | "reloading" | "empty" | "dry";

export function initialState(params: Params = DEFAULT_PARAMS, reserve: number = params.reserveMax): State {
  return { magazine: params.magazineSize, reserve: Math.min(reserve, params.reserveMax), reloadLeft: 0, cooldownLeft: 0, fired: false, dryClick: false, leftOver: 0 };
}

export function phase(state: State): Phase {
  if (state.reloadLeft > TIMER_EPSILON) return "reloading";
  if (state.magazine > 0) return "ready";
  return state.reserve > 0 ? "empty" : "dry";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { magazine, reserve, reloadLeft } = state;
  // Count the wait down first: the shot may come in the tick in which the interval runs out.
  let cooldownLeft = Math.max(0, state.cooldownLeft - dt);
  const canShoot = cooldownLeft <= TIMER_EPSILON;
  let fired = false;
  let dryClick = false;

  const found = Number.isFinite(input.pickup) && input.pickup > 0 ? Math.floor(input.pickup) : 0;
  const taken = Math.min(found, params.reserveMax - reserve);
  reserve += taken;
  const leftOver = found - taken;

  if (state.reloadLeft > TIMER_EPSILON) {
    // Shots and new reloads are ignored while one runs. Rounds move only when it ends.
    if (input.cancel) reloadLeft = 0;
    else {
      reloadLeft = state.reloadLeft - dt;
      if (reloadLeft <= TIMER_EPSILON) {
        reloadLeft = 0;
        const moved = Math.min(params.magazineSize - magazine, reserve);
        magazine += moved;
        reserve -= moved;
      }
    }
  } else if (input.reload && magazine < params.magazineSize && reserve > 0) {
    reloadLeft = params.reloadTime;
  } else if (input.fire) {
    if (magazine > 0) {
      if (canShoot) {
        magazine -= 1;
        fired = true;
        cooldownLeft = params.fireInterval;
      }
    } else if (reserve > 0) {
      reloadLeft = params.reloadTime;
    } else {
      dryClick = true;
    }
  }
  return { magazine, reserve, reloadLeft, cooldownLeft, fired, dryClick, leftOver };
}
