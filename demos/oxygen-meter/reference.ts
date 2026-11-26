/* Oxygen meter: breath that drains while the head is under water and refills fast in the air. Once
   it is empty, drowning hurts on a steady beat measured in seconds, so the frame rate does not change
   how much damage the player takes. A short grace time keeps a quick dip, or waves lapping at the
   chin, from costing anything. The mechanic reports damage; it does not own the health bar.

   Time comes in as `dt`. There is no randomness here. */

export interface Params {
  /** The full meter, units. */
  maxOxygen: number;
  /** Drain while under water, units/s. */
  drainRate: number;
  /** Refill while the head is in the air, units/s. Above zero: a meter that cannot refill would trap the player. */
  refillRate: number;
  /** The meter counts as low at or below this share of the full meter. */
  warnFraction: number;
  /** Time under water before the meter starts to drain, s. */
  diveGrace: number;
  /** Time between two drowning hits, s. */
  hurtInterval: number;
  /** Damage of one drowning hit. */
  hurtDamage: number;
}

export const DEFAULT_PARAMS: Params = { maxOxygen: 100, drainRate: 5, refillRate: 50, warnFraction: 0.25, diveGrace: 0.5, hurtInterval: 1, hurtDamage: 10 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  oxygen: number;
  /** How long the head has been under water without a break, s. */
  underFor: number;
  /** Time until the next drowning hit, s. */
  hurtLeft: number;
  /** Damage dealt by the last tick. Above zero means the player was hurt. */
  damage: number;
  submerged: boolean;
  /** The meter is at or below the warning level. */
  low: boolean;
}

export interface Input {
  /** Is the head (not the feet) under water this tick? */
  submerged: boolean;
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { oxygen: params.maxOxygen, underFor: 0, hurtLeft: params.hurtInterval, damage: 0, submerged: false, low: false };
}

export type Phase = "air" | "dive" | "low" | "drown";

/** Which state of the diagram the player is in. */
export function phase(state: State): Phase {
  if (!state.submerged) return "air";
  if (state.oxygen === 0) return "drown";
  return state.low ? "low" : "dive";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  // A smaller tank than before cannot hold more than it fits.
  const held = Math.min(state.oxygen, params.maxOxygen);
  const warnAt = params.maxOxygen * params.warnFraction;

  if (!input.submerged) {
    const oxygen = Math.min(params.maxOxygen, held + params.refillRate * dt);
    return { oxygen, underFor: 0, hurtLeft: params.hurtInterval, damage: 0, submerged: false, low: oxygen <= warnAt };
  }

  const underFor = state.underFor + dt;
  // Only the time past the grace counts, and never more than this tick.
  const drainTime = Math.min(dt, Math.max(0, underFor - params.diveGrace));
  const oxygen = Math.max(0, held - params.drainRate * drainTime);

  let hurtLeft = params.hurtInterval;
  let damage = 0;
  // The first hit comes a full beat after the air runs out, never in the same tick.
  if (oxygen === 0 && state.oxygen === 0 && state.submerged) {
    hurtLeft = state.hurtLeft - dt;
    while (hurtLeft <= TIMER_EPSILON) {
      damage += params.hurtDamage;
      hurtLeft += params.hurtInterval;
    }
  } else if (oxygen === 0) {
    // The beat starts the moment the air runs out, not at the end of this tick, so the first hit
    // comes a full beat after that moment at any frame rate.
    const dry = state.submerged && held > 0 ? Math.max(0, drainTime - held / params.drainRate) : 0;
    hurtLeft = params.hurtInterval - dry;
    while (hurtLeft <= TIMER_EPSILON) {
      damage += params.hurtDamage;
      hurtLeft += params.hurtInterval;
    }
  }
  return { oxygen, underFor, hurtLeft, damage, submerged: true, low: oxygen <= warnAt };
}
