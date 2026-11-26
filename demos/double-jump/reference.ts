/* Double jump: a press in mid-air jumps again, a fixed number of times per airtime. The air jump
   sets the speed rather than adding to it, so it gives the same lift rising or falling, and a burst
   of presses cannot stack into a launch. */

import { type Body, integrate, isSupported } from "../variable-jump-height/reference.ts";

export interface Params {
  /** Jumps allowed in the air before the body must land. */
  airJumps: number;
  /** Take-off speed from the ground, units/s. */
  jumpSpeed: number;
  /** Speed an air jump sets, units/s. */
  airJumpSpeed: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { airJumps: 1, jumpSpeed: 12, airJumpSpeed: 10, gravity: 32, maxFallSpeed: 20 };

export interface State extends Body {
  /** Air jumps still available. */
  airJumpsLeft: number;
}

export interface Input {
  pressed: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export function initialState(params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, airJumpsLeft: params.airJumps };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const supported = isSupported(state.grounded, state.y, input.floor);
  const groundJump = input.pressed && supported;
  const airJump = input.pressed && !supported && state.airJumpsLeft > 0;
  if (supported && !groundJump) return { y: input.floor, vy: 0, grounded: true, airJumpsLeft: params.airJumps };
  const vy = groundJump ? params.jumpSpeed : airJump ? params.airJumpSpeed : state.vy;
  const body = integrate(state.y, vy, input.floor, params, dt);
  const airJumpsLeft = body.grounded ? params.airJumps : groundJump ? params.airJumps : state.airJumpsLeft - (airJump ? 1 : 0);
  return { ...body, airJumpsLeft };
}
