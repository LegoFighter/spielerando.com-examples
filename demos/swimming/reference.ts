/* Swimming: in water the character moves by its own slower speeds instead of by gravity. With no
   input it floats up to the surface and stops there, a dive goes down at a set speed, and a jump from
   the surface throws it out. Under water a breath meter runs down; at empty the character drowns,
   which costs health every tick until it reaches the surface again.

   `y` is the height of the mouth, up is positive. The water level and the floor come in as values.
   The code says how much damage this tick caused (`damage`) and leaves health to the game. */

export interface Params {
  /** Walking speed on dry ground, units/s. */
  walkSpeed: number;
  /** Sideways speed in water, units/s. */
  swimSpeed: number;
  /** Up and down speed when swimming on purpose, units/s. */
  diveSpeed: number;
  /** How fast the character rises by itself with no input, units/s. */
  buoyancy: number;
  /** Downward acceleration out of the water, units/s². */
  gravity: number;
  /** Upward speed of a jump out of the water, units/s. */
  jumpOutSpeed: number;
  /** Breath at full, which is also the seconds the character can stay under, s. */
  maxBreath: number;
  /** Breath won back per second at the surface or in the air, s/s. Above zero: with none, the character could never recover. */
  refillRate: number;
  /** Health lost per second while drowning. */
  drownDamage: number;
}

export const DEFAULT_PARAMS: Params = { walkSpeed: 5, swimSpeed: 3, diveSpeed: 2.5, buoyancy: 1.5, gravity: 30, jumpOutSpeed: 9, maxBreath: 10, refillRate: 4, drownDamage: 10 };

export type Phase = "dry" | "floating" | "diving" | "drowning";

/** Summing dt leaves rounding error: heights closer than this count as equal. */
const EPSILON = 1e-9;

export interface State {
  phase: Phase;
  x: number;
  /** Height of the mouth. */
  y: number;
  vx: number;
  vy: number;
  /** Seconds of breath left. */
  breath: number;
  /** Health to take off this tick. */
  damage: number;
}

export interface Input {
  /** -1, 0 or 1. */
  dir: number;
  /** Up is 1, down is -1. */
  swimY: number;
  /** The jump button was pressed this tick. */
  jump: boolean;
  /** The lowest the mouth can go here: the floor's height plus the body's height. */
  floor: number;
  /** The height of the water's surface. */
  waterY: number;
}

export function initialState(params: Params = DEFAULT_PARAMS, y = 3, x = 0): State {
  return { phase: "dry", x, y, vx: 0, vy: 0, breath: params.maxBreath, damage: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const dir = Math.sign(input.dir);
  const swimY = Math.sign(input.swimY);
  const water = input.waterY;
  let y = state.y;
  let vx: number;
  let vy: number;

  if (state.y > water + EPSILON) {
    // Out of the water: walking on the ground, or in the air.
    const onGround = state.y <= input.floor + EPSILON;
    vx = onGround ? dir * params.walkSpeed : state.vx;
    vy = onGround ? 0 : state.vy - params.gravity * dt;
    y = state.y + vy * dt;
    if (y <= input.floor) {
      y = input.floor;
      vy = 0;
    }
    // Hitting the water takes the speed of the fall away at once.
    if (y <= water + EPSILON) vy = Math.max(vy, -params.diveSpeed);
  } else {
    vx = dir * params.swimSpeed;
    const atSurface = state.y >= water - EPSILON;
    if (input.jump && atSurface) {
      // Only from the surface: a jump from deep down has nothing to push against.
      vy = params.jumpOutSpeed;
      y = state.y + vy * dt;
    } else {
      vy = swimY > 0 ? params.diveSpeed : swimY < 0 ? -params.diveSpeed : state.y < water ? params.buoyancy : 0;
      y = state.y + vy * dt;
      // Swimming up stops at the surface and does not pop out of it.
      if (y >= water) {
        y = water;
        vy = 0;
      }
      if (y <= input.floor) {
        y = Math.max(y, input.floor);
        vy = Math.max(vy, 0);
      }
    }
  }

  const mouthUnder = y < water - EPSILON;
  const breath = mouthUnder ? Math.max(0, state.breath - dt) : Math.min(params.maxBreath, state.breath + params.refillRate * dt);
  const next: Phase = y > water + EPSILON ? "dry" : !mouthUnder ? "floating" : breath <= 0 ? "drowning" : "diving";
  return { phase: next, x: state.x + vx * dt, y, vx, vy, breath, damage: next === "drowning" ? params.drownDamage * dt : 0 };
}
