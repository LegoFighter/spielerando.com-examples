/* Autosave: the game writes the player's progress by itself, so a crash or a closed window costs
   little. It waits until the player has stopped changing things for a moment, never waits longer
   than a set time however busy the player is, and only starts at a calm moment. Leaving the game
   saves at once. A write that fails or hangs is tried again after a wait that grows. `phase`
   names where the saving is, for the model in mechanic.json.

   The game does the actual writing. `step` only says when to start (`write` is true on that
   tick) and the game reports back with `result`. */

export interface Params {
  /** Quiet time after the last change before saving, s. */
  settleTime: number;
  /** The longest a change may stay unwritten once the moment is calm, s. */
  maxUnsaved: number;
  /** Wait after a failed write, s. It is multiplied by the number of failures in a row, up to 6. */
  retryDelay: number;
  /** A write that has not answered after this long counts as failed, s. */
  writeTimeout: number;
}

export const DEFAULT_PARAMS: Params = { settleTime: 3, maxUnsaved: 60, retryDelay: 5, writeTimeout: 10 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;
/** The wait after a failure grows with each failure in a row, up to this many times the base. */
const MAX_BACKOFF = 6;

export interface State {
  /** The last good write does not hold everything. Stays true while a write is running. */
  dirty: boolean;
  /** A write is running. */
  saving: boolean;
  /** The player changed something after the running write began. */
  changedDuringWrite: boolean;
  /** Time since the last change, s. */
  idleFor: number;
  /** Time since the oldest change the last good write does not hold, s. Zero while nothing is unsaved. */
  unsavedFor: number;
  /** Time since the first change made after the running write began, s. Zero when there is none. */
  pendingFor: number;
  /** Time left before a failed write is tried again, s. */
  retryLeft: number;
  /** Time left before the running write counts as failed, s. */
  writeLeft: number;
  /** Failed writes in a row. */
  failures: number;
  /** Good writes so far. */
  saves: number;
  /** True on the one tick the game should start writing. */
  write: boolean;
}

export interface Input {
  /** Something worth saving changed this tick. */
  changed: boolean;
  /** A calm moment: no fight, no jump in the air, no loading. */
  safe: boolean;
  /** The player is leaving: quitting, pausing to the menu or closing the window. */
  leaving: boolean;
  /** What the game's running write reported this tick. */
  result: "none" | "ok" | "failed";
}

export function initialState(): State {
  return { dirty: false, saving: false, changedDuringWrite: false, idleFor: 0, unsavedFor: 0, pendingFor: 0, retryLeft: 0, writeLeft: 0, failures: 0, saves: 0, write: false };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { dirty, saving, changedDuringWrite, failures, saves } = state;
  let idleFor = state.idleFor + dt;
  let unsavedFor = dirty ? state.unsavedFor + dt : 0;
  let pendingFor = changedDuringWrite ? state.pendingFor + dt : 0;
  let retryLeft = Math.max(0, state.retryLeft - dt);
  let writeLeft = Math.max(0, state.writeLeft - dt);

  if (saving) {
    const timedOut = input.result === "none" && writeLeft <= TIMER_EPSILON;
    if (input.result === "ok") {
      saving = false;
      saves += 1;
      failures = 0;
      // A change made during the write has been waiting since it was made, not since the write ended.
      unsavedFor = changedDuringWrite ? pendingFor : 0;
      retryLeft = 0;
      dirty = changedDuringWrite;
      changedDuringWrite = false;
    } else if (input.result === "failed" || timedOut) {
      saving = false;
      failures += 1;
      changedDuringWrite = false;
      retryLeft = params.retryDelay * Math.min(failures, MAX_BACKOFF);
    }
  }

  if (input.changed) {
    if (!dirty) unsavedFor = 0;
    dirty = true;
    idleFor = 0;
    if (saving && !changedDuringWrite) pendingFor = 0;
    if (saving) changedDuringWrite = true;
  }

  const calm = retryLeft <= TIMER_EPSILON && input.safe && (idleFor >= params.settleTime - TIMER_EPSILON || unsavedFor >= params.maxUnsaved - TIMER_EPSILON);
  const write = dirty && !saving && (input.leaving || calm);
  if (write) {
    saving = true;
    writeLeft = params.writeTimeout;
    changedDuringWrite = false;
  }
  return { dirty, saving, changedDuringWrite, idleFor, unsavedFor, pendingFor, retryLeft, writeLeft, failures, saves, write };
}

export function phase(state: State): "clean" | "dirty" | "saving" | "retrying" {
  if (state.saving) return "saving";
  if (!state.dirty) return "clean";
  return state.retryLeft > 0 ? "retrying" : "dirty";
}
