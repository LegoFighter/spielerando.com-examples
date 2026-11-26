/* Glide: a fresh press in the air, while falling, starts a slow fall that lasts as long as the button
   is held and the glide time lasts. The glide only ever slows a fall. It never lifts the body.

   - A glide needs a fresh press. Holding the button from the jump that left the ground does not start
     one, or every jump would turn into a glide at the top.
   - It eases the fall down to the glide speed instead of snapping to it, so a fast fall does not hit
     an invisible wall.
   - Only time spent gliding uses up the glide time. Letting go keeps what is left. Standing on the
     ground at all fills it up again.

   `phase` names the state the body is in for the model in mechanic.json. Up is positive, y is the
   height, the ground is whatever height `floor` says it is this tick. */

export interface Params {
  /** The fall speed a glide settles at, units/s. */
  glideFall: number;
  /** How fast a faster fall is eased down to the glide speed, units/s². */
  brake: number;
  /** How long one airtime may be spent gliding, s. */
  glideTime: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall when not gliding, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { glideFall: 3, brake: 90, glideTime: 2.5, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  gliding: boolean;
  /** Glide time still to spend in this airtime, s. */
  glideLeft: number;
}

export interface Input {
  /** The button went down during this tick. */
  pressed: boolean;
  /** The button is down at the end of this tick. */
  held: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export type Phase = "ground" | "air" | "glide" | "spent";

export function initialState(params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, gliding: false, glideLeft: params.glideTime };
}

export function phase(state: State): Phase {
  if (state.grounded) return "ground";
  if (state.gliding) return "glide";
  return state.glideLeft > TIMER_EPSILON ? "air" : "spent";
}

function standing(floor: number, params: Params): State {
  return { y: floor, vy: 0, grounded: true, gliding: false, glideLeft: params.glideTime };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.grounded && input.floor >= state.y) return standing(input.floor, params);

  // A glide starts on a fresh press while falling, and goes on while the button is held. The tick a
  // body steps off an edge is not in the air yet, so a press on it does not start one.
  const wants = state.gliding ? input.held : !state.grounded && input.pressed && input.held;
  const gliding = wants && state.vy <= 0 && state.glideLeft > TIMER_EPSILON;
  // Only a tick spent gliding uses the time up. The tick that runs it out is the last glide tick.
  const glideLeft = gliding ? Math.max(0, state.glideLeft - dt) : state.glideLeft;

  const moved = state.y + state.vy * dt;
  if (state.vy <= 0 && moved <= input.floor) return standing(input.floor, params);

  let vy: number;
  if (!gliding) vy = Math.max(state.vy - params.gravity * dt, -params.maxFallSpeed);
  // Too fast: ease down to the glide speed and no further. Slower: gravity, up to the glide speed.
  else if (state.vy < -params.glideFall) vy = Math.min(state.vy + params.brake * dt, -params.glideFall);
  else vy = Math.max(state.vy - params.gravity * dt, -params.glideFall);
  return { y: moved, vy, grounded: false, gliding: gliding && glideLeft > TIMER_EPSILON, glideLeft };
}
