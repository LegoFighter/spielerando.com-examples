/* Health and damage: a number that hits take away and healing gives back, between zero and a top.
   A hit is reduced by armor but never below a minimum, so armor cannot turn it into healing. After
   a hit that lands there is a short protection time in which further hits are ignored. At zero the
   character is down and stays down until it is revived.

   Order inside one tick: a revive first, then the hit, then the healing. A hit and a potion in the
   same moment therefore mean the hit counts first. Time and the hits come in as values. */

export interface Params {
  /** The most health there can be. */
  maxHealth: number;
  /** Seconds after a landed hit in which more hits are ignored. */
  protectionTime: number;
  /** Taken off every hit, flat. */
  armor: number;
  /** The least a hit does once it is above zero. Armor cannot push a hit below this. */
  minDamage: number;
  /** Health a revive gives back, cut to maxHealth if that is lower. */
  reviveHealth: number;
}

export const DEFAULT_PARAMS: Params = { maxHealth: 100, protectionTime: 0.8, armor: 2, minDamage: 1, reviveHealth: 50 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  health: number;
  /** Seconds of protection left. Above zero means hits are ignored. */
  protectedFor: number;
  /** What the last tick took off, after armor and never more than was left. */
  taken: number;
  /** What the last tick gave back, healing or revive. */
  healed: number;
}

export interface Input {
  /** The raw size of a hit arriving this tick. Zero, below zero and not-a-number mean no hit. */
  damage: number;
  /** The size of healing arriving this tick, same rule. */
  heal: number;
  /** A revive. It works only on a character that is down. */
  revive: boolean;
}

export const NOTHING: Input = { damage: 0, heal: 0, revive: false };

export type Phase = "healthy" | "protected" | "down";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { health: params.maxHealth, protectedFor: 0, taken: 0, healed: 0 };
}

/** The part of a number that counts: finite and above zero, else nothing. */
function counted(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** What a raw hit does after armor. Armor never pushes it below `minDamage`, and a raw hit of zero
    or less does nothing at all. */
export function damageAfterArmor(raw: number, params: Params): number {
  const hit = counted(raw);
  return hit === 0 ? 0 : Math.max(params.minDamage, hit - params.armor);
}

/** What to show on a bar: whole numbers, rounded up, so a living character never reads zero. */
export function displayHealth(state: State): number {
  return state.health <= 0 ? 0 : Math.max(1, Math.ceil(state.health - TIMER_EPSILON));
}

export function phase(state: State): Phase {
  if (state.health <= 0) return "down";
  return state.protectedFor > TIMER_EPSILON ? "protected" : "healthy";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.health <= 0) {
    if (!input.revive) return { health: 0, protectedFor: 0, taken: 0, healed: 0 };
    const health = Math.min(params.reviveHealth, params.maxHealth);
    return { health, protectedFor: params.protectionTime, taken: 0, healed: health };
  }

  let health = state.health;
  let protectedFor = state.protectedFor;
  let taken = 0;
  if (protectedFor > TIMER_EPSILON) {
    protectedFor = Math.max(0, protectedFor - dt);
  } else {
    taken = Math.min(damageAfterArmor(input.damage, params), health);
    health -= taken;
    protectedFor = taken > 0 && health > 0 ? params.protectionTime : 0;
  }

  const healed = health > 0 ? Math.min(counted(input.heal), params.maxHealth - health) : 0;
  health += healed;
  return { health, protectedFor, taken, healed };
}
