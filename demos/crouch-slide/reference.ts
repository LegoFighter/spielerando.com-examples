/* Crouch slide: pressing crouch while running fast starts a slide. The slide begins with a boost
   from the speed the character already has, capped, and then only friction acts on it: no steering,
   no stacking. It ends when the speed is low or the player stands up, and a short cooldown stops
   slides from being chained into ever more speed. Under a low ceiling the character cannot stand,
   so it stays low.

   The ground, the ceiling and the air come in as values (`grounded`, `ceilingLow`). The code owns
   the speed along the ground and the shape of the body (low or upright). */

export interface Params {
  /** Top speed when upright, units/s. */
  runSpeed: number;
  /** Top speed when crouched, units/s. */
  crouchSpeed: number;
  /** How fast the speed moves toward what the player asks for, units/s². */
  accel: number;
  /** The slowest speed a slide can start at, units/s. */
  minSlideSpeed: number;
  /** Start speed of a slide as a multiple of the speed before it. */
  slideBoost: number;
  /** The fastest a slide can ever be, units/s. */
  slideMaxSpeed: number;
  /** How fast a slide loses speed, units/s². Above zero: a slide that never slows would never end. */
  slideFriction: number;
  /** Wait after a slide before the next one can start, s. */
  slideCooldown: number;
}

export const DEFAULT_PARAMS: Params = { runSpeed: 6, crouchSpeed: 2, accel: 40, minSlideSpeed: 4, slideBoost: 1.25, slideMaxSpeed: 9, slideFriction: 9, slideCooldown: 0.5 };

export type Phase = "upright" | "sliding" | "crouched" | "air";

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const EPSILON = 1e-9;

export interface State {
  x: number;
  /** Speed along the ground, signed. */
  vx: number;
  phase: Phase;
  /** Time left before the next slide may start, s. */
  cooldownLeft: number;
  /** Crouch was held on the last tick, so holding counts as one press only. */
  crouchWas: boolean;
}

export interface Input {
  /** -1, 0 or 1: the way the player pushes. */
  dir: number;
  /** The crouch button is held. */
  crouch: boolean;
  /** The feet are on the ground. */
  grounded: boolean;
  /** Something above the character leaves no room to stand up. */
  ceilingLow: boolean;
}

export function initialState(_params: Params = DEFAULT_PARAMS, x = 0): State {
  return { x, vx: 0, phase: "upright", cooldownLeft: 0, crouchWas: false };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The body is low (and fits under a low ceiling) while sliding or crouched. */
export function isLow(state: State): boolean {
  return state.phase === "sliding" || state.phase === "crouched";
}

function moveToward(value: number, target: number, delta: number): number {
  return value < target ? Math.min(value + delta, target) : Math.max(value - delta, target);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const dir = Math.sign(input.dir);
  const pressed = input.crouch && !state.crouchWas;
  const wantsLow = input.crouch || input.ceilingLow;
  let cooldownLeft = Math.max(0, state.cooldownLeft - dt);
  let vx = state.vx;

  if (!input.grounded) {
    // Leaving the ground ends a slide, and the speed carries on.
    if (state.phase === "sliding") cooldownLeft = params.slideCooldown;
    return { x: state.x + vx * dt, vx, phase: "air", cooldownLeft, crouchWas: input.crouch };
  }

  let ended = false;
  if (state.phase === "sliding") {
    const speed = Math.max(0, Math.abs(vx) - params.slideFriction * dt);
    vx = Math.sign(vx) * speed;
    // Standing up early is allowed only where there is room.
    if (speed > params.crouchSpeed + EPSILON && wantsLow) {
      return { x: state.x + vx * dt, vx, phase: "sliding", cooldownLeft: 0, crouchWas: input.crouch };
    }
    ended = true;
    cooldownLeft = params.slideCooldown;
  }

  // A slide starts from standing or landing, never from a crouch, and only on a fresh press.
  if (!ended && pressed && state.phase !== "crouched" && Math.abs(vx) >= params.minSlideSpeed && cooldownLeft <= EPSILON) {
    vx = Math.sign(vx) * Math.min(Math.abs(vx) * params.slideBoost, params.slideMaxSpeed);
    return { x: state.x + vx * dt, vx, phase: "sliding", cooldownLeft: 0, crouchWas: input.crouch };
  }

  const phase: Phase = wantsLow ? "crouched" : "upright";
  vx = moveToward(vx, dir * (phase === "crouched" ? params.crouchSpeed : params.runSpeed), params.accel * dt);
  return { x: state.x + vx * dt, vx, phase, cooldownLeft, crouchWas: input.crouch };
}
