/* Grid backpack: a rectangle of cells where each item covers a rectangle of its own. An item can sit
   anywhere it is wholly inside the grid and covers no cell that another item covers. Placing, moving
   and turning are each checked against the grid first and change nothing when they do not fit.

   The one trap is an item checking itself: when you move or turn an item, the cells it covers now
   are free for the new position, so those cells must not count against it.

   There is no time and no randomness, and no states that change over time: each action is one step
   that takes the grid in and gives the grid out, so this blueprint has no state diagram. */

export interface Params {
  /** Grid width in cells. */
  width: number;
  /** Grid height in cells. */
  height: number;
  /** 1: an item may be turned a quarter to fit. 0: items always keep their shape. */
  allowTurn: number;
}

export const DEFAULT_PARAMS: Params = { width: 8, height: 5, allowTurn: 1 };

export interface Placed {
  /** Unique: two items never share an id. */
  id: string;
  /** Cells wide and tall, whole numbers of at least 1. */
  w: number;
  h: number;
  /** The top-left cell, counted from zero. */
  x: number;
  y: number;
}

export type Outcome = "ok" | "no-room" | "ignored";

export interface State {
  items: Placed[];
  /** What the last action did. */
  outcome: Outcome;
}

export type Action =
  | { type: "place"; id: string; w: number; h: number; x: number; y: number }
  | { type: "auto"; id: string; w: number; h: number }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "turn"; id: string }
  | { type: "remove"; id: string };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { items: [], outcome: "ok" };
}

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/** The number of cells that are covered. */
export function usedCells(state: State): number {
  return state.items.reduce((sum, i) => sum + i.w * i.h, 0);
}

export function freeCells(state: State, params: Params): number {
  return params.width * params.height - usedCells(state);
}

/** Whether a rectangle lies wholly inside the grid. */
export function inside(r: { w: number; h: number; x: number; y: number }, params: Params): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= params.width && r.y + r.h <= params.height;
}

const overlaps = (a: Placed, b: Placed) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether the rectangle fits: inside the grid and clear of every item except `ignoring`. */
export function fits(state: State, rect: Placed, params: Params, ignoring?: string): boolean {
  return inside(rect, params) && state.items.every((i) => i.id === ignoring || !overlaps(i, rect));
}

const ignored = (state: State): State => ({ ...state, outcome: "ignored" });
const noRoom = (state: State): State => ({ ...state, outcome: "no-room" });
const sizeOk = (w: unknown, h: unknown) => whole(w) && whole(h) && w >= 1 && h >= 1;

function put(state: State, rect: Placed, params: Params): State {
  return fits(state, rect, params) ? { items: [...state.items, rect], outcome: "ok" } : noRoom(state);
}

/** The first free spot, row by row from the top left. Upright is tried everywhere before turned. */
function auto(state: State, id: string, w: number, h: number, params: Params): State {
  const shapes = params.allowTurn === 1 && w !== h ? [[w, h], [h, w]] : [[w, h]];
  for (const [sw, sh] of shapes) {
    for (let y = 0; y + sh <= params.height; y++) {
      for (let x = 0; x + sw <= params.width; x++) {
        const rect = { id, w: sw, h: sh, x, y };
        if (fits(state, rect, params)) return { items: [...state.items, rect], outcome: "ok" };
      }
    }
  }
  return noRoom(state);
}

export function reduce(state: State, action: Action, params: Params): State {
  const found = state.items.find((i) => i.id === action.id);
  if (action.type === "place" || action.type === "auto") {
    if (action.id === "" || found || !sizeOk(action.w, action.h)) return ignored(state);
    if (action.type === "auto") return auto(state, action.id, action.w, action.h, params);
    if (!whole(action.x) || !whole(action.y)) return ignored(state);
    return put(state, { id: action.id, w: action.w, h: action.h, x: action.x, y: action.y }, params);
  }
  if (!found) return ignored(state);
  const replace = (next: Placed): State => ({ items: state.items.map((i) => (i.id === found.id ? next : i)), outcome: "ok" });
  if (action.type === "remove") return { items: state.items.filter((i) => i !== found), outcome: "ok" };
  if (action.type === "move") {
    if (!whole(action.x) || !whole(action.y)) return ignored(state);
    const next = { ...found, x: action.x, y: action.y };
    return fits(state, next, params, found.id) ? replace(next) : noRoom(state);
  }
  // turn: swap the sides and keep the top-left corner where it is
  if (params.allowTurn !== 1 || found.w === found.h) return ignored(state);
  const next = { ...found, w: found.h, h: found.w };
  return fits(state, next, params, found.id) ? replace(next) : noRoom(state);
}
