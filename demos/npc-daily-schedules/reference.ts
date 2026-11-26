/* NPC daily schedules: a character who is somewhere different at different hours of the day.

   The timetable is a list of "from this hour, be at this place", sorted by hour. The entry that
   holds at a given hour is the last one that has started, and before the first entry of the day it is
   the last entry of the day before. The clock comes in as a value (hours, 0 up to 24), and so does
   whether the player is talking to the character.

   The character leaves early by travelHours so as to arrive when the entry starts. A conversation
   stops the walk. If it made the character late, the character hurries until arrival. A clock jump of
   more than skipHours, forward or back, puts the character straight where the timetable says. */

export interface Entry {
  /** The hour this entry starts, 0 up to 24. */
  start: number;
  place: string;
}

/** A small example day. Entries must be sorted by start and further apart than the walk. */
export const TIMETABLE: Entry[] = [
  { start: 6, place: "bakery" },
  { start: 12, place: "square" },
  { start: 14, place: "bakery" },
  { start: 19, place: "tavern" },
  { start: 23, place: "home" },
];

export interface Params {
  /** Game hours a walk between two places takes, and how early the character sets off. */
  travelHours: number;
  /** How many times faster the character walks when late. */
  hurryFactor: number;
  /** A clock jump above this many hours is a skip: the character does not walk the missed time. */
  skipHours: number;
}

export const DEFAULT_PARAMS: Params = { travelHours: 0.25, hurryFactor: 2, skipHours: 2 };

/** A walk that is this much of its length behind the clock counts as late. */
const LATE_MARGIN = 0.1;
/** Summing small hours leaves rounding error. */
const EPSILON = 1e-9;

export interface State {
  /** Index in the timetable of the place the character is at, or left last. */
  at: number;
  /** Index of the place the character walks to. The same as `at` when it is not walking. */
  heading: number;
  /** How far along the walk, 0 up to 1. */
  walk: number;
  /** The walk began or resumed behind the clock, so the character hurries. */
  late: boolean;
  /** The player is talking to the character. */
  talking: boolean;
  /** The clock at the last step, hours. */
  lastHour: number;
}

export interface Input {
  /** The clock, in hours. Values outside 0 up to 24 wrap round. */
  hour: number;
  /** The player is talking to the character. */
  talking: boolean;
}

export function wrap(hour: number): number {
  const h = hour % 24;
  return h < 0 ? h + 24 : h;
}

/** True if the entries are sorted, inside the day, and there is at least one. */
export function isValidTimetable(table: Entry[]): boolean {
  return table.length > 0 && table.every((e, i) => e.start >= 0 && e.start < 24 && (i === 0 || e.start > table[i - 1].start));
}

/** The entry that holds at this hour. Before the first start it is the last entry, from yesterday. */
export function dueIndex(hour: number, table: Entry[] = TIMETABLE): number {
  const h = wrap(hour);
  let found = table.length - 1;
  for (let i = 0; i < table.length; i++) if (table[i].start <= h + EPSILON) found = i;
  return found;
}

/** Where the character should be heading right now: the entry that will hold once the walk is done. */
export function wantedIndex(hour: number, params: Params, table: Entry[] = TIMETABLE): number {
  return dueIndex(wrap(hour) + params.travelHours, table);
}

/** How far along the walk to `heading` the clock says the character should be. */
export function expectedWalk(hour: number, heading: number, params: Params, table: Entry[] = TIMETABLE): number {
  const ahead = wrap(table[heading].start - hour);
  if (params.travelHours <= 0 || ahead > params.travelHours) return 1; // the start has passed
  return 1 - ahead / params.travelHours;
}

export function initialState(params: Params = DEFAULT_PARAMS, hour = 8, table: Entry[] = TIMETABLE): State {
  const at = dueIndex(hour, table);
  const heading = wantedIndex(hour, params, table);
  // Started in the middle of a walk: the character is as far along as the clock says.
  const walk = heading === at ? 0 : Math.min(expectedWalk(hour, heading, params, table), 1 - 1e-6);
  return { at, heading, walk, late: false, talking: false, lastHour: wrap(hour) };
}

/** Where to draw the character: a place, or the two places it is between and how far along. */
export function whereIs(state: State, table: Entry[] = TIMETABLE): { from: string; to: string; progress: number } {
  return { from: table[state.at].place, to: table[state.heading].place, progress: state.heading === state.at ? 0 : state.walk };
}

export type Phase = "working" | "walking" | "hurrying" | "talking";

/** Which state of the diagram in mechanic.json this is. */
export function phase(state: State): Phase {
  if (state.talking) return "talking";
  if (state.heading !== state.at) return state.late ? "hurrying" : "walking";
  return "working";
}

export function step(state: State, input: Input, params: Params, table: Entry[] = TIMETABLE): State {
  const hour = wrap(input.hour);
  const dh = wrap(hour - state.lastHour);
  const want = wantedIndex(hour, params, table);

  if (dh > params.skipHours) {
    return { at: want, heading: want, walk: 0, late: false, talking: input.talking, lastHour: hour };
  }
  if (input.talking) return { ...state, talking: true, lastHour: hour };

  let { at, heading, walk, late } = state;
  let moving = heading !== at;
  if (moving && state.talking) {
    // Behind the clock by more than a little, counted after this step's normal walk.
    const normal = params.travelHours > 0 ? dh / params.travelHours : 1;
    late = walk + normal < expectedWalk(hour, heading, params, table) - LATE_MARGIN;
  }

  if (!moving && at !== want) {
    if (params.travelHours <= 0) {
      at = heading = want;
    } else {
      // Set off. On time the character is where the clock says; late it starts from the beginning.
      const expected = expectedWalk(hour, want, params, table);
      heading = want;
      late = expected > LATE_MARGIN;
      walk = late ? 0 : expected;
      moving = true;
    }
  } else if (moving) {
    walk += (params.travelHours > 0 ? dh / params.travelHours : 1) * (late ? params.hurryFactor : 1);
    if (walk >= 1 - EPSILON) {
      at = heading;
      walk = 0;
      late = false;
    }
  }
  return { at, heading, walk, late: moving ? late : false, talking: false, lastHour: hour };
}
