/* Dodge roll: a quick roll in one direction during which the character cannot be hurt for a short
   window of the roll. The roll has three parts: a start before the protection, the protected
   window itself, and a recovery after it that is vulnerable again. That open start and end are
   the price of the roll. A roll that is protected from first to last has no risk in it.

   Time is in seconds. The protected window is a share of the roll, so it stretches with the roll.
   A hit is judged against everything the tick covered, from where the roll stood to where it
   stands now, so a long tick cannot step over a short window. What a tick does is decided from
   the state it began in: a hit and a press in the same tick are a hit.

   The roll starts fast and slows towards the end. The distance covered between two moments comes
   from the curve itself, so it adds up to rollDistance however the frames are cut.

   `phase` names where the character is in the roll, for the model in mechanic.json. */

export interface Params {
  /** How long the whole roll takes, s. */
  rollTime: number;
  /** How far the whole roll goes, units. */
  rollDistance: number;
  /** Where in the roll the protection begins, as a share of rollTime. */
  protectStart: number;
  /** Where in the roll the protection ends, as a share of rollTime. */
  protectEnd: number;
  /** The wait after a roll before the next one, s. */
  cooldownTime: number;
  /** How long a hit stuns the character, s. */
  hurtTime: number;
}

export const DEFAULT_PARAMS: Params = { rollTime: 0.5, rollDistance: 4, protectStart: 0.12, protectEnd: 0.65, cooldownTime: 0.3, hurtTime: 0.4 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "ready" | "startup" | "evading" | "recovery" | "tired" | "hurt";

export interface State {
  phase: Phase;
  x: number;
  /** The way the character looks: 1 right, -1 left. */
  facing: 1 | -1;
  /** The way the roll goes. Only means something during a roll. */
  dir: 1 | -1;
  /** Seconds into the roll. */
  t: number;
  /** Time left in the cooldown or the stun, s. */
  timer: number;
  /** Hits that hurt. */
  hurtCount: number;
  /** Hits that the protection took. */
  dodgedCount: number;
}

export interface Input {
  /** The roll button went down at some point during this tick. */
  pressed: boolean;
  /** Direction held: -1, 0 or 1. */
  move: number;
  /** An attack reaches the character during this tick. */
  hit: boolean;
}

export function initialState(): State {
  return { phase: "ready", x: 0, facing: 1, dir: 1, t: 0, timer: 0, hurtCount: 0, dodgedCount: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The share of the roll's distance covered by the time `u` (a share of rollTime, 0 to 1). Fast at
    the start, slowing to nothing at the end. */
export function covered(u: number): number {
  const left = 1 - Math.min(Math.max(u, 0), 1);
  return 1 - left * left;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const facing: 1 | -1 = input.move > 0 ? 1 : input.move < 0 ? -1 : state.facing;
  const base = { ...state, facing };
  const hurt = (): State => ({ ...base, phase: "hurt", timer: params.hurtTime, t: 0, hurtCount: state.hurtCount + 1 });

  switch (state.phase) {
    case "ready":
      // A hit and a press in the same tick are a hit: the tick is decided from how it began.
      if (input.hit) return hurt();
      if (input.pressed) return { ...base, phase: "startup", dir: facing, t: 0 };
      return base;

    case "tired": {
      if (input.hit) return hurt();
      const timer = Math.max(0, state.timer - dt);
      return timer <= TIMER_EPSILON ? { ...base, phase: "ready", timer: 0 } : { ...base, timer };
    }

    case "hurt": {
      // Hits during the stun are not counted again.
      const timer = Math.max(0, state.timer - dt);
      return timer <= TIMER_EPSILON ? { ...base, phase: "ready", timer: 0 } : { ...base, timer };
    }

    default: {
      const t0 = state.t;
      const t1 = Math.min(t0 + dt, params.rollTime);
      let dodgedCount = state.dodgedCount;
      if (input.hit) {
        // Protected if the protected window overlaps anything this tick covered.
        const protectedNow = t0 < params.protectEnd * params.rollTime && t1 > params.protectStart * params.rollTime;
        if (!protectedNow) return hurt();
        dodgedCount += 1;
      }
      const x = state.x + state.dir * params.rollDistance * (covered(t1 / params.rollTime) - covered(t0 / params.rollTime));
      if (t1 >= params.rollTime - TIMER_EPSILON) return { ...base, phase: "tired", x, t: 0, timer: params.cooldownTime, dodgedCount };
      const u = t1 / params.rollTime;
      const next: Phase = u < params.protectStart ? "startup" : u < params.protectEnd ? "evading" : "recovery";
      return { ...base, phase: next, x, t: t1, dodgedCount };
    }
  }
}
