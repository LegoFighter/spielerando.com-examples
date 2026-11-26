/* Grid building placement: pick a building, see a preview that follows the cursor and snaps to the
   grid, and put it down where it fits.

   One function, `check`, decides whether the preview is allowed, and the preview and the placement
   both use it, so they cannot disagree. The footprint is centred on the cursor: a building with an
   odd width sits on the cell under the cursor, one with an even width sits on the nearest grid line.
   Placement is all or nothing: every cell is checked first and written afterwards. Cells hold 0 for
   free, 1 for ground that cannot be built on, and 2 or more for a building (its number). Money and
   the cursor come in as values; there is no time and no randomness. */

export interface Params {
  /** Cells across. */
  gridWidth: number;
  /** Cells down. */
  gridHeight: number;
  /** The size of one cell in the cursor's units (pixels, say). */
  cellSize: number;
  /** What one cell of a building costs. The total is rounded to a whole number. */
  costPerCell: number;
  /** The share of the price paid that comes back when a building is taken down, 0 to 1. */
  refund: number;
  /** Coins at the start. */
  startCoins: number;
}

export const DEFAULT_PARAMS: Params = { gridWidth: 12, gridHeight: 8, cellSize: 32, costPerCell: 10, refund: 0.5, startCoins: 200 };

export interface Footprint {
  w: number;
  h: number;
}

export type Reason = "ok" | "outside" | "overlap" | "poor";

export interface Ghost {
  /** The top left cell of the preview. May lie outside the grid. */
  x: number;
  y: number;
  w: number;
  h: number;
  ok: boolean;
  /** Why not: outside the grid, on something, or too expensive. The first that applies. */
  why: Reason;
  /** What it would cost. */
  cost: number;
}

export type Event = "none" | "placed" | "removed" | "refused";

export interface State {
  width: number;
  height: number;
  /** Row by row. 0 free, 1 ground that cannot be built on, 2 or more a building's number. */
  cells: number[];
  coins: number;
  selected: Footprint | null;
  /** The footprint is turned a quarter, so width and height swap. */
  turned: boolean;
  /** The preview, or null when nothing is picked. */
  ghost: Ghost | null;
  nextId: number;
  /** What each building cost, by its number. */
  paid: Record<number, number>;
  event: Event;
}

export interface Input {
  /** The cursor, in the same units as cellSize. May lie outside the grid, and below zero. */
  cursorX: number;
  cursorY: number;
  /** Pick a building to place. */
  pick?: Footprint;
  /** Put the pick away. */
  cancel?: boolean;
  /** Turn the pick a quarter. */
  rotate?: boolean;
  /** Put the pick down. */
  place?: boolean;
  /** Take down the building under the cursor. Only with nothing picked. */
  remove?: boolean;
}

export function initialState(params: Params = DEFAULT_PARAMS, rocks: [number, number][] = []): State {
  const width = Math.round(params.gridWidth);
  const height = Math.round(params.gridHeight);
  const cells = Array.from({ length: width * height }, () => 0);
  for (const [x, y] of rocks) if (x >= 0 && x < width && y >= 0 && y < height) cells[y * width + x] = 1;
  return { width, height, cells, coins: params.startCoins, selected: null, turned: false, ghost: null, nextId: 2, paid: {}, event: "none" };
}

/** The top left cell for a footprint of this size centred on the cursor. Floor, never truncation:
    the cursor left of or above the grid has negative cells. */
export function anchor(cursor: number, size: number, cellSize: number): number {
  return Math.floor(cursor / cellSize - size / 2 + 0.5);
}

export function costOf(footprint: Footprint, params: Params): number {
  return Math.round(footprint.w * footprint.h * params.costPerCell);
}

/** Is a footprint at this place allowed? The one rule the preview and the placement share. */
export function check(state: State, x: number, y: number, footprint: Footprint, params: Params): { ok: boolean; why: Reason; cost: number } {
  const cost = costOf(footprint, params);
  if (x < 0 || y < 0 || x + footprint.w > state.width || y + footprint.h > state.height) return { ok: false, why: "outside", cost };
  for (let row = y; row < y + footprint.h; row++) {
    for (let col = x; col < x + footprint.w; col++) if (state.cells[row * state.width + col] !== 0) return { ok: false, why: "overlap", cost };
  }
  if (cost > state.coins) return { ok: false, why: "poor", cost };
  return { ok: true, why: "ok", cost };
}

export type Phase = "idle" | "ready" | "blocked";

/** Which state of the diagram in mechanic.json this is. */
export function phase(state: State): Phase {
  if (!state.selected || !state.ghost) return "idle";
  return state.ghost.ok ? "ready" : "blocked";
}

function whole(n: number): boolean {
  return Number.isInteger(n) && n >= 1;
}

function ghostFor(state: State, input: Input, params: Params): Ghost | null {
  if (!state.selected) return null;
  const w = state.turned ? state.selected.h : state.selected.w;
  const h = state.turned ? state.selected.w : state.selected.h;
  const x = anchor(input.cursorX, w, params.cellSize);
  const y = anchor(input.cursorY, h, params.cellSize);
  return { x, y, w, h, ...check(state, x, y, { w, h }, params) };
}

export function reduce(state: State, input: Input, params: Params): State {
  let s: State = { ...state, event: "none" };
  if (input.cancel) s = { ...s, selected: null, turned: false };
  if (input.pick && whole(input.pick.w) && whole(input.pick.h)) s = { ...s, selected: { w: input.pick.w, h: input.pick.h }, turned: false };
  if (input.rotate && s.selected) s = { ...s, turned: !s.turned };

  const ghost = ghostFor(s, input, params);
  if (input.place && ghost) {
    if (ghost.ok) {
      const cells = s.cells.slice();
      for (let row = ghost.y; row < ghost.y + ghost.h; row++) for (let col = ghost.x; col < ghost.x + ghost.w; col++) cells[row * s.width + col] = s.nextId;
      s = { ...s, cells, coins: s.coins - ghost.cost, paid: { ...s.paid, [s.nextId]: ghost.cost }, nextId: s.nextId + 1, event: "placed" };
    } else {
      s = { ...s, event: "refused" };
    }
  } else if (input.remove && !s.selected) {
    const col = Math.floor(input.cursorX / params.cellSize);
    const row = Math.floor(input.cursorY / params.cellSize);
    const id = col >= 0 && col < s.width && row >= 0 && row < s.height ? s.cells[row * s.width + col] : 0;
    if (id >= 2) {
      const { [id]: paid = 0, ...rest } = s.paid;
      s = { ...s, cells: s.cells.map((c) => (c === id ? 0 : c)), coins: s.coins + Math.floor(paid * params.refund), paid: rest, event: "removed" };
    }
  }
  return { ...s, ghost: ghostFor(s, input, params) };
}
