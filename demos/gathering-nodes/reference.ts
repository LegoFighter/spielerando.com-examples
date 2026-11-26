/* Gathering node: a tree, a rock or a herb patch with a few pickings in it. The player holds the
   button for a while to take one, a better tool may be needed, and a node that is picked clean
   goes empty and comes back full after a time. A node that is only partly picked grows its
   pickings back one at a time. A lucky roll, passed in as a number, can give one extra. `phase`
   names how full the node is, for the model in mechanic.json.

   Randomness comes in as `roll`, a number from 0 up to but not including 1. */

export interface Params {
  /** Pickings a full node holds. At least 2: with one, a node would go straight from full to empty. */
  maxCharges: number;
  /** Time the player must hold to take one picking, s. */
  gatherTime: number;
  /** Time for one picking to grow back, s. */
  regrowTime: number;
  /** Time an empty node needs to come back full, s. */
  respawnTime: number;
  /** Chance of one extra item with a picking, from 0 to 1. */
  bonusChance: number;
  /** The tool level needed, 0 for bare hands. */
  requiredTier: number;
}

export const DEFAULT_PARAMS: Params = { maxCharges: 3, gatherTime: 2, regrowTime: 20, respawnTime: 60, bonusChance: 0.15, requiredTier: 1 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export interface State {
  /** Pickings left in the node. */
  charges: number;
  /** Time until the next picking grows back, s. 0 while the node is full or empty. */
  regrowLeft: number;
  /** Time until an empty node comes back, s. */
  respawnLeft: number;
  /** How long the current hold has lasted, s. */
  progress: number;
  /** Items this tick gave. Above zero means a picking was taken. */
  gained: number;
  /** The tool was too weak on this tick. */
  refused: boolean;
}

export interface Input {
  /** The player is holding the gather button at this node. */
  gathering: boolean;
  /** The level of the tool in the player's hand. */
  tier: number;
  /** A random number from 0 up to but not including 1, used for the bonus. */
  roll: number;
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { charges: params.maxCharges, regrowLeft: 0, respawnLeft: 0, progress: 0, gained: 0, refused: false };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { charges, regrowLeft, respawnLeft, progress } = state;
  const startedWith = charges;

  // The node's own timers run whatever the player does.
  if (charges === 0) {
    respawnLeft = Math.max(0, respawnLeft - dt);
    if (respawnLeft <= TIMER_EPSILON) {
      charges = params.maxCharges;
      respawnLeft = 0;
      regrowLeft = 0;
    }
  } else if (charges < params.maxCharges) {
    regrowLeft -= dt;
    // Time that has run past one picking carries on to the next, so a long step can bring back several.
    while (regrowLeft <= TIMER_EPSILON && charges < params.maxCharges) {
      charges += 1;
      regrowLeft += params.regrowTime;
    }
    if (charges >= params.maxCharges) regrowLeft = 0;
  }

  let gained = 0;
  let refused = false;
  // A node that was empty when the tick began cannot be picked on this tick, even if it just came back.
  if (!input.gathering || startedWith === 0) {
    progress = 0;
  } else if (input.tier < params.requiredTier) {
    progress = 0;
    refused = true;
  } else {
    progress += dt;
    if (progress >= params.gatherTime - TIMER_EPSILON) {
      // One picking per tick at most. Time past the mark is kept for the next one.
      charges -= 1;
      progress = Math.max(0, progress - params.gatherTime);
      gained = input.roll < params.bonusChance ? 2 : 1;
      if (charges === 0) {
        respawnLeft = params.respawnTime;
        regrowLeft = 0;
        progress = 0;
      } else if (regrowLeft <= TIMER_EPSILON) {
        regrowLeft = params.regrowTime;
      }
    }
  }
  return { charges, regrowLeft, respawnLeft, progress, gained, refused };
}

export function phase(state: State, params: Params = DEFAULT_PARAMS): "full" | "worn" | "depleted" {
  if (state.charges === 0) return "depleted";
  return state.charges >= params.maxCharges ? "full" : "worn";
}
