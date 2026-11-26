/* Health regeneration: health that comes back by itself once the character has been left alone for a
   while. Every hit restarts the wait, and the healing eases in instead of snapping on. It stops at a
   ceiling, which may be below full, and it never touches the dead. Heal items work at any time and
   may lift health above the ceiling; nothing here takes that extra health away.

   Time comes in as `dt`. There is no randomness here. */

export interface Params {
  /** Full health, units. */
  maxHealth: number;
  /** Healing speed once it has eased in, units/s. Above zero: with none, the character would never recover. */
  regenRate: number;
  /** Time without a hit before healing starts, s. */
  regenDelay: number;
  /** Time healing takes to reach full speed, s. Zero means it starts at full speed. */
  rampTime: number;
  /** Healing stops at this share of full health. */
  regenCeiling: number;
}

export const DEFAULT_PARAMS: Params = { maxHealth: 100, regenRate: 12, regenDelay: 4, rampTime: 1.5, regenCeiling: 1 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  health: number;
  /** Time left before healing may start, s. */
  delayLeft: number;
  /** How long healing has been going without a break, s. */
  healingFor: number;
  /** Damage the last tick took off, units. */
  hurt: number;
  /** Health the last tick gave back by regeneration, units. */
  regained: number;
}

export interface Input {
  /** Damage this tick. Zero, below zero or not a number counts as no hit. */
  damage: number;
  /** Healing from an item this tick. Zero, below zero or not a number counts as none. */
  heal: number;
}

export const CALM: Input = { damage: 0, heal: 0 };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { health: params.maxHealth, delayLeft: 0, healingFor: 0, hurt: 0, regained: 0 };
}

export type Phase = "full" | "wait" | "heal" | "down";

/** Which state of the diagram the character is in. */
export function phase(state: State, params: Params = DEFAULT_PARAMS): Phase {
  if (state.health <= 0) return "down";
  if (state.health >= params.maxHealth * params.regenCeiling) return "full";
  return state.delayLeft > TIMER_EPSILON ? "wait" : "heal";
}

function amount(value: number): number {
  return value > 0 && Number.isFinite(value) ? value : 0;
}

/** How much healing lies between `from` and `from + length` seconds into the healing, in seconds of
    full speed. The speed climbs in a straight line over `ramp` seconds and then stays level. */
function easedTime(from: number, length: number, ramp: number): number {
  if (length <= 0) return 0;
  if (ramp <= 0) return length;
  const to = from + length;
  if (from >= ramp) return length;
  if (to <= ramp) return (to * to - from * from) / (2 * ramp);
  return (ramp * ramp - from * from) / (2 * ramp) + (to - ramp);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const held = Math.min(state.health, params.maxHealth);
  // The dead stay dead: healing never brings anyone back.
  if (held <= 0) return { health: 0, delayLeft: 0, healingFor: 0, hurt: 0, regained: 0 };

  const hurt = Math.min(amount(input.damage), held);
  if (hurt > 0) {
    const health = held - hurt;
    if (health === 0) return { health: 0, delayLeft: 0, healingFor: 0, hurt, regained: 0 };
    // A hit restarts the wait and the easing, and nothing heals in the tick of the hit.
    return { health: Math.min(params.maxHealth, health + amount(input.heal)), delayLeft: params.regenDelay, healingFor: 0, hurt, regained: 0 };
  }

  const ceiling = params.maxHealth * params.regenCeiling;
  const afterItem = Math.min(params.maxHealth, held + amount(input.heal));
  const delayLeft = Math.max(0, state.delayLeft - dt);
  if (afterItem >= ceiling) return { health: afterItem, delayLeft, healingFor: 0, hurt: 0, regained: 0 };

  // Only the part of the tick after the wait counts as healing time.
  const healTime = Math.max(0, dt - state.delayLeft);
  const regained = Math.min(params.regenRate * easedTime(state.healingFor, healTime, params.rampTime), ceiling - afterItem);
  return { health: afterItem + regained, delayLeft, healingFor: state.healingFor + healTime, hurt: 0, regained };
}
