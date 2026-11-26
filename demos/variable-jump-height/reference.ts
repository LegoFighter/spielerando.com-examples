/* Variable-height jump: a tap gives a short hop, a held button the full arc. The rise is limited
   to `cutSpeed` for as long as the jump is rising and the button is up.

   The cut reads the button's level, not its release event, and it runs after the jump decision.
   Both matter once a jump can fire on a tick when the button is already up, which is what buffering
   does: see ../jump-buffering/.

   `integrate` is the plain vertical body the movement mechanics share. Up is positive, y is the
   height, and the ground is whatever height `floor` says it is this tick. */

export interface Params {
  /** Take-off speed, units/s. */
  jumpSpeed: number;
  /** The fastest a jump may rise once the button is up, units/s. */
  cutSpeed: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { jumpSpeed: 12, cutSpeed: 4, gravity: 32, maxFallSpeed: 20 };

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  /** In the air because of a jump, so a rise may be cut. A launch from outside is not. */
  jumping: boolean;
}

export interface Input {
  /** The button went down at some point during this tick. */
  pressed: boolean;
  /** The button's level at the end of this tick. */
  held: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export function initialState(_params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, jumping: false };
}

/** Limits a rising jump to the cut speed while the button is up. Only ever lowers a speed. */
export function cutRise(vy: number, jumping: boolean, held: boolean, params: Pick<Params, "cutSpeed">): number {
  return jumping && !held && vy > params.cutSpeed ? params.cutSpeed : vy;
}

export interface Body {
  y: number;
  vy: number;
  grounded: boolean;
}

/** One tick of a free body: move, then land or take gravity. */
export function integrate(y: number, vy: number, floor: number, params: Pick<Params, "gravity" | "maxFallSpeed">, dt: number): Body {
  const moved = y + vy * dt;
  if (vy <= 0 && moved <= floor) return { y: floor, vy: 0, grounded: true };
  return { y: moved, vy: Math.max(vy - params.gravity * dt, -params.maxFallSpeed), grounded: false };
}

/** Whether the body stands on the ground this tick. */
export function isSupported(grounded: boolean, y: number, floor: number): boolean {
  return grounded && floor >= y;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const supported = isSupported(state.grounded, state.y, input.floor);
  const fire = input.pressed && supported;
  if (supported && !fire) return { y: input.floor, vy: 0, grounded: true, jumping: false };
  const jumping = fire || state.jumping;
  const vy = cutRise(fire ? params.jumpSpeed : state.vy, jumping, input.held, params);
  const body = integrate(state.y, vy, input.floor, params, dt);
  return { ...body, jumping: jumping && !body.grounded };
}
