/* Knockback: a hit pushes the character away from whatever hit it. The push points from the attacker
   to the character and sets the speed instead of adding to it. For the length of the stun the
   character cannot steer and the push fades out in a straight line, reaching zero in the very tick
   control returns. Protection covers the stun and a moment more, so a hit that arrives inside it
   changes nothing and one enemy cannot keep the character trapped.

   The mover is flat (x and y), with no gravity or floor. For a platformer, push on x and give y a
   fixed upward kick; the rest stays the same. */

export interface Params {
  /** Push speed of a hit with power 1, units/s. */
  knockbackSpeed: number;
  /** Share of the push the character shrugs off: 0 takes all of it, 1 takes none. */
  resistance: number;
  /** How long control is lost after a hit, s. */
  stunTime: number;
  /** Extra protection after control returns, s. Zero means protection ends with the stun. */
  protectionTime: number;
  /** Speed under the player's control, units/s. */
  runSpeed: number;
  /** No push is ever faster than this, units/s. */
  maxPushSpeed: number;
}

export const DEFAULT_PARAMS: Params = { knockbackSpeed: 9, resistance: 0, stunTime: 0.25, protectionTime: 0.5, runSpeed: 5, maxPushSpeed: 24 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;
/** Closer than this, the attacker and the character count as being on the same spot. */
const SAME_SPOT = 1e-9;

export interface State {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Time left without control, s. */
  stunLeft: number;
  /** Time left in which hits change nothing, s. Never less than stunLeft. */
  protectLeft: number;
}

export interface Hit {
  /** Where the attacker is. */
  fromX: number;
  fromY: number;
  /** 1 is a normal hit. Zero or less is no hit. */
  power: number;
}

export interface Input {
  /** What the player asks for, each from -1 to 1. Ignored while launched. */
  moveX: number;
  moveY: number;
  hit: Hit | null;
}

export type Phase = "free" | "launched" | "recovering";

export function phase(state: State): Phase {
  if (state.stunLeft > 0) return "launched";
  return state.protectLeft > 0 ? "recovering" : "free";
}

export function initialState(_params: Params = DEFAULT_PARAMS, x = 0, y = 0): State {
  return { x, y, vx: 0, vy: 0, stunLeft: 0, protectLeft: 0 };
}

function countDown(timer: number, dt: number): number {
  const left = timer - dt;
  return left <= TIMER_EPSILON ? 0 : left;
}

/** The push a hit gives a character at (x, y). On the same spot there is no direction to take from
    the positions, so the push goes straight up rather than into a division by zero. */
export function pushOf(hit: Hit, x: number, y: number, params: Params): { vx: number; vy: number } {
  const dx = x - hit.fromX;
  const dy = y - hit.fromY;
  const distance = Math.hypot(dx, dy);
  const [ux, uy] = distance < SAME_SPOT ? [0, 1] : [dx / distance, dy / distance];
  const speed = Math.min(params.maxPushSpeed, params.knockbackSpeed * hit.power * (1 - params.resistance));
  return { vx: ux * speed, vy: uy * speed };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const { hit } = input;
  let { vx, vy, stunLeft, protectLeft } = state;
  if (hit && hit.power > 0 && protectLeft <= 0) {
    ({ vx, vy } = pushOf(hit, state.x, state.y, params));
    stunLeft = params.stunTime;
    protectLeft = params.stunTime + params.protectionTime;
  } else {
    protectLeft = countDown(protectLeft, dt);
    if (stunLeft > 0) {
      // The push is a share of what it was: it falls in a straight line to zero as the stun ends.
      const left = countDown(stunLeft, dt);
      const keep = left / stunLeft;
      vx *= keep;
      vy *= keep;
      stunLeft = left;
    } else {
      const length = Math.hypot(input.moveX, input.moveY);
      const scale = length > 1 ? 1 / length : 1;
      vx = input.moveX * scale * params.runSpeed;
      vy = input.moveY * scale * params.runSpeed;
    }
  }
  return { x: state.x + vx * dt, y: state.y + vy * dt, vx, vy, stunLeft, protectLeft };
}
