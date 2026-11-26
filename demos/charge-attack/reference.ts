/* Charge attack: hold the attack button to build up power, let go to strike. A short press is an
   ordinary attack. A longer hold grows the damage in a straight line up to a full charge, and
   holding on past that adds nothing. While charging the character is slower, and a hit that lands
   during the charge breaks it and staggers the character, so the power is paid for in risk.

   What a tick does is decided from the state it began in: a hit and a release in the same tick are
   a hit. The charge counts the time the button was held up to the start of the tick, so a long tick
   cannot add more than it covered. Holding the button through the recovery does not start a new
   charge: it takes a fresh press. Time is in seconds.

   `phase` names where the character is, for the model in mechanic.json. */

export interface Params {
  /** Time to a full charge, s. */
  chargeTime: number;
  /** A hold shorter than this is a tap: an ordinary attack, s. Kept below chargeTime. */
  tapTime: number;
  /** Damage of a tap, and the start of the climb for a charged hit. */
  baseDamage: number;
  /** Damage of a full charge as a multiple of baseDamage. */
  maxMultiplier: number;
  /** The wait after a charged release before the next attack, s. */
  recoveryTime: number;
  /** The wait after a tap, s. */
  tapRecovery: number;
  /** How long a hit during the charge staggers the character, s. */
  staggerTime: number;
  /** The share of normal speed while charging: 1 is no slowdown, 0 stands still. */
  moveShare: number;
}

export const DEFAULT_PARAMS: Params = {
  chargeTime: 1.2,
  tapTime: 0.2,
  baseDamage: 10,
  maxMultiplier: 4,
  recoveryTime: 0.4,
  tapRecovery: 0.2,
  staggerTime: 0.5,
  moveShare: 0.4,
};

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "ready" | "charging" | "full" | "recovery" | "staggered";

export interface State {
  phase: Phase;
  /** Seconds the button has been held in this charge, never above chargeTime. */
  charge: number;
  /** Time left in the recovery or the stagger, s. */
  timer: number;
  /** The damage of the strike released during the last tick. Zero means none. */
  damage: number;
}

export interface Input {
  /** The attack button went down during this tick. */
  pressed: boolean;
  /** The attack button is held at the end of this tick. */
  held: boolean;
  /** An attack hits the character during this tick. */
  hit: boolean;
}

export function initialState(): State {
  return { phase: "ready", charge: 0, timer: 0, damage: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** How full the charge is, 0 to 1. */
export function share(charge: number, params: Params): number {
  return Math.min(Math.max(charge / params.chargeTime, 0), 1);
}

/** What a release does after a hold of `charge` seconds. A tap is plain; a longer hold climbs in a
    straight line from the plain damage to the full charge. */
export function damageFor(charge: number, params: Params): number {
  if (charge < params.tapTime) return params.baseDamage;
  return params.baseDamage * (1 + (params.maxMultiplier - 1) * share(charge, params));
}

/** The share of normal speed right now. */
export function moveScale(state: State, params: Params): number {
  if (state.phase === "charging" || state.phase === "full") return params.moveShare;
  if (state.phase === "ready") return 1;
  return 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const none = { damage: 0 };
  switch (state.phase) {
    case "ready":
      return input.pressed ? { phase: "charging", charge: 0, timer: 0, ...none } : { ...state, ...none };

    case "charging":
    case "full": {
      // A hit and a release in the same tick are a hit: the tick is decided from how it began.
      if (input.hit) return { phase: "staggered", charge: 0, timer: params.staggerTime, ...none };
      if (!input.held) {
        const tap = state.charge < params.tapTime;
        return { phase: "recovery", charge: 0, timer: tap ? params.tapRecovery : params.recoveryTime, damage: damageFor(state.charge, params) };
      }
      const charge = Math.min(state.charge + dt, params.chargeTime);
      return { phase: charge >= params.chargeTime - TIMER_EPSILON ? "full" : "charging", charge, timer: 0, ...none };
    }

    case "recovery":
    case "staggered": {
      const timer = Math.max(0, state.timer - dt);
      return timer <= TIMER_EPSILON ? { phase: "ready", charge: 0, timer: 0, ...none } : { ...state, timer, ...none };
    }
  }
}
