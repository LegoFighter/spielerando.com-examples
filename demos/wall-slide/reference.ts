/* Wall slide: a falling body that presses against a wall falls slowly instead of fast. The slide
   only ever slows a fall. It never speeds a slower fall up, and it never touches a rise.

   A short let-go time keeps the slide going when the push is released for a moment, so a tap on the
   other direction (the start of a jump away) does not drop the body. `phase` names the state the
   body is in for the model in mechanic.json.

   Up is positive, y is the height, the ground is whatever height `floor` says it is this tick. */

export interface Params {
  /** The fastest fall while sliding, units/s. */
  slideSpeed: number;
  /** How long the slide goes on after the push is released, s. */
  letGoTime: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall when not sliding, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { slideSpeed: 4, letGoTime: 0.12, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  sliding: boolean;
  /** Time left in which the slide survives without a push, s. */
  releaseLeft: number;
}

export interface Input {
  /** A wall touches the body on the side it is pressing toward. */
  wall: boolean;
  /** The player is pressing toward that wall. */
  push: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export type Phase = "ground" | "air" | "slide";

export function initialState(_params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, sliding: false, releaseLeft: 0 };
}

export function phase(state: State): Phase {
  if (state.grounded) return "ground";
  return state.sliding ? "slide" : "air";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  // Standing is decided first: a wall beside a body on the ground starts nothing.
  if (state.grounded && input.floor >= state.y) return { y: input.floor, vy: 0, grounded: true, sliding: false, releaseLeft: 0 };

  const carrying = state.sliding && state.releaseLeft > TIMER_EPSILON;
  // Only a fall slides: a body that is still rising is left alone.
  const sliding = input.wall && state.vy <= 0 && (input.push || carrying);
  const releaseLeft = !sliding ? 0 : input.push ? params.letGoTime : Math.max(0, state.releaseLeft - dt);

  const limit = sliding ? Math.min(params.slideSpeed, params.maxFallSpeed) : params.maxFallSpeed;
  // A cap, not a setting: a slower fall stays as slow as it is.
  const vy = Math.max(state.vy, -limit);
  const moved = state.y + vy * dt;
  if (vy <= 0 && moved <= input.floor) return { y: input.floor, vy: 0, grounded: true, sliding: false, releaseLeft: 0 };
  return { y: moved, vy: Math.max(vy - params.gravity * dt, -limit), grounded: false, sliding, releaseLeft };
}
