/* Room camera: the world is cut into rooms of one screen each, and the camera shows the room the
   target is in. It does not follow the target inside a room. When the target crosses into a
   neighbouring room, the camera slides across to it in a set time. When the target turns up far
   away, a slide would sweep through the rooms between, so the screen fades out, moves, and fades in.

   Three modes: settled, sliding and cutting. A tick makes at most one change of mode. A slide
   that ends hands the camera back to the target, and if the target has already crossed into
   another room, the next tick starts the next slide. Rooms are a grid with room (0, 0) at the
   origin and rooms at negative positions too, so the room of a position is Math.floor, not a
   cut-off of the decimals, which would make a double-width room at the origin. */

export interface Params {
  /** Width of a room, units. */
  roomWidth: number;
  /** Height of a room, units. */
  roomHeight: number;
  /** How long a slide to the next room takes, s. */
  slideTime: number;
  /** How long a fade-out, move and fade-in takes, s. */
  cutTime: number;
  /** The target must be this far into the next room before the camera goes, and this far back
      before it comes back, units. */
  margin: number;
}

export const DEFAULT_PARAMS: Params = { roomWidth: 16, roomHeight: 9, slideTime: 0.5, cutTime: 0.4, margin: 0.4 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export type Phase = "settled" | "sliding" | "cutting";

export interface State {
  /** The room being shown, or slid to. */
  col: number;
  row: number;
  /** Where the camera is: the centre of the view. */
  x: number;
  y: number;
  /** Where the slide began. */
  fromX: number;
  fromY: number;
  /** Time into the slide or the cut, s. */
  timer: number;
  /** How black the screen is during a cut, 0 to 1. */
  cover: number;
  mode: Phase;
}

export interface Input {
  targetX: number;
  targetY: number;
}

export function phase(state: State): Phase {
  return state.mode;
}

/** The room for one direction. The target stays in the current room until it is a margin past its
    edge, so standing on a border does not flip the camera back and forth. */
export function axisRoom(position: number, size: number, current: number, margin: number): number {
  const low = current * size - margin;
  const high = (current + 1) * size + margin;
  return position >= low && position < high ? current : Math.floor(position / size);
}

export function roomCentre(col: number, row: number, params: Params): { x: number; y: number } {
  return { x: (col + 0.5) * params.roomWidth, y: (row + 0.5) * params.roomHeight };
}

export function initialState(params: Params = DEFAULT_PARAMS, targetX = 0, targetY = 0): State {
  const col = Math.floor(targetX / params.roomWidth);
  const row = Math.floor(targetY / params.roomHeight);
  const { x, y } = roomCentre(col, row, params);
  return { col, row, x, y, fromX: x, fromY: y, timer: 0, cover: 0, mode: "settled" };
}

function wantedRoom(state: State, input: Input, params: Params): { col: number; row: number; far: boolean; same: boolean } {
  const col = axisRoom(input.targetX, params.roomWidth, state.col, params.margin);
  const row = axisRoom(input.targetY, params.roomHeight, state.row, params.margin);
  const same = col === state.col && row === state.row;
  return { col, row, same, far: Math.max(Math.abs(col - state.col), Math.abs(row - state.row)) > 1 };
}

const ease = (t: number) => t * t * (3 - 2 * t);

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.mode === "settled") {
    const wanted = wantedRoom(state, input, params);
    if (wanted.same) return state;
    if (wanted.far) return { ...state, mode: "cutting", timer: 0, cover: 0 };
    return { ...state, mode: "sliding", col: wanted.col, row: wanted.row, fromX: state.x, fromY: state.y, timer: 0 };
  }

  if (state.mode === "sliding") {
    // A target that lands far from the room being slid to cannot be followed by sliding.
    if (wantedRoom(state, input, params).far) return { ...state, mode: "cutting", timer: 0, cover: 0 };
    const timer = state.timer + dt;
    const goal = roomCentre(state.col, state.row, params);
    if (timer >= params.slideTime - TIMER_EPSILON) return { ...state, x: goal.x, y: goal.y, timer: 0, mode: "settled" };
    const t = ease(timer / params.slideTime);
    return { ...state, x: state.fromX + (goal.x - state.fromX) * t, y: state.fromY + (goal.y - state.fromY) * t, timer };
  }

  const half = params.cutTime / 2;
  const timer = state.timer + dt;
  let { col, row, x, y } = state;
  if (state.timer < half && timer >= half) {
    // The screen is black: move to the room the target is in now.
    const wanted = wantedRoom(state, input, params);
    col = wanted.col;
    row = wanted.row;
    ({ x, y } = roomCentre(col, row, params));
  }
  if (timer >= params.cutTime - TIMER_EPSILON) return { ...state, col, row, x, y, fromX: x, fromY: y, timer: 0, cover: 0, mode: "settled" };
  const cover = timer < half ? timer / half : Math.max(0, 1 - (timer - half) / half);
  return { ...state, col, row, x, y, fromX: x, fromY: y, timer, cover };
}
