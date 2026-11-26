/* Procedural dungeons: a dungeon made from a seed number. The same seed and the same settings always
   give the same dungeon. Making one is a short job in four parts, and each call of `step` does one
   small piece of it, so a game can spread the work over frames and save it half-done:

     placing   rooms are dropped at random places and kept if they do not touch another room
     linking   rooms are joined left to right, so everything is connected, plus one extra loop
     checking  the dungeon is drawn and tested: all of it reachable, enough rooms, the exit far enough
     ready     done

   A dungeon that fails the check is thrown away and made again with the next numbers from the same
   random sequence, not a new seed. After `maxAttempts` failures a plain, safe dungeon is used, so the
   job always ends. Randomness is a value inside the state, never the clock or a global generator. */

export interface Params {
  /** Width of the dungeon, cells. */
  width: number;
  /** Height of the dungeon, cells. */
  height: number;
  /** How many rooms to try for. */
  roomCount: number;
  /** The biggest side of a room, cells. Rooms are at least 3 on a side. */
  maxRoomSize: number;
  /** How far, along the paths, the exit must be from the start, cells. */
  minExitDistance: number;
  /** How many dungeons to try before the plain one is used. */
  maxAttempts: number;
}

export const DEFAULT_PARAMS: Params = { width: 40, height: 24, roomCount: 8, maxRoomSize: 8, minExitDistance: 25, maxAttempts: 20 };

const MIN_ROOM = 3;
/** Placing tries per wanted room before the placing is over. */
const TRIES_PER_ROOM = 30;

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PhaseId = "placing" | "linking" | "checking" | "ready";

export interface State {
  phase: PhaseId;
  seed: number;
  /** Where the random sequence is. A number, so the state can be saved and continued. */
  rng: number;
  /** Which try this is, from 1. */
  attempt: number;
  rooms: Room[];
  /** Placing tries used in this attempt. */
  tries: number;
  /** Pairs of room numbers joined by a corridor. */
  links: [number, number][];
  /** Rows of "#" (wall) and "." (floor). Empty until the dungeon is ready. */
  grid: string[];
  /** Room numbers of the start and the exit, or -1 before the dungeon is ready. */
  start: number;
  exit: number;
  /** The plain dungeon was used because every try failed. */
  fallback: boolean;
}

/** The next number from 0 up to but not including 1, and the new place in the sequence. */
function next(rng: number): [number, number] {
  const s = (rng + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

/** A whole number from lo to hi, both included. */
function pickInt(rng: number, lo: number, hi: number): [number, number] {
  const [v, rng2] = next(rng);
  return [lo + Math.floor(v * (hi - lo + 1)), rng2];
}

/** The settings as whole numbers that fit together. */
function shape(params: Params) {
  const whole = (v: number, fallback: number) => (Number.isFinite(v) ? Math.floor(v) : fallback);
  const width = Math.max(MIN_ROOM + 2, whole(params.width, 40));
  const height = Math.max(MIN_ROOM + 2, whole(params.height, 24));
  return {
    width,
    height,
    roomCount: Math.max(2, whole(params.roomCount, 8)),
    // A room has to fit inside the walls at the edge.
    maxRoom: Math.max(MIN_ROOM, Math.min(whole(params.maxRoomSize, 8), width - 2, height - 2)),
    minExit: Math.max(0, whole(params.minExitDistance, 0)),
    attempts: Math.max(1, whole(params.maxAttempts, 1)),
  };
}

export function initialState(_params: Params = DEFAULT_PARAMS, seed = 1): State {
  const s = Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 0;
  return { phase: "placing", seed: s, rng: s, attempt: 1, rooms: [], tries: 0, links: [], grid: [], start: -1, exit: -1, fallback: false };
}

/** The same phase the diagram shows. */
export const phase = (s: State): PhaseId => s.phase;

const center = (r: Room): [number, number] => [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)];

/** Whether two rooms touch or overlap, counting one cell of wall between them as too close. */
function touches(a: Room, b: Room): boolean {
  return a.x - 1 < b.x + b.w && b.x - 1 < a.x + a.w && a.y - 1 < b.y + b.h && b.y - 1 < a.y + a.h;
}

/** Draws rooms and corridors. A corridor goes sideways from one room's middle, then up or down. */
export function carve(rooms: readonly Room[], links: readonly (readonly [number, number])[], width: number, height: number): string[] {
  const cells = Array.from({ length: height }, () => Array<string>(width).fill("#"));
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) cells[y][x] = ".";
  for (const [i, j] of links) {
    const [ax, ay] = center(rooms[i]);
    const [bx, by] = center(rooms[j]);
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) cells[ay][x] = ".";
    for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) cells[y][bx] = ".";
  }
  return cells.map((row) => row.join(""));
}

/** Steps from a cell to every cell that can be reached over floor; -1 where it cannot. */
export function distances(grid: readonly string[], from: [number, number]): number[][] {
  const dist = grid.map((row) => Array<number>(row.length).fill(-1));
  if (grid[from[1]]?.[from[0]] !== ".") return dist;
  dist[from[1]][from[0]] = 0;
  const queue: [number, number][] = [from];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (grid[ny]?.[nx] === "." && dist[ny][nx] === -1) {
        dist[ny][nx] = dist[y][x] + 1;
        queue.push([nx, ny]);
      }
    }
  }
  return dist;
}

/** The plain dungeon: a row of small rooms joined in a line. It needs no luck, so it always works. */
function plain(params: Params): { rooms: Room[]; links: [number, number][] } {
  const p = shape(params);
  const count = Math.max(2, Math.min(p.roomCount, Math.floor((p.width - 2) / (MIN_ROOM + 2))));
  const y = Math.max(1, Math.floor(p.height / 2) - 1);
  const rooms = Array.from({ length: count }, (_, i): Room => ({ x: 1 + i * (MIN_ROOM + 2), y, w: MIN_ROOM, h: MIN_ROOM }));
  return { rooms, links: rooms.slice(1).map((_, i): [number, number] => [i, i + 1]) };
}

function finish(s: State, rooms: Room[], links: [number, number][], params: Params, fallback: boolean): State {
  const p = shape(params);
  const grid = carve(rooms, links, p.width, p.height);
  const dist = distances(grid, center(rooms[0]));
  let exit = 0;
  rooms.forEach((r, i) => {
    const [x, y] = center(r);
    if (dist[y][x] > dist[center(rooms[exit])[1]][center(rooms[exit])[0]]) exit = i;
  });
  return { ...s, phase: "ready", rooms, links, grid, start: 0, exit, fallback };
}

/** Whether a drawn dungeon is good: every floor cell reachable, enough rooms, and the exit far enough. */
export function isGood(rooms: readonly Room[], links: readonly (readonly [number, number])[], params: Params): boolean {
  const p = shape(params);
  if (rooms.length < Math.max(2, Math.ceil(p.roomCount * 0.6))) return false;
  const grid = carve(rooms, links, p.width, p.height);
  const dist = distances(grid, center(rooms[0]));
  const unreached = grid.some((row, y) => [...row].some((c, x) => c === "." && dist[y][x] === -1));
  if (unreached) return false;
  const far = Math.max(...rooms.map((r) => dist[center(r)[1]][center(r)[0]]));
  return far >= p.minExit;
}

/** Does one small piece of the job and returns the new state. A ready dungeon stays as it is. */
export function step(s: State, params: Params): State {
  const p = shape(params);
  switch (s.phase) {
    case "ready":
      return s;
    case "placing": {
      let rng = s.rng;
      let w: number;
      let h: number;
      let x: number;
      let y: number;
      [w, rng] = pickInt(rng, MIN_ROOM, p.maxRoom);
      [h, rng] = pickInt(rng, MIN_ROOM, p.maxRoom);
      [x, rng] = pickInt(rng, 1, p.width - w - 1);
      [y, rng] = pickInt(rng, 1, p.height - h - 1);
      const room: Room = { x, y, w, h };
      const rooms = s.rooms.some((r) => touches(r, room)) ? s.rooms : [...s.rooms, room];
      const tries = s.tries + 1;
      const done = rooms.length >= p.roomCount || tries >= p.roomCount * TRIES_PER_ROOM;
      // Numbering the rooms from left to right makes joining them in a line cheap and tidy.
      return { ...s, rng, rooms: done ? [...rooms].sort((a, b) => a.x - b.x || a.y - b.y) : rooms, tries, phase: done ? "linking" : "placing" };
    }
    case "linking": {
      const n = s.rooms.length;
      const wanted = Math.max(0, n - 1) + (n >= 4 ? 1 : 0);
      let links = s.links;
      let rng = s.rng;
      if (links.length < wanted) {
        if (links.length < n - 1) links = [...links, [links.length, links.length + 1]];
        else {
          // One extra corridor between two rooms that are not neighbours in the line makes a loop.
          let a: number;
          let b: number;
          [a, rng] = pickInt(rng, 0, n - 3);
          [b, rng] = pickInt(rng, a + 2, n - 1);
          links = [...links, [a, b]];
        }
      }
      return { ...s, rng, links, phase: links.length >= wanted ? "checking" : "linking" };
    }
    case "checking": {
      if (s.rooms.length >= 2 && isGood(s.rooms, s.links, params)) return finish(s, s.rooms, s.links, params, false);
      if (s.attempt >= p.attempts) {
        const safe = plain(params);
        return finish(s, safe.rooms, safe.links, params, true);
      }
      // Try again from the next number in the same sequence.
      return { ...s, phase: "placing", attempt: s.attempt + 1, rooms: [], tries: 0, links: [] };
    }
  }
}

/** Runs the job to the end. `limit` stops a mistake from looping for ever. */
export function generate(seed: number, params: Params = DEFAULT_PARAMS, limit = 1_000_000): State {
  let s = initialState(params, seed);
  for (let i = 0; i < limit && s.phase !== "ready"; i++) s = step(s, params);
  return s;
}
