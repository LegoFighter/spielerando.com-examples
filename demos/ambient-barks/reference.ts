/* Ambient barks: the short unprompted lines characters call out ("Mind the step!", "Rain again."). A
   game event offers a pool of lines; the character speaks one, or stays quiet. Four rules keep it
   from getting tiring.

   1. A character says one line at a time. An event that arrives while a line is showing is dropped,
      not queued: a queue plays stale lines long after the moment has gone.
   2. After a line there is a silence, counted from the end of the line.
   3. A line only plays when a dice roll passes. A failed roll also starts a (shorter) wait, so an
      event that fires every frame, such as "player is nearby", is not rolled sixty times a second.
   4. The last few lines are not repeated while there is something else to say.

   Time, the dice roll and the pick all come in as values. Line ids are numbers the game chooses; the
   same id means the same line wherever it appears, so the memory works across different pools. */

export interface Params {
  /** How long a line stays on screen or in the air, s. */
  lineDuration: number;
  /** Silence after a line ends, s. */
  cooldown: number;
  /** Wait after a failed roll before the next roll, s. */
  retryDelay: number;
  /** The chance a roll passes, from 0 to 1. */
  talkChance: number;
  /** How many of the last lines are not repeated. */
  memory: number;
}

export const DEFAULT_PARAMS: Params = { lineDuration: 2.5, cooldown: 8, retryDelay: 3, talkChance: 0.5, memory: 3 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  /** The line being said, or null. */
  line: number | null;
  /** Time left on the line, s. */
  lineLeft: number;
  /** Time left before the next line or roll is allowed, s. */
  cooldownLeft: number;
  /** The latest lines said, oldest first, at most `memory`. */
  recent: number[];
  /** A new line began in this tick. */
  started: boolean;
}

export interface Input {
  /** The game event happened this tick. */
  trigger: boolean;
  /** The ids of the lines that fit this event. */
  pool: readonly number[];
  /** The dice roll, from 0 up to just under 1. */
  roll: number;
  /** A second roll, from 0 up to just under 1, that picks the line. */
  pick: number;
}

export type Phase = "ready" | "speaking" | "cooldown";

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { line: null, lineLeft: 0, cooldownLeft: 0, recent: [], started: false };
}

export function phase(state: State): Phase {
  if (state.line !== null) return "speaking";
  return state.cooldownLeft > TIMER_EPSILON ? "cooldown" : "ready";
}

/** The lines that may be said now: not among the recent ones given, and if that leaves nothing, anything
    but the line just said. A pool of one line is the only case that repeats. */
export function candidates(pool: readonly number[], recent: readonly number[]): number[] {
  const unique = [...new Set(pool)];
  const fresh = unique.filter((id) => !recent.includes(id));
  if (fresh.length > 0) return fresh;
  const last = recent.at(-1);
  const notLast = unique.filter((id) => id !== last);
  return notLast.length > 0 ? notLast : unique;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { line, lineLeft, cooldownLeft } = state;
  const { recent } = state;

  // Time passes first. A line that ends in this tick starts a full silence.
  if (line !== null) {
    lineLeft = Math.max(0, lineLeft - dt);
    if (lineLeft <= TIMER_EPSILON) {
      line = null;
      lineLeft = 0;
      cooldownLeft = params.cooldown;
    }
  } else {
    cooldownLeft = Math.max(0, cooldownLeft - dt);
  }
  const quiet = { line, lineLeft, cooldownLeft, recent, started: false };

  const free = line === null && cooldownLeft <= TIMER_EPSILON;
  const hasLines = input.pool.length > 0;
  if (!input.trigger || !free || !hasLines || !Number.isFinite(input.roll)) return quiet;

  if (!(input.roll < params.talkChance)) return { ...quiet, cooldownLeft: params.retryDelay };

  const keep = Math.max(0, Math.floor(params.memory));
  const options = candidates(input.pool, memoryOf(recent, keep));
  const pick = Number.isFinite(input.pick) ? Math.min(Math.max(input.pick, 0), 1) : 0;
  const chosen = options[Math.min(Math.floor(pick * options.length), options.length - 1)];
  const kept = keep > 0 ? [...recent, chosen].slice(-keep) : [];
  return { line: chosen, lineLeft: params.lineDuration, cooldownLeft: 0, recent: kept, started: true };
}

function memoryOf(recent: readonly number[], memory: number): number[] {
  return memory > 0 ? recent.slice(-memory) : [];
}
