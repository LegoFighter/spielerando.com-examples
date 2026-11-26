/* Wall jump: a press while touching a wall in the air kicks the body up and away from the wall. For a
   short lock time the sideways speed is fixed, so holding toward the wall cannot cancel the kick,
   and a second kick cannot start. A grace time lets a press just after leaving the wall still count.

   The kick sets the speeds, it never adds to them. `phase` names the state the body is in for the
   model in mechanic.json.

   Up is positive, y is the height, the ground is whatever height `floor` says it is this tick.
   Sideways, -1 is left and +1 is right. `vx` is the sideways speed the game should ask its world
   for; the world decides how far the body really gets. */

export interface Params {
  /** Upward speed of a jump, from the ground and off a wall, units/s. */
  jumpSpeed: number;
  /** Sideways speed of the kick, away from the wall, units/s. */
  kickSpeed: number;
  /** How long the kick's sideways speed is fixed, s. */
  lockTime: number;
  /** How long after leaving a wall a press still kicks off it, s. */
  graceTime: number;
  /** Sideways speed of normal control, units/s. */
  runSpeed: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { jumpSpeed: 12, kickSpeed: 8, lockTime: 0.18, graceTime: 0.1, runSpeed: 7, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  /** Sideways speed asked of the world, units/s. */
  vx: number;
  grounded: boolean;
  /** A wall touched the body in the air at the end of the last tick. */
  touching: boolean;
  /** Which side the last wall was on: -1, 1, or 0 if there was none. */
  wallSide: -1 | 0 | 1;
  /** Time left in which a press still kicks off the last wall, s. */
  graceLeft: number;
  /** Time left in which the kick's sideways speed is fixed, s. */
  lockLeft: number;
}

export interface Input {
  /** The jump button went down during this tick. */
  pressed: boolean;
  /** Which side a wall touches the body on this tick: -1 left, 1 right, 0 none. */
  wall: -1 | 0 | 1;
  /** What the player asks for sideways: -1 left, 1 right, 0 nothing. */
  move: -1 | 0 | 1;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export type Phase = "ground" | "air" | "wall" | "kicked";

export function initialState(_params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, vx: 0, grounded: true, touching: false, wallSide: 0, graceLeft: 0, lockLeft: 0 };
}

export function phase(state: State): Phase {
  if (state.grounded) return "ground";
  if (state.lockLeft > TIMER_EPSILON) return "kicked";
  return state.touching ? "wall" : "air";
}

function onTheGround(floor: number, move: number, params: Params): State {
  return { y: floor, vy: 0, vx: move * params.runSpeed, grounded: true, touching: false, wallSide: 0, graceLeft: 0, lockLeft: 0 };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const supported = state.grounded && input.floor >= state.y;
  if (supported && !input.pressed) return onTheGround(input.floor, input.move, params);

  // A wall beside a body on the ground is no wall for this mechanic: a press there is a plain jump.
  // The tick a body steps off an edge does not count either: it was on the ground when the tick began.
  const airborne = !state.grounded;
  const touching = airborne && input.wall !== 0;
  const wallSide = touching ? input.wall : supported ? 0 : state.wallSide;
  const graceLeft = touching ? params.graceTime : Math.max(0, state.graceLeft - dt);
  const lockLeft = supported ? 0 : Math.max(0, state.lockLeft - dt);
  const locked = lockLeft > TIMER_EPSILON;

  const groundJump = input.pressed && supported;
  // The lock also blocks a second kick, so the same wall cannot be climbed by pressing fast.
  const kick = input.pressed && airborne && !locked && wallSide !== 0 && (touching || graceLeft > TIMER_EPSILON);

  const vy = groundJump ? params.jumpSpeed : kick ? params.jumpSpeed : state.vy;
  const vx = kick ? -wallSide * params.kickSpeed : locked ? state.vx : input.move * params.runSpeed;

  const moved = state.y + vy * dt;
  if (vy <= 0 && moved <= input.floor) return onTheGround(input.floor, input.move, params);
  return {
    y: moved,
    vy: Math.max(vy - params.gravity * dt, -params.maxFallSpeed),
    vx,
    grounded: false,
    touching,
    wallSide,
    graceLeft: kick ? 0 : graceLeft,
    lockLeft: kick ? params.lockTime : lockLeft,
  };
}
