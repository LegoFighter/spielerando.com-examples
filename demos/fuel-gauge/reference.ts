/* Fuel gauge: a tank that an engine burns down and that never fills by itself. The engine burns a
   little just for running and more with the throttle. On the last stretch (the reserve) the engine
   gives only part of its power, as a warning before it cuts out. At zero it stops, and it starts
   again only when the player starts it, after fuel has come in. Fuel arrives as an amount from the
   game (a pickup, a pump), and the mechanic says how much of it fit.

   Time comes in as `dt`. There is no randomness here. */

export interface Params {
  /** The full tank, units. */
  tankSize: number;
  /** Burn at full throttle, units/s. */
  burnRate: number;
  /** Burn while the engine runs with no throttle, units/s. */
  idleBurn: number;
  /** The share of the tank that counts as reserve. */
  reserveFraction: number;
  /** The most throttle the engine gives on reserve, from 0 to 1. */
  limpPower: number;
}

export const DEFAULT_PARAMS: Params = { tankSize: 60, burnRate: 4, idleBurn: 0.2, reserveFraction: 0.15, limpPower: 0.6 };

export interface State {
  fuel: number;
  running: boolean;
  /** The tank is at or below the reserve level. */
  reserve: boolean;
  /** Fuel the last tick burned, units. */
  burned: number;
  /** Fuel the last tick took in, units. A pickup that is not fully taken stays partly in the world. */
  accepted: number;
  /** What the engine gave in the last tick, from 0 to 1. */
  power: number;
}

export interface Input {
  /** Turn the engine on this tick. */
  start: boolean;
  /** Turn the engine off this tick. If both are set, off wins. */
  stop: boolean;
  /** How hard the player asks, 0 to 1. */
  throttle: number;
  /** Fuel offered this tick, units. Zero, negative or not a number means none. */
  refuel: number;
}

export const IDLE: Input = { start: false, stop: false, throttle: 0, refuel: 0 };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { fuel: params.tankSize, running: false, reserve: false, burned: 0, accepted: 0, power: 0 };
}

export type Phase = "off" | "run" | "reserve" | "dry";

/** Which state of the diagram the engine is in. */
export function phase(state: State): Phase {
  if (!state.running) return state.fuel === 0 ? "dry" : "off";
  return state.reserve ? "reserve" : "run";
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const reserveLevel = params.tankSize * params.reserveFraction;
  // A smaller tank than before cannot hold more than it fits.
  const held = Math.min(state.fuel, params.tankSize);

  const offered = input.refuel > 0 ? input.refuel : 0;
  const accepted = Math.min(offered, params.tankSize - held);
  const fuel = held + accepted;

  let running = state.running;
  if (input.stop) running = false;
  else if (input.start && !running && fuel > 0) running = true;

  const reserve = fuel <= reserveLevel;
  const asked = Math.min(1, Math.max(0, Number.isFinite(input.throttle) ? input.throttle : 0));
  const throttle = reserve ? Math.min(asked, params.limpPower) : asked;
  const wanted = running ? (params.idleBurn + params.burnRate * throttle) * dt : 0;
  const burned = Math.min(wanted, fuel);
  const left = fuel - burned;
  // On the last drop the engine only gives what that drop could pay for.
  const power = running ? throttle * (wanted > 0 ? burned / wanted : 1) : 0;

  return { fuel: left, running: running && left > 0, reserve: left <= reserveLevel, burned, accepted, power };
}
