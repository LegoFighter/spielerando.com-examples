/* Vehicle drift: a vehicle that slides. The body points one way and travels another, and the gap
   between the two is the slide. Every tick the speed is split into the part along the nose and the
   part across it. Grip kills the part across at a rate, and a drift is only a much lower grip
   while the handbrake is held. Grip is a value that moves, not a switch, so entering and leaving a
   drift is smooth.

   The drift has three modes: gripping, drifting and regaining grip. Regaining always lasts at
   least one tick, so a drift never jumps straight back to gripping. The mode is read from the state
   at the start of the tick, so one tick makes at most one change.

   Flat, seen from above: x and y on the ground, heading in radians. */

export interface Params {
  /** The fastest the vehicle goes in any direction, units/s. */
  maxSpeed: number;
  /** Push forward at full throttle, units/s². */
  accel: number;
  /** How fast the forward speed fades with no throttle, per second. */
  drag: number;
  /** Turning speed at full steering, radians/s. */
  turnRate: number;
  /** Multiplier on turning while drifting. */
  driftTurnBoost: number;
  /** How fast sideways speed dies while gripping, per second. */
  gripNormal: number;
  /** The same while drifting. Lower means a longer slide. */
  gripDrift: number;
  /** How fast the grip value moves towards its goal, per second squared. */
  gripChange: number;
  /** The speed needed to start a drift, units/s. */
  driftStartSpeed: number;
  /** A drift ends below this speed, units/s. Never counted above the start speed. */
  driftEndSpeed: number;
}

export const DEFAULT_PARAMS: Params = {
  maxSpeed: 22,
  accel: 20,
  drag: 0.8,
  turnRate: 2.4,
  driftTurnBoost: 1.4,
  gripNormal: 12,
  gripDrift: 1.6,
  gripChange: 100,
  driftStartSpeed: 8,
  driftEndSpeed: 4,
};

/** Steering gets its full strength at this forward speed and fades to nothing at a standstill, so a
    stopped vehicle cannot spin on the spot, units/s. */
export const STEER_FULL_SPEED = 2;

export type Phase = "grip" | "drift" | "regain";

export interface State {
  x: number;
  y: number;
  /** Where the nose points, radians. */
  heading: number;
  vx: number;
  vy: number;
  /** The grip in force now, per second. Moves towards its goal. */
  grip: number;
  mode: Phase;
}

export interface Input {
  /** -1 (reverse) to 1 (full forward). */
  throttle: number;
  /** -1 to 1, positive turns towards positive heading. */
  steer: number;
  handbrake: boolean;
}

export function phase(state: State): Phase {
  return state.mode;
}

export function initialState(params: Params = DEFAULT_PARAMS, x = 0, y = 0, heading = 0): State {
  return { x, y, heading, vx: 0, vy: 0, grip: params.gripNormal, mode: "grip" };
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

/** The mode for this tick, from the mode, speed and grip the last tick left. */
export function nextMode(state: State, speed: number, handbrake: boolean, params: Params): Phase {
  const canDrift = handbrake && speed >= params.driftStartSpeed;
  const endSpeed = Math.min(params.driftEndSpeed, params.driftStartSpeed);
  switch (state.mode) {
    case "grip":
      return canDrift ? "drift" : "grip";
    case "drift":
      return !handbrake || speed < endSpeed ? "regain" : "drift";
    case "regain":
      if (canDrift) return "drift";
      return state.grip >= params.gripNormal ? "grip" : "regain";
  }
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const mode = nextMode(state, Math.hypot(state.vx, state.vy), input.handbrake, params);

  const goal = mode === "drift" ? params.gripDrift : params.gripNormal;
  const reach = params.gripChange * dt;
  const grip = Math.abs(goal - state.grip) <= reach ? goal : state.grip + Math.sign(goal - state.grip) * reach;

  // Turn the nose. Steering fades in with forward speed and flips when backing up.
  const forwardBefore = state.vx * Math.cos(state.heading) + state.vy * Math.sin(state.heading);
  const direction = forwardBefore < 0 ? -1 : 1;
  const fade = clamp(Math.abs(forwardBefore) / STEER_FULL_SPEED, 0, 1);
  const boost = mode === "drift" ? params.driftTurnBoost : 1;
  const heading = state.heading + clamp(input.steer, -1, 1) * params.turnRate * boost * fade * direction * dt;

  // Split the speed along and across the new nose.
  const fx = Math.cos(heading);
  const fy = Math.sin(heading);
  const rx = -fy;
  const ry = fx;
  let forward = state.vx * fx + state.vy * fy;
  let side = state.vx * rx + state.vy * ry;
  forward += clamp(input.throttle, -1, 1) * params.accel * dt;
  forward *= Math.exp(-params.drag * dt);
  forward = clamp(forward, -params.maxSpeed / 2, params.maxSpeed);
  side *= Math.exp(-grip * dt);

  let vx = fx * forward + rx * side;
  let vy = fy * forward + ry * side;
  // The slide adds to the forward speed in the total, so the cap goes on the whole.
  const speed = Math.hypot(vx, vy);
  if (speed > params.maxSpeed) {
    vx *= params.maxSpeed / speed;
    vy *= params.maxSpeed / speed;
  }
  return { x: state.x + vx * dt, y: state.y + vy * dt, heading, vx, vy, grip, mode };
}
