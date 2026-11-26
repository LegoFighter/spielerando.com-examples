/* Camera look-ahead: the camera does not sit on the target but a little in front of it, in the way
   the target is going, so the player sees what is coming. The shift is its own smoothed value (the
   offset) and the camera follows the target plus that offset. Working in one direction, across; for
   up and down, run a second copy.

   Four modes: centred, leading, holding (the target has stopped, and the shift is kept for a
   moment) and returning (the shift slides back to the middle). One tick makes at most one change of
   mode. A turn is believed only once the target has gone the new way for a while, so a tap back and
   forth does not swing the camera. Smoothing uses 1 - e^(-rate * dt), so it feels the same at any
   frame rate. */

export interface Params {
  /** How far ahead of the target the camera looks, units. */
  lookDistance: number;
  /** How fast the shift moves to its goal, per second. */
  lookRate: number;
  /** How fast the camera follows the target plus the shift, per second. */
  followRate: number;
  /** How long the shift is kept after the target stops, s. */
  holdTime: number;
  /** How long the target must keep going the new way before the look turns round, s. */
  flipDelay: number;
  /** Slower than this the target counts as standing still, units/s. */
  minSpeed: number;
}

export const DEFAULT_PARAMS: Params = { lookDistance: 3, lookRate: 3, followRate: 8, holdTime: 0.6, flipDelay: 0.15, minSpeed: 0.5 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;
/** A shift smaller than this counts as back in the middle, units. */
export const CENTRED_BELOW = 0.01;

export type Phase = "centred" | "leading" | "holding" | "returning";

export interface State {
  /** Where the camera is. */
  camera: number;
  /** How far ahead of the target the camera looks, with sign. */
  offset: number;
  /** The way the camera looks: -1, 1, or 0 before the target has moved. */
  direction: -1 | 0 | 1;
  /** How long the target has gone against the look, s. */
  turnFor: number;
  /** How long the target has stood still, s. */
  stillFor: number;
  mode: Phase;
}

export interface Input {
  /** Where the target is. */
  target: number;
  /** How fast the target moves, with sign. */
  speed: number;
  /** The camera never goes outside these. If left is above right, the camera sits in the middle. */
  limitLeft: number;
  limitRight: number;
}

export function phase(state: State): Phase {
  return state.mode;
}

export function initialState(target = 0): State {
  return { camera: target, offset: 0, direction: 0, turnFor: 0, stillFor: 0, mode: "centred" };
}

const smooth = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export function clampToLimits(value: number, left: number, right: number): number {
  if (left > right) return (left + right) / 2;
  return Math.min(right, Math.max(left, value));
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const moving = Math.abs(input.speed) >= params.minSpeed;
  let { mode, direction, turnFor, stillFor } = state;

  if (moving) {
    const going = input.speed > 0 ? 1 : -1;
    stillFor = 0;
    if (direction === 0 || going === direction) {
      direction = going;
      turnFor = 0;
    } else {
      turnFor += dt;
      if (turnFor >= params.flipDelay - TIMER_EPSILON) {
        direction = going;
        turnFor = 0;
      }
    }
    mode = "leading";
  } else {
    turnFor = 0;
    stillFor += dt;
    if (mode === "leading") {
      mode = "holding";
      stillFor = 0;
    } else if (mode === "holding") {
      if (stillFor >= params.holdTime - TIMER_EPSILON) mode = "returning";
    } else if (mode === "returning" && Math.abs(state.offset) < CENTRED_BELOW) {
      mode = "centred";
      direction = 0;
    }
  }

  const goal = mode === "leading" || mode === "holding" ? direction * params.lookDistance : 0;
  const offset = mode === "centred" ? 0 : state.offset + (goal - state.offset) * smooth(params.lookRate, dt);
  const wanted = input.target + offset;
  const camera = clampToLimits(state.camera + (wanted - state.camera) * smooth(params.followRate, dt), input.limitLeft, input.limitRight);
  return { camera, offset, direction, turnFor, stillFor, mode };
}
