/* One-way platforms: a ledge the character can jump up through from below but stands on from above,
   and can drop down through on purpose (down plus jump).

   The platform only catches a body that was at or above its top when the tick began and is moving
   down. The check looks at where the feet were, not where they are, and it looks at the whole
   move, not only the end of it, so a fast fall cannot skip over a thin platform and a head that
   just reaches the top from below is not lifted onto it.

   A drop-through marks the body as dropping. The platform is ignored until the feet are a margin
   below its top, so the same tick cannot catch the character again.

   Up is positive, y is the height of the feet. The solid ground and the platform come in as values
   each tick: `ground` is a height, `platform` is the top of the platform, or null when the body is
   not over it. `phase` names what the body is doing, for the model in mechanic.json. */

export interface Params {
  /** Take-off speed, units/s. */
  jumpSpeed: number;
  /** Downward speed the drop-through starts with, units/s. */
  dropSpeed: number;
  /** How far the feet must sink below the top before the platform counts again, in units. */
  dropDepth: number;
  /** Downward acceleration, units/s². */
  gravity: number;
  /** The fastest fall, units/s. */
  maxFallSpeed: number;
}

export const DEFAULT_PARAMS: Params = { jumpSpeed: 12, dropSpeed: 3, dropDepth: 0.3, gravity: 32, maxFallSpeed: 20 };

export interface State {
  y: number;
  /** Vertical speed, units/s; up is positive. */
  vy: number;
  grounded: boolean;
  /** Standing on the platform rather than the solid ground. Only means something while grounded. */
  onPlatform: boolean;
  /** Passing down through the platform on purpose: it does not catch the body. */
  dropping: boolean;
}

export interface Input {
  /** The jump button went down at some point during this tick. */
  pressed: boolean;
  /** The down button is held. */
  down: boolean;
  /** The height of the solid ground under the body this tick. */
  ground: number;
  /** The top of the platform, or null when the body is not over it. */
  platform: number | null;
}

export function initialState(_params: Params = DEFAULT_PARAMS, ground = 0): State {
  return { y: ground, vy: 0, grounded: true, onPlatform: false, dropping: false };
}

export function phase(state: State): "ground" | "platform" | "air" | "dropping" {
  if (state.dropping) return "dropping";
  if (!state.grounded) return "air";
  return state.onPlatform ? "platform" : "ground";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const surface = state.onPlatform ? input.platform : input.ground;
  const supported = state.grounded && surface !== null && surface >= state.y;

  let y0 = state.y;
  let vy0 = state.vy;
  let dropping = state.dropping;
  if (supported) {
    if (!input.pressed) return { y: surface, vy: 0, grounded: true, onPlatform: state.onPlatform, dropping: false };
    y0 = surface;
    if (state.onPlatform && input.down) {
      vy0 = -params.dropSpeed;
      dropping = true;
    } else vy0 = params.jumpSpeed;
  }

  const moved = y0 + vy0 * dt;
  if (vy0 <= 0) {
    // The platform catches only what was at or above its top when the tick began, and crossed it.
    const platform = input.platform;
    const onTop = platform !== null && !dropping && y0 >= platform && moved <= platform;
    const onGround = moved <= input.ground;
    if (onTop && (!onGround || platform > input.ground)) return { y: platform, vy: 0, grounded: true, onPlatform: true, dropping: false };
    if (onGround) return { y: input.ground, vy: 0, grounded: true, onPlatform: false, dropping: false };
  }
  if (dropping && (input.platform === null || moved < input.platform - params.dropDepth)) dropping = false;
  return { y: moved, vy: Math.max(vy0 - params.gravity * dt, -params.maxFallSpeed), grounded: false, onPlatform: false, dropping };
}
