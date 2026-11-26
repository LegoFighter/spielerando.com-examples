/* Status effects: conditions that sit on a character for a while. Three are here, one of each
   shape. Poison hurts in steps at a steady rhythm, builds up in stacks and refreshes its time when
   applied again. Slow holds the speed down and simply starts its time over. Stun takes away all
   action for a time and cannot be chained: while it runs, or for a while after it ends, a new stun
   does nothing.

   Poison never takes health below a floor, so it cannot finish a character by itself. A cleanse
   takes off poison and slow but not stun.

   What a tick does: a cleanse first, then new effects are added to the state the tick began in
   (an effect that runs out during this tick still counts as active), then time passes for all of
   them, a new one included. Poison steps
   fall on a clock that a new application does not reset, and every step inside a long tick is
   counted. Time is in seconds.

   `phase` names the character's overall condition, for the model in mechanic.json. */

export interface Params {
  /** The character's full health. */
  maxHealth: number;
  /** Damage of one poison step, per stack. */
  poisonDamage: number;
  /** Time between poison steps, s. */
  tickInterval: number;
  /** How long poison lasts, and what a new application resets it to, s. */
  poisonTime: number;
  /** The most poison stacks at once. */
  maxStacks: number;
  /** Poison never takes health below this. */
  poisonFloor: number;
  /** The share of normal speed while slowed. */
  slowFactor: number;
  /** How long slow lasts, s. */
  slowTime: number;
  /** How long a stun lasts, s. */
  stunTime: number;
  /** After a stun ends, the time during which a new stun does nothing, s. */
  stunImmunity: number;
}

export const DEFAULT_PARAMS: Params = {
  maxHealth: 100,
  poisonDamage: 3,
  tickInterval: 1,
  poisonTime: 5,
  maxStacks: 3,
  poisonFloor: 1,
  slowFactor: 0.5,
  slowTime: 3,
  stunTime: 1,
  stunImmunity: 1.5,
};

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Kind = "poison" | "slow" | "stun";
export type Phase = "clear" | "afflicted" | "stunned" | "resisting";

export interface State {
  health: number;
  /** Time left on poison, s. Zero means none. */
  poisonLeft: number;
  /** Poison stacks. Zero when there is no poison. */
  stacks: number;
  /** Time until the next poison step, s. */
  tickLeft: number;
  slowLeft: number;
  stunLeft: number;
  /** Time left during which a new stun does nothing, s. */
  immuneLeft: number;
  /** The poison damage dealt during the last tick. */
  dotDamage: number;
}

export interface Input {
  /** Effects that land during this tick. */
  apply: Kind[];
  /** A cleanse is used during this tick. */
  cleanse: boolean;
  /** Damage from other sources during this tick. */
  damage: number;
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { health: params.maxHealth, poisonLeft: 0, stacks: 0, tickLeft: 0, slowLeft: 0, stunLeft: 0, immuneLeft: 0, dotDamage: 0 };
}

export function phase(state: State): Phase {
  if (state.stunLeft > TIMER_EPSILON) return "stunned";
  if (state.immuneLeft > TIMER_EPSILON) return "resisting";
  if (state.poisonLeft > TIMER_EPSILON || state.slowLeft > TIMER_EPSILON) return "afflicted";
  return "clear";
}

/** Whether the character can act at all. */
export function canAct(state: State): boolean {
  return state.stunLeft <= TIMER_EPSILON;
}

/** The share of normal speed right now: stopped when stunned, slowed when slowed, otherwise 1. */
export function speedScale(state: State, params: Params): number {
  if (!canAct(state)) return 0;
  return state.slowLeft > TIMER_EPSILON ? params.slowFactor : 1;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { poisonLeft, stacks, tickLeft, slowLeft, stunLeft, immuneLeft } = state;
  let health = state.health;

  if (input.cleanse) {
    poisonLeft = 0;
    stacks = 0;
    tickLeft = 0;
    slowLeft = 0;
  }

  // New effects go onto the state the tick began in.
  const stunWasOn = state.stunLeft > TIMER_EPSILON;
  const immuneWasOn = state.immuneLeft > TIMER_EPSILON;
  for (const kind of input.apply) {
    if (kind === "poison") {
      if (poisonLeft > TIMER_EPSILON) {
        stacks = Math.min(stacks + 1, params.maxStacks);
      } else {
        stacks = 1;
        tickLeft = params.tickInterval;
      }
      poisonLeft = params.poisonTime;
    } else if (kind === "slow") {
      slowLeft = params.slowTime;
    } else if (!stunWasOn && !immuneWasOn) {
      stunLeft = params.stunTime;
    }
  }

  if (input.damage > 0) health = Math.max(0, health - input.damage);

  // Poison: every step that falls inside the time that is left of it, however long the tick.
  let dotDamage = 0;
  if (poisonLeft > TIMER_EPSILON) {
    const elapsed = Math.min(dt, poisonLeft);
    tickLeft -= elapsed;
    while (tickLeft <= TIMER_EPSILON) {
      dotDamage += params.poisonDamage * stacks;
      tickLeft += params.tickInterval;
    }
    poisonLeft = Math.max(0, poisonLeft - elapsed);
    if (poisonLeft <= TIMER_EPSILON) {
      poisonLeft = 0;
      stacks = 0;
      tickLeft = 0;
    }
  }
  if (dotDamage > 0 && health > params.poisonFloor) health = Math.max(params.poisonFloor, health - dotDamage);

  slowLeft = Math.max(0, slowLeft - dt);
  if (slowLeft <= TIMER_EPSILON) slowLeft = 0;

  immuneLeft = Math.max(0, immuneLeft - dt);
  if (immuneLeft <= TIMER_EPSILON) immuneLeft = 0;
  if (stunLeft > TIMER_EPSILON) {
    stunLeft = Math.max(0, stunLeft - dt);
    if (stunLeft <= TIMER_EPSILON) {
      stunLeft = 0;
      immuneLeft = params.stunImmunity;
    }
  }

  return { health, poisonLeft, stacks, tickLeft, slowLeft, stunLeft, immuneLeft, dotDamage };
}
