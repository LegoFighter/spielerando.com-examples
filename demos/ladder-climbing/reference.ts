/* Ladder climbing: pressing up or down next to a ladder grabs it. While on it, gravity is off, the
   character slides sideways onto the ladder's middle and moves up and down at a steady speed. It
   steps off at either end, and a jump pushes it away from the ladder with a short wait before it can
   grab again.

   The body belongs to the game. Each tick the game passes in where the body is (`x`, `y`) and the
   ladder under it, and gets back where to put it. Time and input come in as values. */

export interface Ladder {
  /** The horizontal middle of the ladder. */
  x: number;
  /** The height of the lowest rung, where the character steps onto the ground. */
  bottom: number;
  /** The height of the top, where the character steps onto the platform. */
  top: number;
}

export interface Params {
  /** Climbing speed, units/s. */
  climbSpeed: number;
  /** How fast the character slides onto the ladder's middle, units/s. */
  snapSpeed: number;
  /** Sideways speed given by a jump off the ladder, units/s. */
  jumpOffSpeed: number;
  /** Upward speed given by a jump off the ladder, units/s. */
  jumpOffUp: number;
  /** Wait after a jump off before the ladder can be grabbed again, s. */
  regrabLock: number;
}

export const DEFAULT_PARAMS: Params = { climbSpeed: 3, snapSpeed: 10, jumpOffSpeed: 5, jumpOffUp: 4, regrabLock: 0.25 };

export type Phase = "free" | "hanging" | "climbing" | "leaping";

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const EPSILON = 1e-9;

export interface State {
  phase: Phase;
  /** Where to put the body. */
  x: number;
  y: number;
  /** Time left before the ladder can be grabbed again, s. */
  lockLeft: number;
  /** The speed to give the body on the tick it jumps off; 0 on every other tick. */
  launchVx: number;
  launchVy: number;
}

export interface Input {
  /** Where the body is now. */
  x: number;
  y: number;
  /** The ladder the body touches, or null. */
  ladder: Ladder | null;
  /** Up is 1, down is -1. */
  axis: number;
  /** Left is -1, right is 1. */
  dir: number;
  /** The jump button was pressed this tick. */
  jump: boolean;
}

export function initialState(_params: Params = DEFAULT_PARAMS, x = 0, y = 0): State {
  return { phase: "free", x, y, lockLeft: 0, launchVx: 0, launchVy: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

function moveToward(value: number, target: number, delta: number): number {
  return value < target ? Math.min(value + delta, target) : Math.max(value - delta, target);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const axis = Math.sign(input.axis);
  const lockLeft = Math.max(0, state.lockLeft - dt);
  const free: State = { phase: "free", x: input.x, y: input.y, lockLeft, launchVx: 0, launchVy: 0 };
  const { ladder } = input;

  if (state.phase === "leaping") {
    // Away from the ladder for a moment, so the same press cannot catch it again.
    return lockLeft > EPSILON ? { ...free, phase: "leaping" } : free;
  }

  if (state.phase === "free") {
    // Touching a ladder is not enough: the player has to press up or down, and the move has to stay on it.
    const canGrab = ladder !== null && axis !== 0 && (axis > 0 ? input.y < ladder.top : input.y > ladder.bottom);
    if (!canGrab) return free;
  } else {
    // Hanging or climbing.
    if (ladder === null) return free;
    if (input.jump) {
      return { phase: "leaping", x: input.x, y: input.y, lockLeft: params.regrabLock, launchVx: Math.sign(input.dir) * params.jumpOffSpeed, launchVy: params.jumpOffUp };
    }
  }

  // Here the character is on the ladder (or grabs it this tick).
  const onLadder = ladder as Ladder;
  const x = moveToward(input.x, onLadder.x, params.snapSpeed * dt);
  // The body may touch the ladder with its feet past an end; on the ladder it is held between them.
  const from = Math.min(Math.max(input.y, onLadder.bottom), onLadder.top);
  if (axis === 0) return { phase: "hanging", x, y: from, lockLeft, launchVx: 0, launchVy: 0 };
  const y = from + axis * params.climbSpeed * dt;
  // Past an end, the character steps off onto the ground or the platform and stands right at the end.
  if (axis > 0 && y >= onLadder.top) return { ...free, y: onLadder.top };
  if (axis < 0 && y <= onLadder.bottom) return { ...free, y: onLadder.bottom };
  return { phase: "climbing", x, y, lockLeft, launchVx: 0, launchVy: 0 };
}
