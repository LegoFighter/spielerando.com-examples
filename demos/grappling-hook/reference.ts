/* Grappling hook: hold a button to fire a hook along an aim, it catches the first anchor on its way,
   pulls the character in at a fixed speed while the button stays held, lets go on arrival, and flies
   back before it can be fired again.

   The character's body belongs to the game. This code owns the hook, and each tick it says what
   speed the game should give the body (`drive`, `vx`, `vy`). The speed is set, never added. */

export interface Point {
  x: number;
  y: number;
}

export interface Params {
  /** How fast the hook flies out, units/s. */
  hookSpeed: number;
  /** The farthest the hook may reach from the character, units. */
  maxRange: number;
  /** How close the hook must pass to an anchor to catch it, units. */
  hookRadius: number;
  /** The pull speed toward the anchor, units/s. */
  reelSpeed: number;
  /** Closer than this to the anchor, the pull ends, units. */
  arriveDistance: number;
  /** The share of the pull speed the character keeps on letting go, 0 to 1. */
  keepMomentum: number;
  /** How fast the hook flies back, units/s. */
  retractSpeed: number;
}

export const DEFAULT_PARAMS: Params = { hookSpeed: 40, maxRange: 12, hookRadius: 0.6, reelSpeed: 14, arriveDistance: 1, keepMomentum: 0.5, retractSpeed: 60 };

export type Phase = "ready" | "flying" | "pulling" | "retracting";

export interface State {
  phase: Phase;
  /** Where the tip of the hook is. */
  tipX: number;
  tipY: number;
  /** The direction the hook was fired in, length 1. */
  aimX: number;
  aimY: number;
  /** The anchor the hook holds while pulling. */
  anchorX: number;
  anchorY: number;
  /** The button was held on the last tick, so a hold counts as one press only. */
  holdWas: boolean;
  /** The game should give the body (vx, vy) this tick. */
  drive: boolean;
  vx: number;
  vy: number;
}

export interface Input {
  /** Where the character is. */
  x: number;
  y: number;
  /** The aim, any length. Only its direction counts. */
  aimX: number;
  aimY: number;
  /** The button is held. */
  hold: boolean;
  /** Something solid sits between the character and the hook. */
  blocked: boolean;
  /** The places a hook can catch. */
  anchors: Point[];
}

const EPSILON = 1e-9;

export function initialState(_params: Params = DEFAULT_PARAMS, x = 0, y = 0): State {
  return { phase: "ready", tipX: x, tipY: y, aimX: 0, aimY: 0, anchorX: 0, anchorY: 0, holdWas: false, drive: false, vx: 0, vy: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** Where on the stretch a to b the hook first comes within `radius` of p: 0 at a, 1 at b, or null if
    it never does. The first touch, not the closest point, so one long step and many short ones catch
    the same anchor. */
function firstTouch(a: Point, b: Point, p: Point, radius: number): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  if (length2 < EPSILON) return Math.hypot(a.x - p.x, a.y - p.y) <= radius ? 0 : null;
  const closest = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2;
  const t = Math.min(1, Math.max(0, closest));
  if (Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) > radius) return null;
  // Along the line, the points within reach of p run from closest - half to closest + half.
  const away2 = (a.x + dx * closest - p.x) ** 2 + (a.y + dy * closest - p.y) ** 2;
  const half = Math.sqrt(Math.max(0, radius * radius - away2) / length2);
  return Math.max(0, closest - half);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const pressed = input.hold && !state.holdWas;
  const base: State = { ...state, holdWas: input.hold, drive: false, vx: 0, vy: 0 };

  switch (state.phase) {
    case "ready": {
      const length = Math.hypot(input.aimX, input.aimY);
      const tip = { tipX: input.x, tipY: input.y };
      if (!pressed || length < EPSILON) return { ...base, ...tip };
      return { ...base, ...tip, phase: "flying", aimX: input.aimX / length, aimY: input.aimY / length };
    }
    case "flying": {
      if (!input.hold) return { ...base, phase: "retracting" };
      const from = { x: state.tipX, y: state.tipY };
      const to = { x: from.x + state.aimX * params.hookSpeed * dt, y: from.y + state.aimY * params.hookSpeed * dt };
      // The whole stretch the hook covered this step, so a fast hook cannot jump over a small anchor.
      // The anchor met first along the stretch wins, whatever its place in the list.
      let caught: Point | null = null;
      let earliest = Infinity;
      for (const anchor of input.anchors) {
        if (Math.hypot(anchor.x - input.x, anchor.y - input.y) > params.maxRange) continue;
        const t = firstTouch(from, to, anchor, params.hookRadius);
        if (t !== null && t < earliest) {
          earliest = t;
          caught = anchor;
        }
      }
      if (caught) return { ...base, phase: "pulling", tipX: caught.x, tipY: caught.y, anchorX: caught.x, anchorY: caught.y };
      const missed = Math.hypot(to.x - input.x, to.y - input.y) >= params.maxRange;
      return { ...base, phase: missed ? "retracting" : "flying", tipX: to.x, tipY: to.y };
    }
    case "pulling": {
      const dx = state.anchorX - input.x;
      const dy = state.anchorY - input.y;
      const distance = Math.hypot(dx, dy);
      const ux = distance < EPSILON ? 0 : dx / distance;
      const uy = distance < EPSILON ? 0 : dy / distance;
      if (input.blocked) return { ...base, phase: "retracting" };
      if (!input.hold || distance <= params.arriveDistance) {
        return { ...base, phase: "retracting", drive: true, vx: ux * params.reelSpeed * params.keepMomentum, vy: uy * params.reelSpeed * params.keepMomentum };
      }
      return { ...base, drive: true, vx: ux * params.reelSpeed, vy: uy * params.reelSpeed };
    }
    case "retracting": {
      const dx = input.x - state.tipX;
      const dy = input.y - state.tipY;
      const distance = Math.hypot(dx, dy);
      const reach = params.retractSpeed * dt;
      if (distance <= reach) return { ...base, phase: "ready", tipX: input.x, tipY: input.y };
      return { ...base, tipX: state.tipX + (dx / distance) * reach, tipY: state.tipY + (dy / distance) * reach };
    }
  }
}
