/* Lock-on targeting: a button locks the camera and attacks onto one target, a flick of the stick
   moves to the next one, and the lock holds until it is released, the target is gone or it has been
   out of reach too long. Choosing a first target prefers what the player looks at over what is
   merely nearest: distance and angle both count. Angles are compared around the circle, so looking
   at the left edge still finds a target on either side of it. The button and the stick come in as
   levels (held or not); the mechanic finds the press itself, so holding a button locks once and
   holding the stick switches once.

   Order inside one tick: the press is handled first (it always lets go of a lock), then what became
   of the current target, then a switch. A target that is no longer in the list is gone: the lock
   moves to the nearest one in reach, or lets go. It never keeps an id that is not there. */

export interface Params {
  /** How far away a target can be to be locked onto, units. */
  lockRange: number;
  /** How far away the locked target can be before it counts as out of reach, units. Counts as at least lockRange. */
  breakRange: number;
  /** How far to either side of the aim a first lock looks, degrees. */
  coneHalfAngle: number;
  /** How long a target may stay out of reach or out of sight before the lock lets go, s. */
  graceTime: number;
  /** How much the angle counts against distance when choosing the first target. 0 is nearest only. */
  angleWeight: number;
}

export const DEFAULT_PARAMS: Params = { lockRange: 12, breakRange: 16, coneHalfAngle: 50, graceTime: 1.5, angleWeight: 1 };

export interface Target {
  id: number;
  x: number;
  y: number;
  /** A clear line to it. */
  visible: boolean;
}

export interface State {
  /** The locked target, or null. */
  targetId: number | null;
  /** The locked target is out of reach or out of sight right now. */
  losing: boolean;
  /** Seconds the locked target has been out of reach or sight. */
  lostFor: number;
  /** The stick was back in the middle since the last switch. */
  switchReady: boolean;
  /** The lock button was held in the last tick. */
  lockWasHeld: boolean;
}

export interface Input {
  /** The lock button is held down. */
  lockHeld: boolean;
  /** The stick pushed to a side: 1 turns counterclockwise (to the left when looking along the x axis), -1 clockwise, 0 is the middle. */
  switchDir: -1 | 0 | 1;
  /** Where the player looks, in radians. 0 is along the x axis, counterclockwise. */
  aim: number;
  player: { x: number; y: number };
  targets: readonly Target[];
}

export type Phase = "free" | "locked" | "losing";

export function initialState(): State {
  return { targetId: null, losing: false, lostFor: 0, switchReady: true, lockWasHeld: false };
}

export function phase(state: State): Phase {
  if (state.targetId === null) return "free";
  return state.losing ? "losing" : "locked";
}

/** The shortest signed turn from b to a, from just above -PI up to PI. */
export function wrap(angle: number): number {
  const full = 2 * Math.PI;
  let a = angle % full;
  if (a > Math.PI) a -= full;
  if (a <= -Math.PI) a += full;
  return a;
}

const finite = (t: Target) => Number.isFinite(t.x) && Number.isFinite(t.y);
const distance = (input: Input, t: Target) => Math.hypot(t.x - input.player.x, t.y - input.player.y);
const bearing = (input: Input, t: Target) => Math.atan2(t.y - input.player.y, t.x - input.player.x);
const inReach = (input: Input, t: Target, params: Params) => finite(t) && t.visible && distance(input, t) <= params.lockRange;
const keepable = (input: Input, t: Target, params: Params) =>
  finite(t) && t.visible && distance(input, t) <= Math.max(params.breakRange, params.lockRange);

/** The best first target: close to the aim and not too far. Ties go to the lower id. */
function acquire(input: Input, params: Params): Target | null {
  if (!Number.isFinite(input.aim)) return null;
  const cone = (params.coneHalfAngle * Math.PI) / 180;
  let best: Target | null = null;
  let bestScore = Infinity;
  for (const t of input.targets) {
    if (!inReach(input, t, params)) continue;
    const off = Math.abs(wrap(bearing(input, t) - input.aim));
    if (off > cone) continue;
    const score = distance(input, t) / params.lockRange + (params.angleWeight * off) / cone;
    if (score < bestScore - 1e-12 || (Math.abs(score - bestScore) <= 1e-12 && best !== null && t.id < best.id)) {
      best = t;
      bestScore = score;
    }
  }
  return best;
}

/** The nearest target in reach, whatever the aim. */
function nearest(input: Input, params: Params): Target | null {
  let best: Target | null = null;
  for (const t of input.targets) {
    if (!inReach(input, t, params)) continue;
    if (best === null || distance(input, t) < distance(input, best) || (distance(input, t) === distance(input, best) && t.id < best.id)) best = t;
  }
  return best;
}

/** The next target around the player in a direction, starting from the current one. */
function neighbour(input: Input, params: Params, current: Target, dir: 1 | -1): Target | null {
  let best: Target | null = null;
  let bestTurn = Infinity;
  for (const t of input.targets) {
    if (t.id === current.id || !inReach(input, t, params)) continue;
    const turn = dir * wrap(bearing(input, t) - bearing(input, current));
    if (turn < -1e-9) continue;
    if (turn < bestTurn - 1e-9 || (Math.abs(turn - bestTurn) <= 1e-9 && best !== null && distance(input, t) < distance(input, best))) {
      best = t;
      bestTurn = turn;
    }
  }
  return best;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const time = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const pressed = input.lockHeld && !state.lockWasHeld;
  const flick = input.switchDir !== 0 && state.switchReady;
  let { targetId, losing, lostFor } = state;

  if (targetId !== null && pressed) {
    // Pressing again lets go, wherever the target is.
    targetId = null;
    losing = false;
    lostFor = 0;
  } else if (targetId === null) {
    if (pressed) targetId = acquire(input, params)?.id ?? null;
  } else {
    const current = input.targets.find((t) => t.id === targetId);
    if (!current) {
      // The target is gone: take the nearest one in reach, or let go.
      targetId = nearest(input, params)?.id ?? null;
      losing = false;
      lostFor = 0;
    } else if (!keepable(input, current, params)) {
      losing = true;
      lostFor += time;
      if (lostFor >= params.graceTime) {
        targetId = null;
        losing = false;
        lostFor = 0;
      }
    } else {
      losing = false;
      lostFor = 0;
      if (flick && (input.switchDir === 1 || input.switchDir === -1)) targetId = neighbour(input, params, current, input.switchDir)?.id ?? targetId;
    }
  }
  return { targetId, losing, lostFor, switchReady: input.switchDir === 0, lockWasHeld: input.lockHeld };
}
