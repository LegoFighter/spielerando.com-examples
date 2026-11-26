/* Invincibility frames: a short protection after a hit lands, so one touch cannot hit many times in
   a row. The window is kept in seconds, not in screen frames, so it lasts the same on any screen.
   A hit that is ignored changes nothing and does not restart the window. A hit marked as piercing
   (a pit, a crushing wall) ignores protection. The flicker is only a picture drawn from the time
   left; it never decides whether a hit lands.

   Order inside one tick: time passes first, then healing, then the hit. A hit that arrives in the
   very tick the window runs out therefore lands. Time and hits come in as values. */

export interface Params {
  /** The most health the character can have. */
  maxHealth: number;
  /** Seconds of protection a landed hit starts. */
  protectTime: number;
  /** How many times a second the picture switches between shown and hidden while protected. */
  flickerRate: number;
}

export const DEFAULT_PARAMS: Params = { maxHealth: 6, protectTime: 1, flickerRate: 10 };

export interface State {
  health: number;
  /** Seconds of protection left. 0 means open to hits. */
  protectLeft: number;
  /** Health taken off in this tick. */
  hurt: number;
}

export interface Input {
  /** Damage of a hit arriving this tick. 0 means no hit. */
  hit: number;
  /** The hit ignores protection, like a pit or a crushing wall. */
  pierce: boolean;
  /** Health given back this tick. */
  heal: number;
}

export const NOTHING: Input = { hit: 0, pierce: false, heal: 0 };

export type Phase = "vulnerable" | "protected" | "down";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { health: params.maxHealth, protectLeft: 0, hurt: 0 };
}

export function phase(state: State): Phase {
  if (state.health <= 0) return "down";
  return state.protectLeft > 0 ? "protected" : "vulnerable";
}

/** Whether to draw the character this tick. Looks only at the time left; never use it to decide a hit. */
export function shown(state: State, params: Params): boolean {
  if (state.protectLeft <= 0) return true;
  return Math.floor(state.protectLeft * params.flickerRate * 2) % 2 === 0;
}

/** A number that is finite and above zero, or 0. */
function amount(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { health, protectLeft } = state;
  protectLeft = Math.max(0, protectLeft - amount(dt));
  let hurt = 0;
  if (health > 0) {
    health = Math.min(params.maxHealth, health + amount(input.heal));
    const hit = amount(input.hit);
    if (hit > 0 && (input.pierce || protectLeft <= 0)) {
      hurt = Math.min(hit, health);
      health -= hurt;
      // Only a hit that went through the normal way starts protection. A piercing hit leaves the window as it was.
      if (!input.pierce) protectLeft = params.protectTime;
    }
  }
  return { health, protectLeft, hurt };
}
