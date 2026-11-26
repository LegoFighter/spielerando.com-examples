/* Pressure plates: floor plates that stay down while enough weight rests on them, and a target (a
   door, a bridge) that wants every plate down at once.

   The game tells the mechanic what lies on each plate as one number per plate, the weights added up
   (see loadOf). A plate goes down when its load reaches pressWeight, and comes back up only after the
   load has been gone for releaseDelay, so stepping across an edge does not make it flutter. The
   target opens when every plate is down, and shuts holdTime after that stopped being true.

   A plate is never saved as "pressed": it is worked out again from what lies on it at each step, so a
   loaded game cannot disagree with the floor. With no plates at all the target never opens, because
   "every plate is down" would otherwise be true of nothing. */

export interface Params {
  /** The load a plate needs to go down, in weight units (a player is 1). */
  pressWeight: number;
  /** Seconds a plate stays down after its load is gone. */
  releaseDelay: number;
  /** Seconds the target stays open after the plates stopped all being down. */
  holdTime: number;
}

export const DEFAULT_PARAMS: Params = { pressWeight: 1, releaseDelay: 0.3, holdTime: 1.5 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface Plate {
  pressed: boolean;
  /** Seconds the plate will stay down without any load. */
  releaseLeft: number;
}

export interface State {
  plates: Plate[];
  /** The target is open. */
  open: boolean;
  /** Seconds the target will stay open without every plate down. */
  holdLeft: number;
}

export interface Input {
  /** What lies on each plate, in weight units. A missing entry counts as nothing. */
  loads: number[];
}

export function initialState(_params: Params = DEFAULT_PARAMS, plateCount = 3): State {
  return { plates: Array.from({ length: plateCount }, () => ({ pressed: false, releaseLeft: 0 })), open: false, holdLeft: 0 };
}

/** The weights of everything on one plate, added up. Anything that is not a positive number is ignored. */
export function loadOf(weights: number[]): number {
  return weights.reduce((sum, w) => (w > 0 ? sum + w : sum), 0);
}

/** Every plate is down. False for a puzzle with no plates. */
export function allDown(state: State): boolean {
  return state.plates.length > 0 && state.plates.every((p) => p.pressed);
}

export type Phase = "idle" | "partial" | "open" | "grace";

/** Which state of the diagram in mechanic.json this is. */
export function phase(state: State): Phase {
  if (allDown(state)) return "open";
  if (state.open) return "grace";
  return state.plates.some((p) => p.pressed) ? "partial" : "idle";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const plates = state.plates.map((plate, i): Plate => {
    if ((input.loads[i] ?? 0) >= params.pressWeight) return { pressed: true, releaseLeft: params.releaseDelay };
    if (!plate.pressed) return { pressed: false, releaseLeft: 0 };
    const releaseLeft = Math.max(0, plate.releaseLeft - dt);
    return { pressed: releaseLeft > TIMER_EPSILON, releaseLeft };
  });
  const next: State = { plates, open: state.open, holdLeft: state.holdLeft };
  if (allDown(next)) {
    next.open = true;
    next.holdLeft = params.holdTime;
  } else if (state.open) {
    next.holdLeft = Math.max(0, state.holdLeft - dt);
    next.open = next.holdLeft > TIMER_EPSILON;
  }
  return next;
}
