/* Charge jump: hold the jump button to build up power, let go to jump. A quick tap gives the small
   jump, a full hold gives the big one, and nothing in between is a surprise.

   The charge counts seconds, not ticks, and stops at full. It only builds on the ground: leaving
   the ground, a cancel or a launch throws it away, and a button that was already down when the
   character landed never starts a new charge. Only a fresh press does.

   Up is positive, y is the height, and the ground is whatever height `floor` says it is this tick.
   `phase` names where the character is in the charge, for the model in mechanic.json. */

export interface Params {
  /** Take-off speed of a quick tap, units/s. */
  minJumpSpeed: number;
  /** Take-off speed of a full charge, units/s. */
  maxJumpSpeed: number;
  /** How long the button must be held for a full charge, s. */
  chargeTime: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { minJumpSpeed: 6, maxJumpSpeed: 16, chargeTime: 0.6, gravity: 32, maxFallSpeed: 20 };

/** Summing dt leaves rounding error: a charge this close to full counts as full. */
export const CHARGE_EPSILON = 1e-9;

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  /** A charge is building. */
  charging: boolean;
  /** Seconds the button has been held for this charge, never more than chargeTime. */
  charge: number;
  /** The charge has reached chargeTime. */
  full: boolean;
}

export interface Input {
  /** The button went down at some point during this tick. */
  pressed: boolean;
  /** The button's level at the end of this tick. */
  held: boolean;
  /** The game drops the charge: focus lost, the character was hit. */
  cancel: boolean;
  /** The height of the ground under the body this tick. */
  floor: number;
}

export function initialState(_params: Params = DEFAULT_PARAMS, floor = 0): State {
  return { y: floor, vy: 0, grounded: true, charging: false, charge: 0, full: false };
}

/** The speed a charge of `charge` seconds launches with: the tap speed at nothing, the full speed
    at chargeTime, and a straight line between. Anything past full counts as full. */
export function launchSpeed(charge: number, params: Pick<Params, "minJumpSpeed" | "maxJumpSpeed" | "chargeTime">): number {
  const share = Math.min(Math.max(charge / params.chargeTime, 0), 1);
  return params.minJumpSpeed + (params.maxJumpSpeed - params.minJumpSpeed) * share;
}

/** Where the character is in the charge. These are the states of the model in mechanic.json. */
export function phase(state: State): "ready" | "charging" | "full" | "air" {
  if (!state.grounded) return "air";
  if (!state.charging) return "ready";
  return state.full ? "full" : "charging";
}

/** One tick of a free body: move, then land or take gravity. */
function integrate(y: number, vy: number, floor: number, params: Pick<Params, "gravity" | "maxFallSpeed">, dt: number) {
  const moved = y + vy * dt;
  if (vy <= 0 && moved <= floor) return { y: floor, vy: 0, grounded: true };
  return { y: moved, vy: Math.max(vy - params.gravity * dt, -params.maxFallSpeed), grounded: false };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const none = { charging: false, charge: 0, full: false };
  const supported = state.grounded && input.floor >= state.y;
  // In the air nothing builds and a press does nothing. The charge is gone.
  if (!supported) return { ...integrate(state.y, state.vy, input.floor, params, dt), ...none };

  const stand = { y: input.floor, vy: 0, grounded: true };
  const launch = (speed: number): State => ({ ...integrate(input.floor, speed, input.floor, params, dt), ...none });
  if (input.cancel) return { ...stand, ...none };

  if (!state.charging) {
    if (!input.pressed) return { ...stand, ...none };
    // Pressed and let go inside one tick: a tap.
    if (!input.held) return launch(params.minJumpSpeed);
    return { ...stand, charging: true, charge: 0, full: false };
  }
  if (input.held) {
    // 12 ticks of 1/60 s add up to a hair under 0.2 s: so close to full is full, not one tick late.
    const added = state.charge + dt;
    const charge = added >= params.chargeTime - CHARGE_EPSILON ? params.chargeTime : added;
    return { ...stand, charging: true, charge, full: charge >= params.chargeTime };
  }
  return launch(launchSpeed(state.charge, params));
}
