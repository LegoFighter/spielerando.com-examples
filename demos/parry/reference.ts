/* Parry: a block with a very short window. A new press opens the window; a blow with damage that
   lands inside it is turned aside completely, the attacker staggers and a counter chance opens.
   Holding the button after the window only guards, which lets part of the blow through. A press
   that parried nothing costs a pause, and so does letting go of a guard, so mashing does not work.

   A window opens only on a new press (up, then down), never because the button is held. The window
   is measured in seconds and the press tick itself counts: a blow that arrives on that tick is
   parried. A blow is judged by the mode the tick began in, plus the press of that same tick.

   `phase` names the mode, for the model in mechanic.json. */

export interface Params {
  /** How long after a press a blow counts as parried, s. */
  parryWindow: number;
  /** The pause after a press that parried nothing, s. */
  whiffRecovery: number;
  /** The pause after letting go of a held guard, s. */
  lowerTime: number;
  /** How long the counter chance lasts after a parry, s. */
  riposteTime: number;
  /** The share of a blow that gets through a guard, 0 to 1. */
  guardShare: number;
  /** How long a parried attacker is staggered, s. */
  staggerTime: number;
  /** The damage multiplier for the defender's blow during the counter chance. */
  riposteMultiplier: number;
}

export const DEFAULT_PARAMS: Params = { parryWindow: 0.15, whiffRecovery: 0.5, lowerTime: 0.2, riposteTime: 0.8, guardShare: 0.3, staggerTime: 0.8, riposteMultiplier: 2 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Mode = "ready" | "parrying" | "guarding" | "recovering" | "riposte";

export interface State {
  mode: Mode;
  /** Seconds left in the mode. Guarding has no timer. */
  timer: number;
  /** The button was down at the end of the last tick. */
  held: boolean;
  /** Damage taken on the last tick. */
  taken: number;
  /** The last tick turned a blow aside completely. */
  parried: boolean;
  /** Seconds to stagger the attacker; above zero only on the tick of a parry. */
  stagger: number;
  /** Damage multiplier for the defender's next blow. */
  counter: number;
}

export interface Input {
  /** The button is down. */
  held: boolean;
  /** Damage of a blow that lands on this tick. Anything that is not a number above 0 is no blow. */
  hit: number;
  /** The blow can be parried. */
  parryable: boolean;
}

/** `buttonHeld` is true when the fight starts with the button already down. */
export function initialState(buttonHeld = false): State {
  return { mode: "ready", timer: 0, held: buttonHeld, taken: 0, parried: false, stagger: 0, counter: 1 };
}

export function phase(state: State): Mode {
  return state.mode;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const press = input.held && !state.held;
  let mode: Mode = state.mode;
  let timer = state.timer;
  if (mode === "ready" && press) {
    mode = "parrying";
    timer = params.parryWindow;
  }

  // The blow is judged by the mode now, before time passes. Nothing that is not a number above 0 counts.
  const damage = Number.isFinite(input.hit) && input.hit > 0 ? input.hit : 0;
  let taken = damage;
  let parried = false;
  let stagger = 0;
  if (damage > 0) {
    if (mode === "parrying" && input.parryable) {
      taken = 0;
      parried = true;
      stagger = params.staggerTime;
      mode = "riposte";
      timer = params.riposteTime;
    } else if (mode === "parrying" || mode === "guarding") {
      taken = damage * params.guardShare;
    }
  }

  if (mode === "parrying") {
    timer -= dt;
    if (timer <= TIMER_EPSILON) {
      if (input.held) {
        mode = "guarding";
        timer = 0;
      } else {
        mode = "recovering";
        timer = params.whiffRecovery;
      }
    }
  } else if (mode === "guarding") {
    if (!input.held) {
      mode = "recovering";
      timer = params.lowerTime;
    }
  } else if (mode === "riposte" || mode === "recovering") {
    timer -= dt;
    if (timer <= TIMER_EPSILON) {
      mode = "ready";
      timer = 0;
    }
  }

  return { mode, timer, held: input.held, taken, parried, stagger, counter: mode === "riposte" ? params.riposteMultiplier : 1 };
}
