/* Camera dead zone: a box around the middle of the view in which the target can move and the camera
   stays still. Only a target that leaves the box moves the camera, and only by the part that sticks
   out, so the target ends up on the edge of the box, not in the middle. Between the box and the
   edge of the screen the camera catches up smoothly; at the edge of the screen it is held, so the
   target can never leave the view. The two directions work on their own.

   The box is measured from the camera to the target: the gap on each axis. Three modes: resting
   (the target is in the box), following (it is out and the camera is catching up) and pinned (it
   went further than the screen edge and the camera was pulled along). */

export interface Params {
  /** Half the width of the box, units. Zero follows every move. */
  deadHalfX: number;
  /** Half the height of the box, units. */
  deadHalfY: number;
  /** The target never gets further than this from the camera sideways, units. */
  hardHalfX: number;
  /** The same up and down. */
  hardHalfY: number;
  /** How fast the camera catches up with a target outside the box, per second. */
  catchUp: number;
}

export const DEFAULT_PARAMS: Params = { deadHalfX: 2, deadHalfY: 1.2, hardHalfX: 7, hardHalfY: 5, catchUp: 6 };

/** A gap this close to the edge of the box counts as on it, and the camera stops there instead of
    creeping for ever, units. */
export const EDGE_EPSILON = 1e-3;

export type Phase = "resting" | "following" | "pinned";

export interface State {
  x: number;
  y: number;
  mode: Phase;
}

export interface Input {
  targetX: number;
  targetY: number;
}

export function phase(state: State): Phase {
  return state.mode;
}

export function initialState(x = 0, y = 0): State {
  return { x, y, mode: "resting" };
}

interface Axis {
  camera: number;
  pinned: boolean;
  outside: boolean;
}

/** One direction. The camera moves by a share of what sticks out of the box, and by more if that
    leaves the target beyond the hard edge. */
export function followAxis(camera: number, target: number, dead: number, hard: number, catchUp: number, dt: number): Axis {
  const gap = Math.abs(target - camera);
  if (gap <= dead + EDGE_EPSILON) return { camera, pinned: false, outside: false };
  const excess = gap - dead;
  let move = excess * (1 - Math.exp(-catchUp * dt));
  if (excess - move <= EDGE_EPSILON) move = excess;
  let left = gap - move;
  let pinned = false;
  if (left > hard) {
    move += left - hard;
    left = hard;
    pinned = true;
  }
  return { camera: camera + Math.sign(target - camera) * move, pinned, outside: left > dead + EDGE_EPSILON };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const x = followAxis(state.x, input.targetX, params.deadHalfX, params.hardHalfX, params.catchUp, dt);
  const y = followAxis(state.y, input.targetY, params.deadHalfY, params.hardHalfY, params.catchUp, dt);
  const mode: Phase = x.pinned || y.pinned ? "pinned" : x.outside || y.outside ? "following" : "resting";
  return { x: x.camera, y: y.camera, mode };
}
