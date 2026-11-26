/* Ground pound: a press of "down" in the air pauses the body for a moment, then slams it straight
   down at a fixed speed. The landing reports how far the slam fell, so the game can size a shock
   wave from it, and leaves the body stunned for a recovery time.

   The slam sets the speed, it does not add to the fall, and it ignores the normal fastest fall.
   It cannot start too close to the ground, on the ground, or while already slamming or stunned.

   `phase` names the state the body is in for the model in mechanic.json. Up is positive, y is the
   height, the ground is whatever height `floor` says it is this tick. */

export interface Params {
  /** How long the body pauses before the slam, s. */
  pauseTime: number;
  /** The speed of the slam, units/s. */
  slamSpeed: number;
  /** How long the body is stunned after a slam, s. */
  recoverTime: number;
  /** The least height above the ground at which a slam may start, units. */
  minHeight: number;
  /** Downward acceleration of a normal fall, units/s². */
  gravity: number;
  /** The fastest normal fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { pauseTime: 0.15, slamSpeed: 28, recoverTime: 0.3, minHeight: 1, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  pound: "none" | "pause" | "slam";
  /** Time left in the pause before the slam, s. */
  pauseLeft: number;
  /** Time left in the stun after a slam, s. */
  recoverLeft: number;
  /** The height the slam started from. */
  slamFrom: number;
  /** How far the last slam fell. Above zero only on the tick the slam landed. */
  impact: number;
}

export interface Input {
  /** The down button went down during this tick. */
  pressed: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export type Phase = "ground" | "air" | "pause" | "slam" | "stunned";

export function initialState(_params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, pound: "none", pauseLeft: 0, recoverLeft: 0, slamFrom: 0, impact: 0 };
}

export function phase(state: State): Phase {
  if (state.recoverLeft > TIMER_EPSILON) return "stunned";
  if (state.pound === "pause") return "pause";
  if (state.pound === "slam") return "slam";
  return state.grounded ? "ground" : "air";
}

function standing(floor: number, recoverLeft = 0, impact = 0): State {
  return { y: floor, vy: 0, grounded: true, pound: "none", pauseLeft: 0, recoverLeft, slamFrom: 0, impact };
}

/** One tick of a normal fall or rise. */
function fall(state: State, input: Input, params: Params, dt: number): State {
  const moved = state.y + state.vy * dt;
  if (state.vy <= 0 && moved <= input.floor) return standing(input.floor);
  return { ...state, y: moved, vy: Math.max(state.vy - params.gravity * dt, -params.maxFallSpeed), grounded: false, pound: "none", pauseLeft: 0, recoverLeft: 0, impact: 0 };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.recoverLeft > TIMER_EPSILON) {
    // A floor that is gone under a stunned body (a smashed floor) lets it fall; the press is ignored.
    if (input.floor < state.y) return fall({ ...state, grounded: false, recoverLeft: 0 }, input, params, dt);
    const left = state.recoverLeft - dt;
    return standing(input.floor, left > TIMER_EPSILON ? left : 0);
  }

  if (state.pound === "pause") {
    if (input.floor >= state.y) return standing(input.floor);
    const left = state.pauseLeft - dt;
    // The slam starts on the next tick: this one only changes the state.
    if (left <= TIMER_EPSILON) return { ...state, vy: -params.slamSpeed, pound: "slam", pauseLeft: 0, slamFrom: state.y, impact: 0 };
    return { ...state, pauseLeft: left, impact: 0 };
  }

  if (state.pound === "slam") {
    const moved = state.y - params.slamSpeed * dt;
    // The ground can come up to meet a slam; the drop is never counted as negative.
    if (moved <= input.floor) return standing(input.floor, params.recoverTime, Math.max(0, state.slamFrom - input.floor));
    return { ...state, y: moved, vy: -params.slamSpeed, impact: 0 };
  }

  if (state.grounded && input.floor >= state.y) return standing(input.floor);

  if (input.pressed && state.y - input.floor >= params.minHeight) {
    return { ...state, vy: 0, grounded: false, pound: "pause", pauseLeft: params.pauseTime, impact: 0 };
  }
  return fall(state, input, params, dt);
}
