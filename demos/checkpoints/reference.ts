/* Checkpoints: touching a marker in the level makes it the place to come back to after a death.
   Only a marker further along than the current one counts, a short wait separates dying from coming
   back, and a short protected time after coming back keeps the character from being hit again at
   once. What was picked up since the last marker is lost with the death; what was picked up before
   it is kept. `phase` names where the character is, for the model in mechanic.json. */

export interface Params {
  /** Time between dying and coming back, s. Above zero: a death needs a moment the player can see. */
  respawnDelay: number;
  /** Time after coming back in which hits do nothing, s. Falling out of the world still counts. */
  graceTime: number;
}

export const DEFAULT_PARAMS: Params = { respawnDelay: 1.2, graceTime: 1.5 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  /** The marker to come back to: its number in the level, or -1 for the start of the level. */
  checkpoint: number;
  /** Time left until the character comes back, s. Above zero means the character is down. */
  respawnLeft: number;
  /** Time left in which hits do nothing, s. */
  graceLeft: number;
  /** Pickups that are safe: they were collected before the active marker. */
  banked: number;
  /** Pickups collected since the active marker. A death takes them. */
  pickups: number;
  deaths: number;
  /** True on the one tick the character comes back. The game puts it at `checkpoint` then. */
  respawned: boolean;
}

export interface Input {
  /** The number of a marker touched this tick, or null. */
  touched: number | null;
  /** Something dangerous touched the character. */
  hit: boolean;
  /** The character fell out of the world. */
  fell: boolean;
  /** Pickups collected this tick. */
  pickups: number;
}

export function initialState(): State {
  return { checkpoint: -1, respawnLeft: 0, graceLeft: 0, banked: 0, pickups: 0, deaths: 0, respawned: false };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  if (state.respawnLeft > 0) {
    // Down: nothing the player or the world does counts until the character is back.
    const left = state.respawnLeft - dt;
    if (left > TIMER_EPSILON) return { ...state, respawnLeft: left, respawned: false };
    return { ...state, respawnLeft: 0, graceLeft: params.graceTime, pickups: 0, respawned: true };
  }

  const graceLeft = Math.max(0, state.graceLeft - dt);
  const protectedNow = graceLeft > TIMER_EPSILON;
  if (input.fell || (input.hit && !protectedNow)) {
    // Dying on the same tick as touching a marker or picking something up: the death wins.
    return { ...state, graceLeft: 0, respawnLeft: params.respawnDelay, deaths: state.deaths + 1, respawned: false };
  }

  const gained = Math.max(0, input.pickups);
  if (input.touched !== null && input.touched > state.checkpoint) {
    return { ...state, graceLeft, checkpoint: input.touched, banked: state.banked + state.pickups + gained, pickups: 0, respawned: false };
  }
  return { ...state, graceLeft, pickups: state.pickups + gained, respawned: false };
}

export function phase(state: State): "fresh" | "saved" | "respawning" {
  if (state.respawnLeft > 0) return "respawning";
  return state.checkpoint >= 0 ? "saved" : "fresh";
}
