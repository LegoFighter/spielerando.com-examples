/* Doors, keys and switches: one door that opens by hand, with a key, or by a lever.

   A door swings between closed (0) and open (1) over openTime. By hand: a press opens it and it
   closes again after holdOpen seconds, or at once on a second press once it is fully open. A lever is
   a latch: while it is on the door stays open, whatever the lock says. A locked door needs keys, and
   a key turns only when the door is pressed. Something standing in the doorway stops the door from
   closing and makes a closing door swing back.

   Time comes in as dt, everything the player does as an input. Nothing here is random. */

export interface Params {
  /** Seconds a full swing takes, closed to open or back. */
  openTime: number;
  /** Seconds a door opened by hand stays open once it is fully open. */
  holdOpen: number;
  /** Keys a lock takes when it opens. Zero means the key is kept. The lock still needs one key. */
  keyCost: number;
}

export const DEFAULT_PARAMS: Params = { openTime: 0.6, holdOpen: 4, keyCost: 1 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export type Event = "none" | "unlocked" | "rattled";

export interface State {
  locked: boolean;
  /** 0 is closed, 1 is fully open. */
  openness: number;
  /** Seconds the door will stay open once fully open, after a press by hand. */
  holdLeft: number;
  /** The lever. While it is on the door is held open. */
  powered: boolean;
  keys: number;
  /** Which way the door moved in the last step: 1 opening, -1 closing, 0 still. */
  moving: -1 | 0 | 1;
  /** What the last step did that the player should notice. */
  event: Event;
}

export interface Input {
  /** The player presses the door. */
  use: boolean;
  /** The lever is flipped. */
  flip: boolean;
  /** A key is picked up. */
  pickup: boolean;
  /** Someone or something stands in the doorway. */
  blocked: boolean;
}

export const NOTHING: Input = { use: false, flip: false, pickup: false, blocked: false };

export function initialState(_params: Params = DEFAULT_PARAMS, locked = false, keys = 0): State {
  return { locked, openness: 0, holdLeft: 0, powered: false, keys, moving: 0, event: "none" };
}

/** Keys a lock asks the player to carry: at least one, even when it keeps the key. */
export function keysNeeded(params: Params): number {
  return Math.max(1, params.keyCost);
}

export type Phase = "locked" | "closed" | "opening" | "open" | "closing";

/** Which state of the diagram in mechanic.json this is. */
export function phase(state: State): Phase {
  if (state.openness >= 1) return "open";
  if (state.openness <= 0) return state.locked ? "locked" : "closed";
  return state.moving > 0 ? "opening" : "closing";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { locked, holdLeft, powered, keys } = state;
  let event: Event = "none";

  if (input.pickup) keys += 1;
  if (input.flip) powered = !powered;

  if (input.use) {
    if (locked) {
      if (keys >= keysNeeded(params)) {
        keys -= params.keyCost;
        locked = false;
        holdLeft = params.holdOpen;
        event = "unlocked";
      } else {
        event = "rattled";
      }
    } else if (!powered) {
      if (holdLeft <= TIMER_EPSILON) holdLeft = params.holdOpen;
      else if (state.openness >= 1) holdLeft = 0; // a press on a fully open door closes it
      // a press while it is still swinging open is ignored, so a double press cannot undo itself
    }
  } else if (state.openness >= 1 && !powered && !input.blocked) {
    holdLeft = Math.max(0, holdLeft - dt);
  }

  const wanted = powered || holdLeft > TIMER_EPSILON;
  // Something in the doorway stops the door from closing, and a door already closing swings back.
  const up = wanted || (input.blocked && state.openness > 0);
  const openness = Math.min(1, Math.max(0, state.openness + (up ? dt : -dt) / params.openTime));
  const moving = openness > state.openness ? 1 : openness < state.openness ? -1 : 0;

  return { locked, openness, holdLeft, powered, keys, moving, event };
}
