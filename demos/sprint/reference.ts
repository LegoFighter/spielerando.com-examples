/* Sprint: holding a button while moving makes the character run faster than it walks. The speed
   builds up and fades by set rates instead of jumping, the button alone does nothing without a
   direction, and a wall, a tired body (`canSprint` is false) or a turn-around ends it. In the air the
   speed is kept and nothing changes.

   The faster speed is a multiple of the walking speed, so it can never be slower than walking.
   Whether the character may sprint at all (a stamina meter, a cutscene) comes in as `canSprint`. */

export interface Params {
  /** Walking speed, units/s. */
  walkSpeed: number;
  /** The sprint speed as a multiple of the walking speed. Above 1: a sprint slower than a walk would be no sprint. */
  sprintBoost: number;
  /** How fast speed builds up toward what the player asks for, units/s². */
  accel: number;
  /** How fast speed falls when the player lets go, turns or slows down, units/s². */
  decel: number;
}

export const DEFAULT_PARAMS: Params = { walkSpeed: 4, sprintBoost: 1.75, accel: 24, decel: 30 };

export type Phase = "still" | "walk" | "sprint" | "slowing";

/** Summing dt leaves rounding error: speeds closer than this count as equal. */
const EPSILON = 1e-9;

export interface State {
  phase: Phase;
  x: number;
  /** Speed along the ground, signed. */
  vx: number;
}

export interface Input {
  /** -1, 0 or 1: the way the player pushes. */
  dir: number;
  /** The sprint button is held. */
  sprintHeld: boolean;
  /** The game allows sprinting right now. */
  canSprint: boolean;
  /** The feet are on the ground. */
  grounded: boolean;
  /** The player pushes into a wall. */
  blocked: boolean;
}

export function initialState(_params: Params = DEFAULT_PARAMS, x = 0): State {
  return { phase: "still", x, vx: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The speed of a full sprint. */
export function sprintSpeed(params: Params): number {
  return params.walkSpeed * params.sprintBoost;
}

function moveToward(value: number, target: number, delta: number): number {
  return value < target ? Math.min(value + delta, target) : Math.max(value - delta, target);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  // A wall stops the character dead, and the sprint with it, so nothing keeps draining against it.
  if (input.blocked) return { phase: "still", x: state.x, vx: 0 };
  // In the air the speed carries on unchanged, and a sprint cannot be started or ended there.
  if (!input.grounded) return { ...state, x: state.x + state.vx * dt };

  const dir = Math.sign(input.dir);
  // The button alone does nothing: it counts only together with a direction.
  const sprinting = dir !== 0 && input.sprintHeld && input.canSprint;
  const target = dir * (sprinting ? sprintSpeed(params) : params.walkSpeed);
  // Letting go, turning around and slowing down all use the braking rate. A turn passes through standing still.
  const braking = dir === 0 || state.vx * dir < 0 || Math.abs(target) < Math.abs(state.vx);
  const vx = moveToward(state.vx, target, (braking ? params.decel : params.accel) * dt);

  const next: Phase = sprinting ? "sprint" : vx === 0 ? "still" : Math.abs(vx) > params.walkSpeed + EPSILON ? "slowing" : "walk";
  return { phase: next, x: state.x + vx * dt, vx };
}
