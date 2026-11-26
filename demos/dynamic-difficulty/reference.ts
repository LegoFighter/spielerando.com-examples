/* Dynamic difficulty: the game watches how the player is doing and moves the difficulty one small
   step at a time, within limits, toward a win rate it aims for.

   The rules that keep it from misbehaving. The game remembers recent results as a running average
   that forgets old ones at a steady rate, so one bad fight does not count as much as a bad hour.
   It does not judge until it has seen enough results since the last change, and after a change the
   average is set back to the target, so it takes a whole new run of results to move again: that is
   what stops it swinging up and down. There are two bands, one below the target for struggling and
   one above for coasting, with a gap between them where nothing happens. Difficulty never goes
   past the easiest or the hardest level, and a returning player keeps their level but not their
   streak.

   `phase` names where the watching is, for the model in mechanic.json. */

export interface Params {
  /** The win rate the game aims for, from 0 to 1. */
  target: number;
  /** How far the average may stray from the target before the game reacts. */
  tolerance: number;
  /** How much each new result counts in the average, from 0 to 1. */
  alpha: number;
  /** Results needed since the last change before the game judges again. */
  minResults: number;
  /** How many steps below normal the difficulty may go. */
  maxEase: number;
  /** How many steps above normal the difficulty may go. */
  maxToughen: number;
  /** How much stronger the enemies get with each step up. */
  stepSize: number;
}

export const DEFAULT_PARAMS: Params = { target: 0.7, tolerance: 0.2, alpha: 0.2, minResults: 6, maxEase: 3, maxToughen: 2, stepSize: 0.1 };

export interface State {
  /** Steps from normal: negative is easier, positive is harder. */
  level: number;
  /** Running average of results: 1 is all wins. */
  average: number;
  /** Results seen since the last change, the start or a return. */
  samples: number;
}

export type Action = { type: "result"; won: boolean } | { type: "resume" };

export type Phase = "settling" | "watching" | "easiest" | "hardest";

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { level: 0, average: params.target, samples: 0 };
}

export function phase(state: State, params: Params = DEFAULT_PARAMS): Phase {
  if (state.samples < params.minResults) return "settling";
  if (state.level <= -params.maxEase) return "easiest";
  if (state.level >= params.maxToughen) return "hardest";
  return "watching";
}

/** How strong the enemies are at this level: 1 at normal, the same factor for each step. */
export function strength(level: number, params: Params): number {
  return (1 + params.stepSize) ** level;
}

export function reduce(state: State, action: Action, params: Params = DEFAULT_PARAMS): State {
  if (action.type === "resume") return { ...state, average: params.target, samples: 0 };
  const average = state.average + params.alpha * ((action.won ? 1 : 0) - state.average);
  const samples = state.samples + 1;
  if (samples >= params.minResults) {
    if (average < params.target - params.tolerance && state.level > -params.maxEase) return { level: state.level - 1, average: params.target, samples: 0 };
    if (average > params.target + params.tolerance && state.level < params.maxToughen) return { level: state.level + 1, average: params.target, samples: 0 };
  }
  return { level: state.level, average, samples };
}
