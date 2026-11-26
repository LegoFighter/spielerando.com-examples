/* Minimap and fog of war: the map starts hidden. Every cell is unseen, seen right now, or
   remembered (seen once, out of sight now). What the player sees depends on where they stand, how
   far they can see and what blocks the view. A remembered cell shows what it looked like when it was
   last seen, which can be out of date. The minimap is a window around the player that shows each cell
   by its fog.

   Cells are tiles in rows of text: "#" a wall, "." a floor, "+" a closed door. Walls and closed
   doors block sight and movement. Fog only ever lifts: a seen cell is never unseen again, until a new run starts and wipes the memory. */

export interface Params {
  /** How far the player sees, in cells. */
  sightRadius: number;
  /** How many cells the minimap shows on each side of the player. */
  mapRadius: number;
  /** How far a map scroll uncovers around the player, in cells. Zero turns scrolls off. */
  scoutRadius: number;
}

export const DEFAULT_PARAMS: Params = { sightRadius: 5, mapRadius: 8, scoutRadius: 12 };

export const EXAMPLE_TILES: string[] = [
  "############",
  "#....#.....#",
  "#....#.###.#",
  "#....+.#.#.#",
  "#....#.#.#.#",
  "#......#...#",
  "############",
];

export type Fog = "unseen" | "visible" | "remembered";
export type Outcome = "ok" | "ignored" | "refused";
export type Point = [number, number];

export interface State {
  /** What is really there, rows of tiles. */
  tiles: string[];
  /** What the player last saw in each cell; a space where nothing was ever seen. */
  memory: string[];
  /** Cells in sight right now. */
  visible: boolean[][];
  player: Point;
  /** Where a new run puts the player. */
  start: Point;
  /** The one cell the diagram follows. */
  watch: Point;
  outcome: Outcome;
}

export type Action =
  | { type: "move"; dx: number; dy: number }
  | { type: "change"; x: number; y: number; tile: string }
  | { type: "scroll" }
  | { type: "restart" };

const OPAQUE = "#+";
const TILES = "#.+";

const inside = (tiles: readonly string[], x: number, y: number) => y >= 0 && y < tiles.length && x >= 0 && x < tiles[y].length;
const opaque = (tiles: readonly string[], x: number, y: number) => !inside(tiles, x, y) || OPAQUE.includes(tiles[y][x]);

/** The cells on the straight line from a to b, both ends included (Bresenham). */
function line(a: Point, b: Point): Point[] {
  const cells: Point[] = [];
  let [x, y] = a;
  const dx = Math.abs(b[0] - x);
  const dy = -Math.abs(b[1] - y);
  const sx = x < b[0] ? 1 : -1;
  const sy = y < b[1] ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    cells.push([x, y]);
    if (x === b[0] && y === b[1]) return cells;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Whether a can see b. A wall in between blocks the view, and so does a diagonal gap between two
    walls. The line is always drawn from the same end, so a sees b exactly when b sees a. */
export function canSee(tiles: readonly string[], a: Point, b: Point): boolean {
  const [from, to] = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [a, b] : [b, a];
  const cells = line(from, to);
  for (let i = 1; i < cells.length; i++) {
    const [px, py] = cells[i - 1];
    const [qx, qy] = cells[i];
    if (px !== qx && py !== qy && opaque(tiles, qx, py) && opaque(tiles, px, qy)) return false;
    // The cell where the line ends is seen even if it is a wall: that is the wall's face.
    if (i < cells.length - 1 && opaque(tiles, qx, qy)) return false;
  }
  return true;
}

function look(tiles: readonly string[], player: Point, radius: number): boolean[][] {
  const r = Math.max(0, Number.isFinite(radius) ? radius : 0);
  return tiles.map((row, y) =>
    [...row].map((_, x) => (x - player[0]) ** 2 + (y - player[1]) ** 2 <= r * r && canSee(tiles, player, [x, y])),
  );
}

/** Writes what is in sight into the memory. */
function remember(tiles: readonly string[], memory: readonly string[], visible: boolean[][]): string[] {
  return memory.map((row, y) => [...row].map((c, x) => (visible[y][x] ? tiles[y][x] : c)).join(""));
}

export function initialState(params: Params = DEFAULT_PARAMS, tiles: string[] = EXAMPLE_TILES, start: Point = [1, 1], watch: Point = [10, 5]): State {
  const visible = look(tiles, start, params.sightRadius);
  const blank = tiles.map((row) => " ".repeat(row.length));
  return { tiles, memory: remember(tiles, blank, visible), visible, player: start, start, watch, outcome: "ok" };
}

/** What a cell is, as far as the player knows. */
export function fogOf(s: State, x: number, y: number): Fog {
  if (s.visible[y]?.[x]) return "visible";
  return s.memory[y]?.[x] !== undefined && s.memory[y][x] !== " " ? "remembered" : "unseen";
}

/** The state of the diagram: what the watched cell is. */
export const phase = (s: State): Fog => fogOf(s, s.watch[0], s.watch[1]);

/** The share of cells that are no longer unseen, from 0 to 1. */
export function explored(s: State): number {
  let known = 0;
  let all = 0;
  s.tiles.forEach((row, y) => [...row].forEach((_, x) => {
    all++;
    if (fogOf(s, x, y) !== "unseen") known++;
  }));
  return all === 0 ? 0 : known / all;
}

export interface MapCell {
  fog: Fog | "outside";
  /** What to draw: the real tile when in sight, the remembered one when not, a space otherwise. */
  tile: string;
  player: boolean;
}

/** The minimap: a square window of cells around the player. Cells beyond the edge of the world are "outside". */
export function minimap(s: State, params: Params): MapCell[][] {
  const r = Math.max(0, Math.floor(Number.isFinite(params.mapRadius) ? params.mapRadius : 0));
  const rows: MapCell[][] = [];
  for (let y = s.player[1] - r; y <= s.player[1] + r; y++) {
    const row: MapCell[] = [];
    for (let x = s.player[0] - r; x <= s.player[0] + r; x++) {
      if (!inside(s.tiles, x, y)) row.push({ fog: "outside", tile: " ", player: false });
      else {
        const fog = fogOf(s, x, y);
        row.push({ fog, tile: fog === "visible" ? s.tiles[y][x] : fog === "remembered" ? s.memory[y][x] : " ", player: x === s.player[0] && y === s.player[1] });
      }
    }
    rows.push(row);
  }
  return rows;
}

function withSight(s: State, tiles: string[], player: Point, params: Params): State {
  const visible = look(tiles, player, params.sightRadius);
  return { ...s, tiles, player, visible, memory: remember(tiles, s.memory, visible), outcome: "ok" };
}

export function reduce(state: State, action: Action, params: Params): State {
  const same = (outcome: Outcome): State => ({ ...state, outcome });
  const [px, py] = state.player;
  switch (action.type) {
    case "move": {
      if (Math.abs(action.dx) + Math.abs(action.dy) !== 1 || !Number.isInteger(action.dx) || !Number.isInteger(action.dy)) return same("ignored");
      const x = px + action.dx;
      const y = py + action.dy;
      if (opaque(state.tiles, x, y)) return same("refused");
      return withSight(state, state.tiles, [x, y], params);
    }
    case "change": {
      if (!inside(state.tiles, action.x, action.y) || !TILES.includes(action.tile) || action.tile.length !== 1) return same("ignored");
      if (state.tiles[action.y][action.x] === action.tile) return same("ignored");
      // The cell the player stands in, and the one a new run starts in, have to stay open.
      const keepsOpen = (p: Point) => action.x === p[0] && action.y === p[1];
      if ((keepsOpen(state.player) || keepsOpen(state.start)) && OPAQUE.includes(action.tile)) return same("refused");
      const tiles = state.tiles.map((row, y) => (y === action.y ? row.slice(0, action.x) + action.tile + row.slice(action.x + 1) : row));
      return withSight(state, tiles, state.player, params);
    }
    case "restart": {
      // A new run wipes the memory and puts the player back at the start. The world stays as it is.
      const blank = state.tiles.map((row) => " ".repeat(row.length));
      return withSight({ ...state, memory: blank }, state.tiles, state.start, params);
    }
    case "scroll": {
      const r = Number.isFinite(params.scoutRadius) ? params.scoutRadius : 0;
      if (r <= 0) return same("ignored");
      // A scroll shows how things are now, through walls, but does not put the cells in sight.
      const near = state.tiles.map((row, y) => [...row].map((_, x) => (x - px) ** 2 + (y - py) ** 2 <= r * r));
      return { ...state, memory: remember(state.tiles, state.memory, near), outcome: "ok" };
    }
  }
}
