/* Day-night cycle: one clock for the whole world. Real seconds turn into hours of the day; the hour
   decides how bright it is and which part of the day it is: night, dawn, day or dusk. Things that
   should happen at an hour (a shop opening, a lamp lighting) are on a schedule and fire once each
   time the clock passes their hour, however big the step was and also when the player sleeps through
   it. The player can pause the clock and can sleep through the night, which jumps to sunrise.

   The clock is the only thing that moves time. Light and phase are worked out from it, never added up
   separately, so they cannot drift away from it. */

export interface Params {
  /** Real seconds for one full day of 24 hours. */
  dayLength: number;
  /** Hour the sun comes up and dawn starts. */
  sunrise: number;
  /** Hour the sun is down and night starts. */
  sunset: number;
  /** Hours dawn and dusk each take. Cut down automatically if the day is too short for both. */
  twilight: number;
}

export const DEFAULT_PARAMS: Params = { dayLength: 600, sunrise: 6, sunset: 20, twilight: 1.5 };

/** A tick never moves the clock by more than a day, so a long stall cannot loop for ages. */
const MAX_HOURS_PER_TICK = 24;

export interface Entry {
  id: string;
  /** Hour of the day, 0 up to 24. */
  hour: number;
}

export const EXAMPLE_SCHEDULE: Entry[] = [
  { id: "market-opens", hour: 8 },
  { id: "lamps-light", hour: 19.5 },
  { id: "watch-changes", hour: 0 },
];

export type PhaseId = "night" | "dawn" | "day" | "dusk";
export type Outcome = "ok" | "ignored" | "refused";

export interface State {
  /** Hour of the day, 0 up to but not including 24. */
  time: number;
  /** Midnights passed since the start. */
  day: number;
  paused: boolean;
  phase: PhaseId;
  /** How bright it is, 0 (darkest) to 1 (full daylight). */
  light: number;
  schedule: Entry[];
  /** What the last action fired, in the order the clock passed them. */
  fired: string[];
  outcome: Outcome;
}

export type Action = { type: "tick"; dt: number } | { type: "sleep" } | { type: "pause" } | { type: "resume" };

/** The hours that make up the day, kept in order and with room for both twilights. */
function shape(params: Params): { rise: number; set: number; twilight: number } {
  const rise = Number.isFinite(params.sunrise) ? Math.min(Math.max(params.sunrise, 0), 23) : 6;
  const set = Number.isFinite(params.sunset) ? Math.min(Math.max(params.sunset, rise + 0.5), 24) : 20;
  const wanted = Number.isFinite(params.twilight) ? Math.max(params.twilight, 0.01) : 1;
  return { rise, set, twilight: Math.min(wanted, (set - rise) / 2) };
}

/** Which part of the day this hour is in. */
export function phaseAt(hour: number, params: Params): PhaseId {
  const { rise, set, twilight } = shape(params);
  if (hour < rise || hour >= set) return "night";
  if (hour < rise + twilight) return "dawn";
  if (hour < set - twilight) return "day";
  return "dusk";
}

const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/** How bright it is at this hour. Eased at both ends, so the light never jumps. */
export function lightAt(hour: number, params: Params): number {
  const { rise, set, twilight } = shape(params);
  if (hour < rise || hour >= set) return 0;
  return Math.min(smooth((hour - rise) / twilight), 1 - smooth((hour - (set - twilight)) / twilight));
}

function clean(schedule: readonly Entry[]): Entry[] {
  return schedule
    .filter((e) => Number.isFinite(e.hour))
    .map((e) => ({ id: e.id, hour: ((e.hour % 24) + 24) % 24 }));
}

export function initialState(params: Params = DEFAULT_PARAMS, startHour = 8, schedule: readonly Entry[] = EXAMPLE_SCHEDULE): State {
  const time = Number.isFinite(startHour) ? ((startHour % 24) + 24) % 24 : 8;
  return { time, day: 0, paused: false, phase: phaseAt(time, params), light: lightAt(time, params), schedule: clean(schedule), fired: [], outcome: "ok" };
}

/** The same phase the diagram shows. */
export const phase = (s: State): PhaseId => s.phase;

/** Moves the clock to this absolute hour (counted from the start of the current day, may pass 24). An
    entry fires once for each time its hour lies after the old time and at or before the new one. */
function advanceTo(state: State, total: number, params: Params): State {
  const from = state.time;
  const crossings: { at: number; id: string }[] = [];
  for (const e of state.schedule) {
    const first = Math.floor((from - e.hour) / 24) + 1;
    const last = Math.floor((total - e.hour) / 24);
    for (let k = first; k <= last; k++) crossings.push({ at: e.hour + 24 * k, id: e.id });
  }
  crossings.sort((a, b) => a.at - b.at);
  const wraps = Math.floor(total / 24);
  const raw = total - wraps * 24;
  const time = raw >= 0 && raw < 24 ? raw : 0;
  return { ...state, time, day: state.day + wraps, phase: phaseAt(time, params), light: lightAt(time, params), fired: crossings.map((c) => c.id), outcome: "ok" };
}

export function reduce(state: State, action: Action, params: Params): State {
  const same = (outcome: Outcome): State => ({ ...state, fired: [], outcome });
  switch (action.type) {
    case "tick": {
      if (state.paused) return same("ignored");
      const seconds = Number.isFinite(action.dt) ? Math.max(0, action.dt) : 0;
      const length = Number.isFinite(params.dayLength) ? Math.max(params.dayLength, 1) : 600;
      const hours = Math.min((seconds * 24) / length, MAX_HOURS_PER_TICK);
      return advanceTo(state, state.time + hours, params);
    }
    case "sleep": {
      if (state.paused || state.phase !== "night") return same("refused");
      const { rise, set } = shape(params);
      // Before midnight the sunrise is on the next day.
      return advanceTo(state, state.time >= set ? rise + 24 : rise, params);
    }
    case "pause":
      return state.paused ? same("ignored") : { ...state, paused: true, fired: [], outcome: "ok" };
    case "resume":
      return state.paused ? { ...state, paused: false, fired: [], outcome: "ok" } : same("ignored");
  }
}
