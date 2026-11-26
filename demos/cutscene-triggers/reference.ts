/* Cutscene triggers: a zone in the world that, when the player is inside and a condition holds, takes
   control away and plays a scene. Five rules decide whether it behaves.

   1. A scene that is skipped counts exactly like one that played to the end. The game gets the same
      "this scene is over" answer either way and applies the scene's results (flags set, items
      handed over) in both cases, so a skip can never leave the story half done.
   2. Skipping is allowed only after a short time, so a player mashing a button in a fight does not
      skip a scene they never saw. A press that comes too early is dropped, not remembered.
   3. A scene that may play more than once needs the player to leave the zone before it can start
      again. Without that, a player standing in the zone when it ends would see it again at once.
   4. Leaving the zone, or the condition turning false, does not stop a scene that has begun.
   5. Control always comes back: a scene always ends at its length, whatever else happens.

   Only the number of finished plays is saved. A save made during a scene has not counted it, so the
   scene plays again after loading, which is what the player expects. Time comes in as a value. */

export interface Params {
  /** How long the scene runs, s. */
  length: number;
  /** How long into the scene a skip is accepted, s. */
  skipAfter: number;
  /** How many times the scene may play in all. */
  maxPlays: number;
}

export const DEFAULT_PARAMS: Params = { length: 6, skipAfter: 1, maxPlays: 1 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export type Outcome = "none" | "started" | "finished" | "skipped";

export interface State {
  /** A scene is running. The player has no control while it is. */
  playing: boolean;
  /** How long the running scene has gone on, s. */
  elapsed: number;
  /** Scenes that ended, by running out or by a skip. This is what a save keeps. */
  played: number;
  /** The scene ended while the player stood in the zone, who must leave before it can start again. */
  needLeave: boolean;
  /** What this tick did. "finished" and "skipped" both mean: apply the scene's results now. */
  outcome: Outcome;
}

export interface Input {
  /** The player is inside the zone. */
  inZone: boolean;
  /** Whatever else the scene needs holds, such as a story flag. */
  conditionMet: boolean;
  /** The player pressed skip. */
  skip: boolean;
}

export type Phase = "armed" | "playing" | "spent" | "done";

export function initialState(_params: Params = DEFAULT_PARAMS, played = 0): State {
  return { playing: false, elapsed: 0, played: Math.max(0, Math.floor(played)), needLeave: false, outcome: "none" };
}

export function phase(state: State, params: Params): Phase {
  if (state.playing) return "playing";
  if (state.played >= params.maxPlays) return "done";
  return state.needLeave ? "spent" : "armed";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.playing) {
    const elapsed = state.elapsed + dt;
    const over = elapsed >= params.length - TIMER_EPSILON;
    const skipped = !over && input.skip && elapsed >= params.skipAfter - TIMER_EPSILON;
    if (!over && !skipped) return { ...state, elapsed, outcome: "none" };
    return { playing: false, elapsed: 0, played: state.played + 1, needLeave: input.inZone, outcome: over ? "finished" : "skipped" };
  }

  if (state.played >= params.maxPlays) return { ...state, outcome: "none" };
  const needLeave = state.needLeave && input.inZone;
  if (!needLeave && input.inZone && input.conditionMet) return { ...state, playing: true, elapsed: 0, needLeave: false, outcome: "started" };
  return { ...state, needLeave, outcome: "none" };
}
