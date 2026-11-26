/* Projectiles: one shot that is fired, flies, and ends. It leaves at a set speed in the aimed direction,
   falls in an arc if gravity is on, and ends in one of three ways: it hits its last target, it reaches
   the ground, or its time runs out. It can pass through a set number of targets before it is spent.

   This file is one projectile. A weapon that fires many keeps one of these for each shot. Side view:
   x goes right, y goes up, the ground is at y = 0. Time is in seconds, and the aim and the targets come
   in as values. Targets are circles that stand still during a tick; give only living ones.

   A hit is looked for along the whole path of the tick, not just where the shot stands at the end of
   it, so a fast shot cannot skip over a thin target. The path is cut into steps of at most 1/120 s, so
   the arc of a shot is followed closely even on a long tick. The arc itself is worked out exactly, so
   where a shot lands does not depend on how the frames are cut. Hits are found in the order along the
   path, and the same target is never hit twice.

   Firing only launches the shot: it starts to move on the next tick. A shot that starts inside a
   target hits it on that tick, at once.

   `phase` names where the shot is, for the model in mechanic.json. */

export interface Params {
  /** How fast the shot leaves, units/s. */
  speed: number;
  /** How fast it falls, units/s². Zero gives a straight line. */
  gravity: number;
  /** How long it flies before it fizzles out, s. */
  lifetime: number;
  /** How many targets it passes through. Zero means it stops at the first. */
  pierce: number;
  /** Half the width of the shot, units. It is added to the size of every target. */
  radius: number;
}

export const DEFAULT_PARAMS: Params = { speed: 20, gravity: 10, lifetime: 2, pierce: 0, radius: 0.15 };

/** Summing dt leaves rounding error: a time counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

/** The longest piece of a tick the path is judged in, s. */
export const SUBSTEP = 1 / 120;

export type Phase = "ready" | "flying" | "spent" | "landed" | "fizzled";

export interface Target {
  id: number;
  x: number;
  y: number;
  /** Radius, units. */
  r: number;
}

export interface State {
  phase: Phase;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds in the air. */
  age: number;
  /** Every target hit so far, in order. */
  hits: number[];
  /** The targets hit in the last tick, in order. */
  lastHits: number[];
}

export interface Input {
  /** The aim in radians (0 is right, up is positive) when the shot is fired this tick, else null. */
  fire: number | null;
  /** The targets that are there this tick. */
  targets: Target[];
}

export const NOTHING: Input = { fire: null, targets: [] };

export function initialState(origin: { x: number; y: number } = { x: 0, y: 1.5 }): State {
  return { phase: "ready", x: origin.x, y: origin.y, vx: 0, vy: 0, age: 0, hits: [], lastHits: [] };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The time from now until a shot at height `y` going `vy` reaches the ground, s. Zero when it is
    already at or under it, infinite when it never will. */
export function groundTime(y: number, vy: number, gravity: number): number {
  if (y <= 0) return 0;
  if (gravity === 0) return vy < 0 ? y / -vy : Number.POSITIVE_INFINITY;
  return (vy + Math.sqrt(vy * vy + 2 * gravity * y)) / gravity;
}

/** Where along the straight path (0 at the start, 1 at the end) the shot first touches a circle, or
    null if it does not. A path that starts inside the circle touches it at 0. */
export function sweep(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, reach: number): number | null {
  const fx = x0 - cx;
  const fy = y0 - cy;
  const c = fx * fx + fy * fy - reach * reach;
  if (c <= 0) return 0;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const a = dx * dx + dy * dy;
  if (a === 0) return null;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = (-b - Math.sqrt(disc)) / (2 * a);
  return s >= 0 && s <= 1 ? s : null;
}

function usable(t: Target): boolean {
  return Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.r) && t.r >= 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.phase === "ready") {
    const aim = input.fire;
    if (aim === null || !Number.isFinite(aim)) return { ...state, lastHits: [] };
    return { ...state, phase: "flying", vx: params.speed * Math.cos(aim), vy: params.speed * Math.sin(aim), age: 0, hits: [], lastHits: [] };
  }
  if (state.phase !== "flying") return { ...state, lastHits: [] };

  // How much of this tick the shot is still in the air: it stops at the ground and when its time is up.
  const timeLeft = Math.max(0, params.lifetime - state.age);
  const toGround = groundTime(state.y, state.vy, params.gravity);
  const lands = toGround <= Math.min(dt, timeLeft);
  const span = lands ? toGround : Math.min(dt, timeLeft);
  const pieces = Math.max(1, Math.ceil(span / SUBSTEP - 1e-9));
  const h = span / pieces;

  let { x, y, vy } = state;
  const hits = [...state.hits];
  const lastHits: number[] = [];
  for (let k = 0; k < pieces; k++) {
    const x1 = x + state.vx * h;
    const y1 = y + vy * h - 0.5 * params.gravity * h * h;
    const found = input.targets
      .filter((t) => usable(t) && !hits.includes(t.id))
      .map((t) => ({ id: t.id, s: sweep(x, y, x1, y1, t.x, t.y, t.r + params.radius) }))
      .filter((f): f is { id: number; s: number } => f.s !== null)
      .sort((a, b) => a.s - b.s);
    for (const f of found) {
      hits.push(f.id);
      lastHits.push(f.id);
      if (hits.length >= params.pierce + 1) {
        // Spent at the point it touched the last target.
        return { ...state, phase: "spent", x: x + (x1 - x) * f.s, y: y + (y1 - y) * f.s, vx: 0, vy: 0, age: state.age + h * (k + f.s), hits, lastHits };
      }
    }
    x = x1;
    y = y1;
    vy -= params.gravity * h;
  }

  const age = state.age + span;
  if (lands) return { ...state, phase: "landed", x, y: 0, vx: 0, vy: 0, age, hits, lastHits };
  if (age >= params.lifetime - TIMER_EPSILON) return { ...state, phase: "fizzled", x, y, vx: 0, vy: 0, age, hits, lastHits };
  return { ...state, x, y, vy, age, hits, lastHits };
}
