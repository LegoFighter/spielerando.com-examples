/* Moving platforms: a platform that travels back and forth along a straight line, pauses at each
   end, and carries whoever stands on it.

   Each tick runs in one fixed order: the platform moves first, then the rider is carried by how far
   the platform moved (its displacement, not its speed), then the rider's own move is added. A rider
   glued to the top follows it up and down, even down faster than gravity. A jump or a step off
   keeps the platform's speed, so the rider leaves the way the world sees it.

   Landing is judged in the platform's own frame: the feet must have been at or above the top before
   the tick, and be at or below it after, counting how far the platform itself moved. So a platform
   that rises into a falling body catches it, and a body below it passes through, like a one-way
   platform (see ../one-way-platforms/).

   The platform runs from (0, 0) to (travelX, travelY). Time passes in seconds, so the platform's
   place after any total time is the same however the frames were cut. `phase` names what the rider
   is doing, for the model in mechanic.json. */

export interface Params {
  /** How fast the platform travels along its path, units/s. */
  platformSpeed: number;
  /** How long it waits at each end, s. */
  pauseTime: number;
  /** Where the path ends, across, units. */
  travelX: number;
  /** Where the path ends, up (negative is down), units. */
  travelY: number;
  /** Half the platform's width, units. */
  halfWidth: number;
  /** The rider's walking speed, units/s. */
  walkSpeed: number;
  /** Take-off speed, relative to the platform, units/s. */
  jumpSpeed: number;
  /** How much of the platform's speed a jump or a step off keeps, 0 to 1. */
  inheritScale: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = {
  platformSpeed: 3,
  pauseTime: 0.8,
  travelX: 6,
  travelY: 2,
  halfWidth: 1.5,
  walkSpeed: 4,
  jumpSpeed: 12,
  inheritScale: 1,
  gravity: 32,
  maxFallSpeed: 20,
};

export interface State {
  /** The rider's place. y is the height of the feet. */
  x: number;
  y: number;
  /** The rider's speed in the air, units/s. Walking is added on top. */
  vx: number;
  vy: number;
  grounded: boolean;
  /** Standing on the platform rather than the solid floor. */
  onPlatform: boolean;
  /** How far the platform is along its path, units. */
  s: number;
  /** Which way it is going: 1 away from the start, -1 back. */
  dir: 1 | -1;
  /** Waiting time left at the end it has reached, s. */
  pause: number;
  /** The platform's top, this tick and its speed over this tick. */
  px: number;
  py: number;
  pvx: number;
  pvy: number;
}

export interface Input {
  /** The jump button went down at some point during this tick. */
  pressed: boolean;
  /** Walking direction: -1, 0 or 1. */
  move: number;
  /** The height of the solid floor under the rider. */
  floor: number;
}

const pathLength = (params: Pick<Params, "travelX" | "travelY">) => Math.hypot(params.travelX, params.travelY);

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { x: 0, y: 0, vx: 0, vy: 0, grounded: true, onPlatform: true, s: 0, dir: 1, pause: params.pauseTime, px: 0, py: 0, pvx: 0, pvy: 0 };
}

export function phase(state: State): "ground" | "air" | "carried" | "resting" {
  if (!state.grounded) return "air";
  if (!state.onPlatform) return "ground";
  return state.pvx !== 0 || state.pvy !== 0 ? "carried" : "resting";
}

/** Moves the platform along its path for `dt` seconds. Time left over at an end goes into the wait
    and then into the way back, so no time is lost at a turn however long the tick is. */
export function advance(s: number, dir: 1 | -1, pause: number, params: Params, dt: number): { s: number; dir: 1 | -1; pause: number } {
  const length = pathLength(params);
  if (length <= 0) return { s: 0, dir, pause: 0 };
  let rest = dt;
  for (let guard = 0; guard < 64 && rest > 1e-12; guard++) {
    if (pause > 0) {
      const used = Math.min(pause, rest);
      pause -= used;
      rest -= used;
      continue;
    }
    const distance = params.platformSpeed * rest;
    const room = dir > 0 ? length - s : s;
    if (distance < room) {
      s += dir * distance;
      rest = 0;
    } else {
      rest -= room / params.platformSpeed;
      s = dir > 0 ? length : 0;
      dir = dir > 0 ? -1 : 1;
      pause = params.pauseTime;
      // From a fresh wait at an end the motion repeats, so whole rounds can be skipped.
      const round = 2 * (length / params.platformSpeed + params.pauseTime);
      if (rest > round) rest %= round;
    }
  }
  return { s, dir, pause };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const length = pathLength(params);
  const moved = advance(state.s, state.dir, state.pause, params, dt);
  const share = length > 0 ? moved.s / length : 0;
  const px = params.travelX * share;
  const py = params.travelY * share;
  const platform = { s: moved.s, dir: moved.dir, pause: moved.pause, px, py, pvx: (px - state.px) / dt, pvy: (py - state.py) / dt };
  const walk = input.move * params.walkSpeed;

  /* A body that is leaving the platform or the floor, or already flying. (x0, y0) is where it starts
     after being carried, (vx, vy) the speed it keeps, (mx, my) how fast it moves relative to where
     it starts during this tick, and `above` how far its feet were over the platform's top before. */
  const fly = (x0: number, y0: number, vx: number, vy: number, mx: number, my: number, above: number): State => {
    const x = x0 + mx * dt;
    const nextY = y0 + my * dt;
    const onTop = Math.abs(x - px) <= params.halfWidth && above >= 0 && nextY <= py;
    const onFloor = vy <= 0 && nextY <= input.floor;
    if (onTop && (!onFloor || py > input.floor)) return { ...platform, x, y: py, vx: 0, vy: 0, grounded: true, onPlatform: true };
    if (onFloor) return { ...platform, x, y: input.floor, vx: 0, vy: 0, grounded: true, onPlatform: false };
    return { ...platform, x, y: nextY, vx, vy: Math.max(vy - params.gravity * dt, -params.maxFallSpeed), grounded: false, onPlatform: false };
  };

  if (state.onPlatform) {
    // Carried by how far the platform moved this tick, plus the rider's own walk.
    const x = state.x + (px - state.px) + walk * dt;
    const stays = Math.abs(x - px) <= params.halfWidth;
    if (stays && !input.pressed) return { ...platform, x, y: py, vx: 0, vy: 0, grounded: true, onPlatform: true };
    // A jump or a step off keeps the platform's speed. A jump adds its own push on top.
    const vx = params.inheritScale * platform.pvx;
    const vy = params.inheritScale * platform.pvy + (stays ? params.jumpSpeed : 0);
    return fly(x, py, vx, vy, 0, stays ? params.jumpSpeed : 0, 0);
  }
  if (state.grounded && input.floor >= state.y) {
    const x = state.x + walk * dt;
    if (!input.pressed) return { ...platform, x, y: input.floor, vx: 0, vy: 0, grounded: true, onPlatform: false };
    return fly(x, input.floor, 0, params.jumpSpeed, 0, params.jumpSpeed, input.floor - state.py);
  }
  return fly(state.x, state.y, state.vx, state.vy, state.vx + walk, state.vy, state.y - state.py);
}
