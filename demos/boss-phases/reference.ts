/* Boss phases: a boss with three phases that change as its health falls. At two set shares of its
   health the boss changes phase. The change takes a moment, during which it cannot be hurt, and each
   phase attacks a little faster than the one before.

   The phase follows from the health and the phase the boss is in, never from the hit that caused it:
   - A hit cannot take the boss below the threshold of the next phase while it is in this one. What
     would be left over is thrown away, so one big hit starts the change and cannot skip a phase.
   - The boss changes once for each threshold. A boss in phase two with health under the first
     threshold is in phase two, not about to change again.
   - Healing can lift the health back over a threshold, but the boss never goes back a phase.
   Inside one tick the damage comes first and the healing after, so a hit and a potion in the same
   moment mean the hit counts first. Time, damage and healing come in as values.

   `phase` names where the boss is, for the model in mechanic.json. */

export interface Params {
  /** The full health of the boss, units. */
  maxHealth: number;
  /** Where phase two begins, as a share of maxHealth. */
  phase2At: number;
  /** Where phase three begins, as a share of maxHealth. Always below phase2At. */
  phase3At: number;
  /** How long the change between phases takes, s. */
  changeTime: number;
  /** How much faster each phase attacks than the one before, as a share. */
  speedBonus: number;
}

export const DEFAULT_PARAMS: Params = { maxHealth: 300, phase2At: 0.66, phase3At: 0.33, changeTime: 2, speedBonus: 0.25 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "one" | "two" | "three" | "changing" | "defeated";

export interface State {
  phase: Phase;
  health: number;
  /** Time left in the change, s. */
  timer: number;
  /** The phase the change leads to. Only means something while changing. */
  next: "two" | "three";
  /** What the last tick took off the health. */
  taken: number;
  /** What the last tick refused, units: damage during the change or after the end, and what was left over. */
  ignored: number;
}

export interface Input {
  /** Damage arriving this tick. Zero, below zero and not-a-number mean none. */
  damage: number;
  /** Healing arriving this tick, same rule. */
  heal: number;
}

export const NOTHING: Input = { damage: 0, heal: 0 };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { phase: "one", health: params.maxHealth, timer: 0, next: "two", taken: 0, ignored: 0 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The part of a number that counts: finite and above zero, else nothing. */
function counted(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** The health a phase cannot be taken below while the boss is in it. */
export function floorOf(phaseNow: "one" | "two" | "three", params: Params): number {
  return phaseNow === "one" ? params.maxHealth * params.phase2At : phaseNow === "two" ? params.maxHealth * params.phase3At : 0;
}

/** How fast the boss attacks, 1 being the first phase. Zero while it changes and when it is down. */
export function attackSpeed(state: State, params: Params): number {
  if (state.phase === "one") return 1;
  if (state.phase === "two") return 1 + params.speedBonus;
  if (state.phase === "three") return 1 + 2 * params.speedBonus;
  return 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const damage = counted(input.damage);
  const heal = counted(input.heal);

  switch (state.phase) {
    case "defeated":
      return { ...state, taken: 0, ignored: damage };

    case "changing": {
      const timer = Math.max(0, state.timer - dt);
      const ended = timer <= TIMER_EPSILON;
      return { ...state, phase: ended ? state.next : "changing", timer: ended ? 0 : timer, taken: 0, ignored: damage };
    }

    default: {
      const floor = floorOf(state.phase, params);
      const room = state.health - floor;
      const reaches = damage >= room;
      const taken = reaches ? room : damage;
      // Exactly the floor when it is reached: no rounding left over from subtracting.
      const health = reaches ? floor : state.health - damage;
      const ignored = damage - taken;
      if (reaches && state.phase === "three") return { ...state, phase: "defeated", health: 0, timer: 0, taken, ignored };
      if (reaches) return { ...state, phase: "changing", health, timer: params.changeTime, next: state.phase === "one" ? "two" : "three", taken, ignored };
      return { ...state, health: Math.min(params.maxHealth, health + heal), taken, ignored };
    }
  }
}
