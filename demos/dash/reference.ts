/* Dash: a short burst of fast sideways movement in a fixed direction, with gravity switched off
   while it lasts. It can be used again after a cooldown, and in the air only as often as the
   character has dashes left. Standing on the ground gives them all back.

   The dash is measured in seconds, and the last tick of it spends only the time the dash has left,
   so it always covers dashSpeed * dashTime however the frames are cut. The direction is chosen on
   the press and not changed by the stick afterwards. The cooldown starts when the dash ends, not
   when it starts. A press during the dash or the cooldown is ignored, not remembered.

   Up is positive, y is the height of the feet, and the ground is whatever height `floor` says it is
   this tick. `phase` names where the character is in the dash, for the model in mechanic.json. */

export interface Params {
  /** Sideways speed during the dash, units/s. */
  dashSpeed: number;
  /** How long the dash lasts, s. */
  dashTime: number;
  /** How long after the dash ends before the next one may start, s. */
  cooldownTime: number;
  /** Dashes the character has between two stands on the ground. */
  dashes: number;
  /** Walking speed outside the dash, units/s. */
  runSpeed: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { dashSpeed: 18, dashTime: 0.18, cooldownTime: 0.4, dashes: 1, runSpeed: 6, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export interface State {
  x: number;
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  /** The way the character looks: 1 right, -1 left. */
  facing: 1 | -1;
  dashing: boolean;
  /** The way this dash goes. Only means something while dashing. */
  dashDir: 1 | -1;
  /** Time left in this dash, s. */
  dashLeft: number;
  /** Time left before the next dash may start, s. */
  cooldownLeft: number;
  dashesLeft: number;
}

export interface Input {
  /** The dash button went down at some point during this tick. */
  pressed: boolean;
  /** Direction held: -1, 0 or 1. */
  move: number;
  /** The height of the ground under the character this tick. */
  floor: number;
}

export function initialState(params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { x: 0, y: floor, vy: 0, grounded: true, facing: 1, dashing: false, dashDir: 1, dashLeft: 0, cooldownLeft: 0, dashesLeft: params.dashes };
}

export function phase(state: State): "ready" | "dashing" | "cooling" | "spent" {
  if (state.dashing) return "dashing";
  if (state.cooldownLeft > TIMER_EPSILON) return "cooling";
  return state.dashesLeft > 0 ? "ready" : "spent";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const facing: 1 | -1 = input.move > 0 ? 1 : input.move < 0 ? -1 : state.facing;
  const supported = state.grounded && input.floor >= state.y;
  // Whether a dash starts is decided from the state the tick began in.
  const starts = input.pressed && !state.dashing && state.cooldownLeft <= TIMER_EPSILON && state.dashesLeft > 0;

  let { dashing, dashDir, dashLeft, cooldownLeft, dashesLeft } = state;
  if (starts) {
    dashing = true;
    dashDir = facing;
    dashLeft = params.dashTime;
    dashesLeft -= 1;
  }

  let x = state.x;
  let y = state.y;
  let vy = state.vy;
  let grounded = state.grounded;

  if (dashing) {
    // Flat and fast. Only the time the dash has left is spent, so the distance never changes.
    const used = Math.min(dt, dashLeft);
    x += dashDir * params.dashSpeed * used;
    dashLeft -= used;
    vy = 0;
    // The floor can rise under the dash, or fall away: then the character hangs there until it ends.
    if (input.floor >= y) y = input.floor;
    grounded = input.floor >= y;
    if (dashLeft <= TIMER_EPSILON) {
      dashing = false;
      dashLeft = 0;
      cooldownLeft = params.cooldownTime;
    }
  } else {
    x += input.move * params.runSpeed * dt;
    cooldownLeft = Math.max(0, cooldownLeft - dt);
    if (supported) {
      y = input.floor;
      vy = 0;
      grounded = true;
    } else {
      const moved = y + vy * dt;
      if (vy <= 0 && moved <= input.floor) {
        y = input.floor;
        vy = 0;
        grounded = true;
      } else {
        y = moved;
        vy = Math.max(vy - params.gravity * dt, -params.maxFallSpeed);
        grounded = false;
      }
    }
  }

  // Standing on the ground gives every dash back, but never in the middle of one.
  if (grounded && !dashing) dashesLeft = params.dashes;
  return { x, y, vy, grounded, facing, dashing, dashDir, dashLeft, cooldownLeft, dashesLeft };
}
