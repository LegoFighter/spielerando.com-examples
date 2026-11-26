/* Coyote time: a jump still works for a moment after the body has walked off a ledge. Players judge
   the edge by eye and press a little late; without this the press does nothing and the game feels
   as if it ate the input.

   The window fills only on the ground, a landing included, and a jump closes it, so one airtime
   never holds two take-offs. */

import { type Body, integrate, isSupported } from "../variable-jump-height/reference.ts";

export interface Params {
  /** How long after leaving the ground a jump still works, s. */
  coyoteTime: number;
  /** Take-off speed, units/s. */
  jumpSpeed: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { coyoteTime: 0.09, jumpSpeed: 12, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export interface State extends Body {
  /** Time left in the window, s. */
  coyoteLeft: number;
}

export interface Input {
  pressed: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export function initialState(params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, coyoteLeft: params.coyoteTime };
}

export function coyoteOpen(coyoteLeft: number): boolean {
  return coyoteLeft > TIMER_EPSILON;
}

/** The window after this tick: full on the ground, closed by a jump, running down in the air.
    `onGround` is where the body ended the tick, so a landing fills it at once: a body that touches
    down and runs straight off an edge still has its moment. */
export function nextCoyote(coyoteLeft: number, onGround: boolean, fire: boolean, params: Pick<Params, "coyoteTime">, dt: number): number {
  if (onGround) return params.coyoteTime;
  return fire ? 0 : Math.max(0, coyoteLeft - dt);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const supported = isSupported(state.grounded, state.y, input.floor);
  const fire = input.pressed && (supported || coyoteOpen(state.coyoteLeft));
  const body = supported && !fire ? { y: input.floor, vy: 0, grounded: true } : integrate(state.y, fire ? params.jumpSpeed : state.vy, input.floor, params, dt);
  return { ...body, coyoteLeft: nextCoyote(state.coyoteLeft, body.grounded, fire, params, dt) };
}
