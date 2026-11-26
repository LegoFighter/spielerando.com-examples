/* Hitbox and hurtbox: an attack has a box that can hurt, and a body has a box that can be hurt.
   A swing goes through a wind-up, an active window and a recovery. Only while the active window is
   open can the attack box hit, and one swing hits each target once.

   The checks that matter here: boxes that only touch are a miss, a swing keeps the side it began
   on, and a frame that is longer than the active window still checks for hits, because the check
   runs for every frame whose time span reaches into the window.

   Boxes are given by their middle and their size; the attacker's own body is never one of the
   targets. `phase` names where the swing is, for the model in mechanic.json. */

export interface Params {
  /** Wind-up before the attack can hurt, s. */
  startupTime: number;
  /** How long the attack can hurt, s. */
  activeTime: number;
  /** Time after the blow in which the attacker is stuck, s. */
  recoveryTime: number;
  /** How far the attack box reaches, units. */
  reach: number;
  /** How tall the attack box is, units. */
  hitHeight: number;
  /** Gap between the attacker's middle and the start of the attack box, units. */
  offset: number;
}

export const DEFAULT_PARAMS: Params = { startupTime: 0.12, activeTime: 0.1, recoveryTime: 0.3, reach: 1.4, hitHeight: 1, offset: 0.2 };

/** Summing dt leaves rounding error: a time counts as reached within this much. */
export const TIME_EPSILON = 1e-9;

/** A box by its middle (x, y) and its size. */
export interface Box {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface State {
  swinging: boolean;
  /** Seconds since the swing began. Only means something while swinging. */
  time: number;
  /** The side of the swing, fixed when it began: 1 right, -1 left. */
  facing: 1 | -1;
  /** Targets this swing has already hit. */
  hit: number[];
  /** Targets hit on the last tick. */
  landed: number[];
}

export interface Input {
  /** The attack button went down on this tick. */
  attack: boolean;
  /** The attacker's middle. */
  x: number;
  y: number;
  /** The way the attacker faces now. Read once, when a swing begins. */
  facing: number;
  /** The boxes that can be hurt this tick. Leave out a target that is protected. */
  targets: Box[];
}

export function initialState(): State {
  return { swinging: false, time: 0, facing: 1, hit: [], landed: [] };
}

/** True when the boxes share area. Touching edges, and boxes with no size, do not count. */
export function overlaps(a: Box, b: Box): boolean {
  if (!(a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0)) return false;
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
}

/** The attack box for a swing to this side from this spot. */
export function attackBox(x: number, y: number, facing: 1 | -1, params: Params): Box {
  return { id: -1, x: x + facing * (params.offset + params.reach / 2), y, w: params.reach, h: params.hitHeight };
}

export function totalTime(params: Params): number {
  return params.startupTime + params.activeTime + params.recoveryTime;
}

export function phase(state: State, params: Params): "idle" | "startup" | "active" | "recovery" {
  if (!state.swinging) return "idle";
  if (state.time < params.startupTime - TIME_EPSILON) return "startup";
  if (state.time < params.startupTime + params.activeTime - TIME_EPSILON) return "active";
  return "recovery";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let swing = state;
  if (!state.swinging) {
    if (!input.attack) return { ...state, landed: [] };
    // The side is read once, here.
    swing = { swinging: true, time: 0, facing: input.facing < 0 ? -1 : 1, hit: [], landed: [] };
  }

  // Any frame whose time span reaches into the active window checks for hits, long or short.
  const from = swing.time;
  const to = from + Math.max(dt, 0);
  const windowStart = params.startupTime;
  const windowEnd = params.startupTime + params.activeTime;
  const reaches = from < windowEnd - TIME_EPSILON && (to > windowStart + TIME_EPSILON || (to === from && from >= windowStart - TIME_EPSILON));

  const landed: number[] = [];
  if (reaches) {
    const box = attackBox(input.x, input.y, swing.facing, params);
    for (const target of input.targets) {
      if (!swing.hit.includes(target.id) && !landed.includes(target.id) && overlaps(box, target)) landed.push(target.id);
    }
  }

  if (to >= totalTime(params) - TIME_EPSILON) return { swinging: false, time: 0, facing: swing.facing, hit: [], landed };
  return { swinging: true, time: to, facing: swing.facing, hit: [...swing.hit, ...landed], landed };
}
