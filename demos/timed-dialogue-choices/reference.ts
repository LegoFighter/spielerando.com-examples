/* Timed dialogue choices: a line is spoken, then the answers appear and a clock starts. The player
   picks before it runs out, or the default answer (or silence) is taken. The clock starts only when the
   answers are on screen, longer lines give more time, the game pausing stops it, and the player's
   press always counts before the clock on the same frame.

   Time comes in as `dt` in seconds. There is no randomness. */

export interface Params {
  /** Time every question gets, s. */
  baseSeconds: number;
  /** Extra time for each word of the line, s. */
  secondsPerWord: number;
  /** The most time before scaling, s. A very long line cannot give more. */
  maxSeconds: number;
  /** Multiplies the time. For players who need longer. */
  timeScale: number;
  /** The last part of the time that counts as running low, as a share of the whole. */
  warnFraction: number;
  /** 1: the clock runs. 0: the player may take as long as they like. */
  timerOn: number;
}

export const DEFAULT_PARAMS: Params = { baseSeconds: 4, secondsPerWord: 0.25, maxSeconds: 20, timeScale: 1, warnFraction: 0.25, timerOn: 1 };

/** Summing dt leaves rounding error: the clock counts as run out below this. */
const TIME_EPSILON = 1e-9;

export type Phase = "idle" | "reading" | "open" | "urgent" | "paused" | "chosen" | "timedout";

export interface State {
  status: "idle" | "reading" | "open" | "chosen" | "timedout";
  paused: boolean;
  /** Does a clock run on this question. */
  timed: boolean;
  /** Time the question was given, s. */
  total: number;
  /** Time left, s. */
  remaining: number;
  /** From this much time left on, the clock counts as running low, s. */
  warnAt: number;
  choices: number;
  /** The answer taken when time runs out, or null for silence. */
  defaultIndex: number | null;
  /** The answer that was taken, or null for silence or nothing yet. */
  picked: number | null;
  pickedBy: "player" | "time" | null;
  outcome: "ok" | "refused" | "ignored";
}

export type Action =
  | { type: "show"; words: number; choices: number; defaultIndex?: number }
  | { type: "shown" }
  | { type: "tick"; dt: number }
  | { type: "pick"; index: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "close" };

/** The time a line gets: the base plus time for its words, held to the ceiling, then scaled. A broken
    word count counts as no words. */
export function duration(words: number, params: Params): number {
  const w = Number.isFinite(words) ? Math.max(0, words) : 0;
  return Math.min(params.maxSeconds, params.baseSeconds + params.secondsPerWord * w) * params.timeScale;
}

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { status: "idle", paused: false, timed: true, total: 0, remaining: 0, warnAt: 0, choices: 0, defaultIndex: null, picked: null, pickedBy: null, outcome: "ok" };
}

/** Which state of the diagram the question is in. */
export function phase(state: State): Phase {
  if (state.status === "open") {
    if (state.paused) return "paused";
    return state.timed && state.remaining <= state.warnAt + TIME_EPSILON ? "urgent" : "open";
  }
  return state.status;
}

export function reduce(state: State, action: Action, params: Params): State {
  const refuse = (): State => ({ ...state, outcome: "refused" });
  const ignore = (): State => ({ ...state, outcome: "ignored" });
  const done = (over: Partial<State>): State => ({ ...state, ...over, outcome: "ok" });

  switch (action.type) {
    case "show": {
      if (state.status === "reading" || state.status === "open") return refuse();
      if (!Number.isInteger(action.choices) || action.choices < 1) return ignore();
      const total = duration(action.words, params);
      const defaultIndex = Number.isInteger(action.defaultIndex) && (action.defaultIndex as number) >= 0 && (action.defaultIndex as number) < action.choices ? (action.defaultIndex as number) : null;
      return done({ status: "reading", paused: false, timed: params.timerOn >= 1, total, remaining: total, warnAt: total * params.warnFraction, choices: action.choices, defaultIndex, picked: null, pickedBy: null });
    }
    case "shown":
      // The clock starts here, not when the line starts.
      return state.status === "reading" ? done({ status: "open" }) : ignore();
    case "tick": {
      if (state.status !== "open" || state.paused || !state.timed) return ignore();
      if (!Number.isFinite(action.dt) || action.dt <= 0) return ignore();
      const remaining = state.remaining - action.dt;
      if (remaining <= TIME_EPSILON) return done({ status: "timedout", remaining: 0, picked: state.defaultIndex, pickedBy: "time" });
      return done({ remaining });
    }
    case "pick": {
      if (state.status !== "open" || state.paused) return refuse();
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= state.choices) return ignore();
      return done({ status: "chosen", picked: action.index, pickedBy: "player" });
    }
    case "pause":
      return state.status === "open" && !state.paused ? done({ paused: true }) : ignore();
    case "resume":
      return state.status === "open" && state.paused ? done({ paused: false }) : ignore();
    case "close":
      return state.status === "chosen" || state.status === "timedout" ? { ...initialState(params), outcome: "ok" } : refuse();
  }
}
