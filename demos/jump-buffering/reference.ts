/* Jump buffering: a press made shortly before landing is kept, and fires on the tick the body can
   jump. Here it runs together with coyote time and the variable-height cut, because alone it is a
   timer, and the interesting part is the order of the three.

   `CutRule` is the one thing that differs between the three orderings below:

     edge-before-jump   cut on the release event, then decide the jump. The naive ordering.
     edge-after-jump    decide the jump, then cut on the release event. The obvious reordering.
     level-after-jump   decide the jump, then cut while the button is up. What `step` uses.

   A buffered jump can fire on a tick when the button has been up for a while. No release event
   will ever come for that jump, so both edge rules let a short press rise the full arc. */

import { TIMER_EPSILON, coyoteOpen, nextCoyote } from "../coyote-time/reference.ts";
import { type Body, cutRise, integrate, isSupported } from "../variable-jump-height/reference.ts";

export interface Params {
  /** How long a press is kept, s. */
  bufferTime: number;
  /** How long after leaving the ground a jump still works, s. */
  coyoteTime: number;
  /** Take-off speed, units/s. */
  jumpSpeed: number;
  /** The fastest a jump may rise once the button is up, units/s. */
  cutSpeed: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { bufferTime: 0.12, coyoteTime: 0.09, jumpSpeed: 12, cutSpeed: 4, gravity: 32, maxFallSpeed: 20 };

export type CutRule = "edge-before-jump" | "edge-after-jump" | "level-after-jump";

export interface State extends Body {
  jumping: boolean;
  /** Time left in the coyote window, s. */
  coyoteLeft: number;
  /** Time left on the kept press, s. */
  bufferLeft: number;
}

export interface Input {
  /** The button went down at some point during this tick. */
  pressed: boolean;
  /** The button went up at some point during this tick. Only the edge rules read it. */
  released?: boolean;
  /** The button's level at the end of this tick. */
  held: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export function initialState(params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, jumping: false, coyoteLeft: params.coyoteTime, bufferLeft: 0 };
}

/** One tick under a given rule. Everything but the cut is the same for all three. */
export function stepWith(rule: CutRule, state: State, input: Input, params: Params, dt: number): State {
  const released = input.released === true;
  const supported = isSupported(state.grounded, state.y, input.floor);
  const wants = input.pressed || state.bufferLeft > TIMER_EPSILON;
  const fire = wants && (supported || coyoteOpen(state.coyoteLeft));
  const jumping = fire || state.jumping;

  let vy: number;
  if (rule === "edge-before-jump") {
    vy = fire ? params.jumpSpeed : cutRise(state.vy, released && state.jumping, false, params);
  } else {
    const speed = fire ? params.jumpSpeed : state.vy;
    vy = rule === "edge-after-jump" ? cutRise(speed, released && jumping, false, params) : cutRise(speed, jumping, input.held, params);
  }

  const bufferLeft = fire ? 0 : input.pressed ? params.bufferTime : Math.max(0, state.bufferLeft - dt);
  const body = supported && !fire ? { y: input.floor, vy: 0, grounded: true } : integrate(state.y, vy, input.floor, params, dt);
  return { ...body, jumping: jumping && !body.grounded, coyoteLeft: nextCoyote(state.coyoteLeft, body.grounded, fire, params, dt), bufferLeft };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  return stepWith("level-after-jump", state, input, params, dt);
}
