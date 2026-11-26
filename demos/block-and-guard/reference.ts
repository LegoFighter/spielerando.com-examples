/* Block and guard: while the guard button is held, hits from the front are cut down. The first
   moments after raising the guard are a parry window: a hit then costs nothing at all. Every blocked
   hit is paid for from a guard meter; a hit the meter cannot pay for breaks the guard, goes through in
   full and leaves the character open for a while. After letting go there is a short lowering delay
   before the guard can go up again, so tapping the button cannot give a parry window on demand.

   Time is in seconds. What a tick does is decided from the state it began in: a hit and a press in the
   same tick means the hit lands on the character that was not yet guarding. The hit size comes in as
   a value; zero, below zero and not-a-number mean no hit.

   `phase` names where the guard is, for the model in mechanic.json. */

export interface Params {
  /** How long after raising the guard a front hit costs nothing, s. */
  parryWindow: number;
  /** The share of a blocked hit that does not get through, 0 to 1. */
  guardReduction: number;
  /** The full guard meter, units. */
  guardMeter: number;
  /** Refill of the meter while not guarding, units/s. */
  meterRegen: number;
  /** How long a broken guard leaves the character open, s. */
  breakTime: number;
  /** The wait after letting go before the guard can go up again, s. */
  lowerTime: number;
}

export const DEFAULT_PARAMS: Params = { parryWindow: 0.15, guardReduction: 0.8, guardMeter: 60, meterRegen: 15, breakTime: 1.2, lowerTime: 0.3 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "open" | "parry" | "guard" | "lowering" | "broken";

export interface State {
  phase: Phase;
  /** Seconds since the guard went up. Only means something in the parry window. */
  t: number;
  /** Time left in the lowering delay or the break, s. */
  timer: number;
  meter: number;
  /** The button was held when a break ended: it has to be let go before the guard can go up again. */
  needsRelease: boolean;
  /** What the last tick let through, units. */
  damage: number;
  blockedCount: number;
  parriedCount: number;
  brokenCount: number;
}

export interface Input {
  /** The guard button is held. */
  held: boolean;
  /** The size of a hit arriving this tick. */
  hit: number;
  /** The hit comes from the side the character faces. */
  front: boolean;
}

export const NOTHING: Input = { held: false, hit: 0, front: true };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { phase: "open", t: 0, timer: 0, meter: params.guardMeter, needsRelease: false, damage: 0, blockedCount: 0, parriedCount: 0, brokenCount: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The part of a number that counts: finite and above zero, else nothing. */
function counted(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function refilled(state: State, params: Params, dt: number): number {
  return Math.min(params.guardMeter, state.meter + params.meterRegen * dt);
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const raw = counted(input.hit);
  const base: State = { ...state, damage: 0 };

  switch (state.phase) {
    case "open": {
      // A hit and a press in the same tick: the hit lands first, on a character with no guard up.
      const meter = refilled(state, params, dt);
      if (!input.held) return { ...base, meter, needsRelease: false, damage: raw };
      if (state.needsRelease) return { ...base, meter, damage: raw };
      return { ...base, phase: "parry", t: 0, meter, damage: raw };
    }

    case "parry": {
      const front = raw > 0 && input.front;
      const t = state.t + dt;
      const moved = { ...base, t, damage: front ? 0 : raw, parriedCount: state.parriedCount + (front ? 1 : 0) };
      if (!input.held) return { ...moved, phase: "lowering", timer: params.lowerTime };
      if (t >= params.parryWindow - TIMER_EPSILON) return { ...moved, phase: "guard" };
      return moved;
    }

    case "guard": {
      if (raw > 0 && input.front) {
        if (state.meter < raw) {
          // The meter cannot pay: the whole hit goes through and the guard breaks.
          return { ...base, phase: "broken", meter: 0, timer: params.breakTime, damage: raw, brokenCount: state.brokenCount + 1 };
        }
        const blocked = { ...base, meter: state.meter - raw, damage: raw - raw * params.guardReduction, blockedCount: state.blockedCount + 1 };
        return input.held ? blocked : { ...blocked, phase: "lowering", timer: params.lowerTime };
      }
      return input.held ? { ...base, damage: raw } : { ...base, phase: "lowering", timer: params.lowerTime, damage: raw };
    }

    case "lowering": {
      const timer = Math.max(0, state.timer - dt);
      const meter = refilled(state, params, dt);
      if (timer <= TIMER_EPSILON) return { ...base, phase: "open", timer: 0, meter, needsRelease: false, damage: raw };
      return { ...base, timer, meter, damage: raw };
    }

    case "broken": {
      const timer = Math.max(0, state.timer - dt);
      if (timer <= TIMER_EPSILON) return { ...base, phase: "open", timer: 0, needsRelease: input.held, damage: raw };
      return { ...base, timer, damage: raw };
    }
  }
}
