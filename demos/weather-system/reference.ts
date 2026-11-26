/* Weather: a sky that stays one way for a while, then eases into a neighbouring kind.

   Four kinds in a row: clear, cloudy, rain, storm. A change goes to a neighbour only, never jumps
   (no clear to storm), and a storm always passes through rain on its way out. How long a spell lasts
   is drawn between half and one and a half times meanDuration, but never less than fadeTime, so one
   fade has always finished before the next change starts. Fading is a blend between the old and the
   new weather, not a switch.

   Randomness comes in as two numbers from 0 up to (not including) 1 per step, which are used only on
   the step a change happens: `roll` picks the next kind, `spread` picks the length. The same numbers
   give the same sky, so a game can replay it, share it or save it. Time comes in as dt. After a long
   pause or a fast-forward there is one change at most, and the new spell starts from zero. */

export const KINDS = ["clear", "cloudy", "rain", "storm"] as const;
export type Kind = (typeof KINDS)[number];

export interface Params {
  /** Seconds a spell lasts on average. */
  meanDuration: number;
  /** Seconds a change takes to blend in. */
  fadeTime: number;
  /** How rainy the world is, 0 to 1. The chance that clouds lead to rain, and half that for rain to a storm. */
  wetBias: number;
}

export const DEFAULT_PARAMS: Params = { meanDuration: 180, fadeTime: 20, wetBias: 0.4 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  kind: Kind;
  /** What the sky was before the last change. The same as `kind` at the start. */
  previous: Kind;
  /** How far the blend from `previous` to `kind` has got, 0 to 1. */
  fade: number;
  /** Seconds in this spell. */
  age: number;
  /** Seconds this spell will last. */
  duration: number;
  /** The kind changed on this step. */
  changed: boolean;
}

export interface Input {
  /** From 0 up to, not including, 1. Picks the next kind. */
  roll: number;
  /** From 0 up to, not including, 1. Picks the length of the next spell. */
  spread: number;
}

/** How long a spell lasts: half to one and a half times the mean, and never shorter than a fade. */
export function lengthOf(params: Params, spread: number): number {
  return Math.max(params.fadeTime, params.meanDuration * (0.5 + spread));
}

/** The kind that follows, from where the roll falls. Only neighbours, and never the same kind. */
export function nextKind(kind: Kind, roll: number, params: Params): Kind {
  switch (kind) {
    case "clear":
      return "cloudy";
    case "cloudy":
      return roll < params.wetBias ? "rain" : "clear";
    case "rain":
      return roll < params.wetBias / 2 ? "storm" : "cloudy";
    case "storm":
      return "rain";
  }
}

/** Starts settled: the sky is clear and the first fade is already over. */
export function initialState(params: Params = DEFAULT_PARAMS, spread = 0.5): State {
  return { kind: "clear", previous: "clear", fade: 1, age: params.fadeTime, duration: lengthOf(params, spread), changed: false };
}

/** How much of each kind to show. The weights add up to 1. */
export function look(state: State): Record<Kind, number> {
  const weights: Record<Kind, number> = { clear: 0, cloudy: 0, rain: 0, storm: 0 };
  weights[state.previous] += 1 - state.fade;
  weights[state.kind] += state.fade;
  return weights;
}

/** Which state of the diagram in mechanic.json this is. */
export function phase(state: State): Kind {
  return state.kind;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const age = state.age + dt;
  // A spell as long as the fade ends on the step the fade would finish: that step shows the fade
  // complete, and the change comes on the next one, so no part of the old blend jumps away.
  if (age >= state.duration - TIMER_EPSILON && state.fade >= 1 - TIMER_EPSILON) {
    return {
      kind: nextKind(state.kind, input.roll, params),
      previous: state.kind,
      fade: 0,
      age: 0,
      duration: lengthOf(params, input.spread),
      changed: true,
    };
  }
  return { ...state, age, fade: Math.min(1, age / params.fadeTime), changed: false };
}
