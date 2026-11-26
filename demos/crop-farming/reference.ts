/* Crop farming: one plot of soil. A seed is planted, grows only while the soil is wet, and is ripe
   when it has grown long enough. A ripe crop is picked, and one left too long rots. A crop that
   stays dry too long wilts, and the plot has to be cleared. Watering sets how long the soil stays
   wet, and rain counts as watering. `phase` names where the plot is, for the model in
   mechanic.json.

   Time is passed in as `dt` and may be very long, for example when the player was away: the step
   works out how much of it the soil was wet, so one long step gives the same result as many short
   ones. */

export interface Params {
  /** Time a crop must grow while the soil is wet to be ripe, s. */
  growTime: number;
  /** How long the soil stays wet after watering or rain, s. */
  wetTime: number;
  /** How long a growing crop may stay dry before it wilts, s. */
  witherAfter: number;
  /** How long a ripe crop may wait before it rots, s. */
  rotAfter: number;
  /** What one harvest gives. */
  harvestAmount: number;
}

export const DEFAULT_PARAMS: Params = { growTime: 120, wetTime: 90, witherAfter: 60, rotAfter: 180, harvestAmount: 3 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export type Plot = "empty" | "growing" | "ripe" | "wilted";

export interface State {
  plot: Plot;
  /** Wet time the crop has grown so far, s. */
  growth: number;
  /** Time the soil will stay wet, s. Counts down on an empty plot too. */
  wetLeft: number;
  /** Time the growing crop has been dry, s. */
  dryFor: number;
  /** Time the crop has been ripe, s. */
  ripeFor: number;
  /** True on the tick a seed was planted. The game takes the seed from the player then. */
  planted: boolean;
  /** What this tick's harvest gave. Above zero means a crop was picked. */
  harvested: number;
}

export type Action = "none" | "plant" | "water" | "harvest" | "clear";

export interface Input {
  action: Action;
  rain: boolean;
}

export function initialState(): State {
  return { plot: "empty", growth: 0, wetLeft: 0, dryFor: 0, ripeFor: 0, planted: false, harvested: 0 };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let { plot, growth, wetLeft, dryFor, ripeFor } = state;
  let planted = false;
  let harvested = 0;

  // The player's action comes first, and acts on the plot as the tick began.
  if (input.rain || input.action === "water") wetLeft = params.wetTime;
  if (input.action === "plant" && plot === "empty") {
    plot = "growing";
    growth = 0;
    dryFor = 0;
    planted = true;
  } else if (input.action === "harvest" && plot === "ripe") {
    plot = "empty";
    growth = 0;
    ripeFor = 0;
    harvested = params.harvestAmount;
  } else if (input.action === "clear" && plot === "wilted") {
    plot = "empty";
    growth = 0;
    dryFor = 0;
    ripeFor = 0;
  }

  // Then time passes: the soil is wet first and dry for the rest.
  const wet = Math.min(dt, wetLeft);
  const dry = dt - wet;
  wetLeft = Math.max(0, wetLeft - dt);

  if (planted) {
    // The seed goes in at the end of this tick's time: the crop starts to grow on the next tick.
  } else if (plot === "growing") {
    const need = params.growTime - growth;
    if (wet >= need - TIMER_EPSILON) {
      // Ripe part-way through the step. What is left of the step is spent ripe.
      plot = "ripe";
      growth = params.growTime;
      dryFor = 0;
      ripeFor = Math.max(0, dt - need);
      if (ripeFor >= params.rotAfter - TIMER_EPSILON) plot = "wilted";
    } else {
      growth += wet;
      dryFor = wet > 0 ? dry : dryFor + dry;
      if (dryFor >= params.witherAfter - TIMER_EPSILON) plot = "wilted";
    }
  } else if (plot === "ripe") {
    ripeFor += dt;
    if (ripeFor >= params.rotAfter - TIMER_EPSILON) plot = "wilted";
  }

  return { plot, growth, wetLeft, dryFor, ripeFor, planted, harvested };
}

export function phase(state: State): Plot {
  return state.plot;
}
