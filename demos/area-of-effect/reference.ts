/* Area of effect: a blast or a lingering zone at one spot that hurts everything inside its radius.
   It warns first, then goes off, then (for a zone) repeats its damage at a fixed interval until its
   time is up. A one-time blast is the same thing with a time shorter than one interval.
   Damage is highest in the middle and falls in a straight line to a share of itself at the edge.
   The edge of a body counts, not its centre. Cover and allies take a share of the damage. A target
   made of several parts, sent in under one id, is hit once, by its nearest part.

   Order inside one tick: the warning runs down; when it ends the zone goes off in the same tick and
   hits at once. Ticks that fall inside one long step are all delivered. Time and the targets come in
   as values; the targets are looked at as they stand now. */

export interface Params {
  /** How far the zone reaches from its middle, units. */
  radius: number;
  /** Damage in the middle. */
  damage: number;
  /** The share of the damage at the very edge, from 0 to 1. */
  edgeShare: number;
  /** The share of the damage that gets through cover, from 0 to 1. */
  coverShare: number;
  /** The share of the damage allies take, from 0 to 1. 0 means no harm to allies. */
  allyShare: number;
  /** Seconds between the zone appearing and going off. */
  warnTime: number;
  /** Seconds the zone lasts after going off. */
  duration: number;
  /** Seconds between two hits of a lingering zone. */
  tickInterval: number;
}

export const DEFAULT_PARAMS: Params = { radius: 4, damage: 30, edgeShare: 0.4, coverShare: 0.25, allyShare: 0, warnTime: 0.8, duration: 3, tickInterval: 0.5 };

export interface Target {
  /** One id per character, also when it has several parts. */
  id: number;
  x: number;
  y: number;
  /** Size of the body around x and y. */
  radius: number;
  /** Something stands between the middle of the zone and this target. */
  covered: boolean;
  /** On the side of the one who made the zone. */
  ally: boolean;
}

export interface Hit {
  id: number;
  damage: number;
}

export type Phase = "warning" | "active" | "over";

export interface State {
  phase: Phase;
  /** Seconds of warning left. */
  timeLeft: number;
  /** Seconds since the zone went off. */
  activeFor: number;
  /** When the next hit is due, in seconds since the zone went off. */
  nextTickAt: number;
  /** Where the zone is. It does not move. */
  cx: number;
  cy: number;
  /** What the zone did in this step, one entry per target, lowest id first. */
  hits: Hit[];
}

export interface Input {
  targets: readonly Target[];
}

export function initialState(params: Params = DEFAULT_PARAMS, cx = 0, cy = 0): State {
  return { phase: "warning", timeLeft: params.warnTime, activeFor: 0, nextTickAt: 0, cx, cy, hits: [] };
}

export function phase(state: State): Phase {
  return state.phase;
}

const EPS = 1e-9;

/** The damage one hit does to a body whose edge is `edge` units from the middle. 0 outside the zone. */
export function damageAt(edge: number, params: Params, flags: { covered?: boolean; ally?: boolean } = {}): number {
  if (!(edge <= params.radius)) return 0;
  const ratio = Math.max(0, edge) / params.radius;
  let damage = params.damage * (1 - (1 - params.edgeShare) * ratio);
  if (flags.covered) damage *= params.coverShare;
  if (flags.ally) damage *= params.allyShare;
  return damage;
}

/** One hit on every target in the zone: the best damage among the parts of each id. */
function oneTick(state: State, targets: readonly Target[], params: Params): Map<number, number> {
  const best = new Map<number, number>();
  for (const t of targets) {
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) continue;
    const size = Number.isFinite(t.radius) ? Math.max(0, t.radius) : 0;
    const edge = Math.max(0, Math.hypot(t.x - state.cx, t.y - state.cy) - size);
    const damage = damageAt(edge, params, t);
    if (damage > 0 && damage > (best.get(t.id) ?? 0)) best.set(t.id, damage);
  }
  return best;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const time = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (state.phase === "over") return { ...state, hits: [] };
  let now: Phase = state.phase;
  let { timeLeft, activeFor, nextTickAt } = state;
  let leftover = time;

  if (now === "warning") {
    if (timeLeft - time > EPS) return { ...state, timeLeft: timeLeft - time, hits: [] };
    leftover = Math.max(0, time - timeLeft);
    timeLeft = 0;
    now = "active";
    activeFor = 0;
    nextTickAt = 0;
  }

  const total = new Map<number, number>();
  const until = activeFor + leftover;
  // A long step can hold several ticks; each hits the targets as they stand now.
  for (let guard = 0; nextTickAt <= until + EPS && nextTickAt < params.duration - EPS && guard < 100000; guard++) {
    for (const [id, damage] of oneTick(state, input.targets, params)) total.set(id, (total.get(id) ?? 0) + damage);
    nextTickAt += params.tickInterval;
  }
  if (until >= params.duration - EPS) now = "over";
  const hits = [...total].map(([id, damage]) => ({ id, damage })).sort((a, b) => a.id - b.id);
  return { phase: now, timeLeft, activeFor: Math.min(until, params.duration), nextTickAt, cx: state.cx, cy: state.cy, hits };
}
