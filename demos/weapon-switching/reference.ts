/* Weapon switching: the character carries several weapons in numbered slots and holds one. Changing
   to another takes time: the old one is put away, then the new one is drawn, and nothing can be
   attacked with meanwhile. Each weapon keeps its own wait after an attack, and that wait is never
   reset by a switch, so swapping away and back cannot skip it.

   A switch can be asked for by slot number or by stepping to the next or previous weapon. Stepping
   skips empty slots and wraps around, and quick steps in a row go on from where the last one
   pointed, not from the weapon in hand. A request made while a weapon is being drawn waits its turn.

   What a tick does is decided from the state it began in: an attack and a switch request in the
   same tick are an attack first, then the switch. Time is in seconds.

   `phase` names where the character is, for the model in mechanic.json. */

export interface Params {
  /** How many weapon slots there are. */
  slots: number;
  /** Time to put the weapon in hand away, s. */
  lowerTime: number;
  /** Time to draw the new weapon, s. */
  raiseTime: number;
  /** The wait after an attack before the same weapon can attack again, s. */
  attackTime: number;
}

export const DEFAULT_PARAMS: Params = { slots: 3, lowerTime: 0.2, raiseTime: 0.35, attackTime: 0.5 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "ready" | "lowering" | "raising" | "bare";

export interface State {
  phase: Phase;
  /** The slot of the weapon in hand, being put away, or being drawn. */
  current: number;
  /** The slot being switched to. Equals current when no switch is under way. */
  target: number;
  /** Time left in putting away or drawing, s. */
  timer: number;
  /** A request made during the draw, which waits for the weapon to be ready. */
  queued: number | null;
  /** The wait left before each weapon can attack, s. */
  cooldowns: number[];
  /** The character attacked during the last tick. */
  attacked: boolean;
}

export interface Input {
  /** The attack button went down during this tick. */
  attack: boolean;
  /** A slot asked for directly, or null. */
  select: number | null;
  /** Step to the next (1) or previous (-1) weapon, or 0. */
  cycle: -1 | 0 | 1;
  /** Which slots hold a weapon right now. */
  owned: boolean[];
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { phase: "ready", current: 0, target: 0, timer: 0, queued: null, cooldowns: Array<number>(params.slots).fill(0), attacked: false };
}

export function phase(state: State): Phase {
  return state.phase;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** The slot the player is asking for this tick, or null. A direct request for an empty or unknown
    slot is not a request. A step goes from `from`, skips empty slots, wraps around, and never
    answers with `from` itself. */
export function requested(input: Input, from: number, params: Params): number | null {
  if (input.select !== null) {
    const ok = Number.isInteger(input.select) && input.select >= 0 && input.select < params.slots && input.owned[input.select] === true;
    return ok ? input.select : null;
  }
  if (input.cycle === 0) return null;
  for (let i = 1; i < params.slots; i++) {
    const slot = mod(from + input.cycle * i, params.slots);
    if (input.owned[slot] === true) return slot;
  }
  return null;
}

/** The lowest slot that holds a weapon, or null. */
function firstOwned(owned: boolean[], slots: number): number | null {
  for (let i = 0; i < slots; i++) if (owned[i] === true) return i;
  return null;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const cooldowns = state.cooldowns.map((c) => Math.max(0, c - dt));
  const has = (slot: number) => input.owned[slot] === true;
  const next = (over: Partial<State>): State => ({ ...state, cooldowns, attacked: false, ...over });

  switch (state.phase) {
    case "ready": {
      if (!has(state.current)) return next({ phase: "bare", target: state.current, queued: null });
      // The weapon's own wait, as the tick began: this tick's tick-down does not count yet.
      const canAttack = input.attack && state.cooldowns[state.current] <= TIMER_EPSILON;
      if (canAttack) cooldowns[state.current] = params.attackTime;
      const want = requested(input, state.current, params) ?? state.queued;
      if (want !== null && want !== state.current && has(want)) {
        return next({ phase: "lowering", target: want, timer: params.lowerTime, queued: null, attacked: canAttack });
      }
      return next({ queued: null, attacked: canAttack });
    }

    case "lowering": {
      const want = requested(input, state.target, params);
      const target = want !== null ? want : state.target;
      const timer = Math.max(0, state.timer - dt);
      if (timer > TIMER_EPSILON) return next({ target, timer });
      if (!has(target)) return next({ phase: "bare", target: state.current, timer: 0 });
      return next({ phase: "raising", current: target, target, timer: params.raiseTime });
    }

    case "raising": {
      if (!has(state.current)) return next({ phase: "bare", target: state.current, timer: 0, queued: null });
      const want = requested(input, state.queued ?? state.current, params);
      const queued = want === null ? state.queued : want === state.current ? null : want;
      const timer = Math.max(0, state.timer - dt);
      return timer <= TIMER_EPSILON ? next({ phase: "ready", timer: 0, queued }) : next({ timer, queued });
    }

    case "bare": {
      const slot = requested(input, state.current, params) ?? firstOwned(input.owned, params.slots);
      if (slot === null) return next({});
      return next({ phase: "raising", current: slot, target: slot, timer: params.raiseTime, queued: null });
    }
  }
}
