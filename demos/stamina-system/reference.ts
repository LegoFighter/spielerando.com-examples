/* Stamina: a meter that actions spend and rest refills. A sprint drains it steadily, a burst is all
   or nothing, and after spending there is a short delay before it refills. Emptying it exhausts the
   body: nothing can be spent until it has recovered to a set level.

   Nothing is clamped at the end of a tick: the meter stays in range because of the checks on
   spending and refilling. */

export interface Params {
  /** The full meter, units. */
  maxStamina: number;
  /** Refill while resting, units/s. Above zero: a bar that cannot refill would never recover. */
  regenRate: number;
  /** Time after spending before the meter refills, s. */
  regenDelay: number;
  /** Drain while sprinting, units/s. */
  sprintCost: number;
  /** The level at which exhaustion ends, units. */
  recoverAt: number;
}

export const DEFAULT_PARAMS: Params = { maxStamina: 100, regenRate: 30, regenDelay: 0.7, sprintCost: 18, recoverAt: 25 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  stamina: number;
  /** Time left before refilling, s. */
  delayLeft: number;
  exhausted: boolean;
  /** What the last tick spent, units. Above zero means the action went through. */
  spent: number;
}

export type Input = { action: "rest" } | { action: "sprint" } | { action: "burst"; cost: number };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { stamina: params.maxStamina, delayLeft: 0, exhausted: false, spent: 0 };
}

/** The level that ends exhaustion. A full bar always counts, even with `recoverAt` set above it, so
    being worn out cannot outlast the refill. */
export function recoveryLevel(params: Params): number {
  return Math.min(params.recoverAt, params.maxStamina);
}

/** What this tick costs. A sprint takes what is there; a burst is covered in full or not at all. */
export function costOf(state: State, input: Input, params: Params, dt: number): number {
  if (state.exhausted) return 0;
  if (input.action === "sprint") return Math.min(params.sprintCost * dt, state.stamina);
  if (input.action === "burst") return input.cost > 0 && input.cost <= state.stamina ? input.cost : 0;
  return 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const cost = costOf(state, input, params, dt);
  const after = state.stamina - cost;
  const refills = cost === 0 && state.delayLeft <= TIMER_EPSILON;
  const stamina = refills ? after + Math.min(params.regenRate * dt, params.maxStamina - after) : after;
  return {
    stamina,
    delayLeft: cost > 0 ? params.regenDelay : Math.max(0, state.delayLeft - dt),
    exhausted: stamina === 0 || (state.exhausted && stamina < recoveryLevel(params)),
    spent: cost,
  };
}
