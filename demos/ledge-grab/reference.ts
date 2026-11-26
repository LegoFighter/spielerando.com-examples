/* Ledge grab: a falling body whose hands pass the top corner of a ledge catches it and hangs there.
   From the hang the player climbs up onto the ledge or lets go and drops.

   Three things decide whether a grab is good:
   - It looks at the whole stretch the hands travelled this tick, not just where they ended up, so a
     fast fall cannot skip over the grab zone.
   - Only a body that is falling or has stopped rising can grab. A jump that passes a ledge on the way
     up is left alone.
   - After letting go there is a short wait before the next grab, or the hands would catch the same
     ledge again at once.

   When a climb ends the body stands on top of the ledge. The game must from then on report that
   height as the floor, or the body would fall off again on the next tick.

   `phase` names the state the body is in for the model in mechanic.json. Up is positive, y is the
   height of the feet, the ground is whatever height `floor` says it is this tick. */

export interface Params {
  /** Distance from the feet to the hands, units. */
  handHeight: number;
  /** How far below the top corner the hands may be and still catch it, units. */
  reach: number;
  /** How long the climb up onto the ledge takes, s. */
  climbTime: number;
  /** How long after letting go the hands ignore ledges, s. */
  regrabTime: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { handHeight: 1.6, reach: 0.6, climbTime: 0.45, regrabTime: 0.3, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  /** The height of the ledge being held or climbed, or null when the hands hold nothing. */
  anchor: number | null;
  /** Time left in the climb, s. Zero while hanging. */
  climbLeft: number;
  /** Time left in which ledges are ignored, s. */
  regrabLeft: number;
}

export interface Input {
  /** The player asks to climb up. */
  up: boolean;
  /** The player asks to let go. */
  down: boolean;
  /** The height of the top corner of a ledge beside the hands this tick, or null if there is none. */
  ledge: number | null;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export type Phase = "ground" | "air" | "hang" | "climb";

export function initialState(_params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, anchor: null, climbLeft: 0, regrabLeft: 0 };
}

export function phase(state: State): Phase {
  if (state.anchor !== null) return state.climbLeft > TIMER_EPSILON ? "climb" : "hang";
  return state.grounded ? "ground" : "air";
}

/** Whether hands that moved from `from` to `to` in one tick crossed the grab zone just below `top`. */
export function crossesGrabZone(from: number, to: number, top: number, reach: number): boolean {
  return to <= top && from >= top - reach;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.anchor !== null) {
    if (state.climbLeft > TIMER_EPSILON) {
      const left = state.climbLeft - dt;
      if (left <= TIMER_EPSILON) return { y: state.anchor, vy: 0, grounded: true, anchor: null, climbLeft: 0, regrabLeft: 0 };
      return { ...state, y: state.anchor - params.handHeight * (left / params.climbTime), climbLeft: left };
    }
    // Hanging. Climbing wins when both are asked; a ledge that has gone lets go by itself.
    if (input.up && input.ledge !== null) return { ...state, climbLeft: params.climbTime };
    if (input.ledge === null || input.down) return { y: state.y, vy: 0, grounded: false, anchor: null, climbLeft: 0, regrabLeft: params.regrabTime };
    return { ...state, y: state.anchor - params.handHeight };
  }

  if (state.grounded && input.floor >= state.y) return { y: input.floor, vy: 0, grounded: true, anchor: null, climbLeft: 0, regrabLeft: 0 };

  const regrabLeft = Math.max(0, state.regrabLeft - dt);
  const moved = state.y + state.vy * dt;
  if (state.vy <= 0 && moved <= input.floor) return { y: input.floor, vy: 0, grounded: true, anchor: null, climbLeft: 0, regrabLeft: 0 };

  // Landing came first above: a body that reaches the ground does not also grab.
  if (state.vy <= 0 && regrabLeft <= TIMER_EPSILON && input.ledge !== null && crossesGrabZone(state.y + params.handHeight, moved + params.handHeight, input.ledge, params.reach)) {
    return { y: input.ledge - params.handHeight, vy: 0, grounded: false, anchor: input.ledge, climbLeft: 0, regrabLeft: 0 };
  }
  return { y: moved, vy: Math.max(state.vy - params.gravity * dt, -params.maxFallSpeed), grounded: false, anchor: null, climbLeft: 0, regrabLeft };
}
