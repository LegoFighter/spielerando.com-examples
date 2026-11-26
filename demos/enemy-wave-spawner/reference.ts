/* Enemy wave spawner: enemies arrive in rounds. A break counts down, the wave's enemies are let in
   one by one, and the next break starts when the player has cleared them. Each wave is larger than
   the one before. Only so many enemies may be alive at once, and a wave that drags on is
   not allowed to hold the game up for ever. `phase` names where the rounds are, for the model in
   mechanic.json.

   The game creates the enemies. `step` only says how many to create (`spawned`) and the game
   reports how many died (`killed`). */

export interface Params {
  /** Number of waves. The game is won when the last one is cleared. */
  totalWaves: number;
  /** Enemies in the first wave. */
  firstWaveSize: number;
  /** How many enemies each wave adds to the one before. */
  sizeGrowth: number;
  /** Break before each wave, s. */
  restTime: number;
  /** Time between two enemies arriving, s. Above zero: a wave must not arrive all in one tick. */
  spawnInterval: number;
  /** Most enemies alive at once. Above zero: with none allowed, no wave could ever start. */
  maxAlive: number;
  /** After this long a wave stops holding up the next one, s. Not for the last wave. */
  fightTimeout: number;
}

export const DEFAULT_PARAMS: Params = { totalWaves: 5, firstWaveSize: 4, sizeGrowth: 2, restTime: 8, spawnInterval: 0.6, maxAlive: 12, fightTimeout: 90 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
const TIMER_EPSILON = 1e-9;

export type Mode = "rest" | "spawn" | "fight" | "won";

export interface State {
  mode: Mode;
  /** The wave under way, or the one just cleared. 0 before the first. */
  wave: number;
  /** Time left in the break, s. */
  restLeft: number;
  /** Enemies of this wave still to arrive. */
  toSpawn: number;
  /** Enemies alive now, including stragglers of earlier waves. */
  alive: number;
  /** Time until the next enemy may arrive, s. A wave starts with one tick, so the first enemy arrives on the tick after the break ends. */
  nextSpawnIn: number;
  /** Time since this wave began, s. */
  waveTime: number;
  /** Enemies killed so far. */
  killed: number;
  /** Enemies that arrived on this tick. */
  spawned: number;
}

export interface Input {
  /** Enemies that died this tick. */
  killed: number;
}

export function waveSize(wave: number, params: Params): number {
  return Math.floor(params.firstWaveSize + params.sizeGrowth * (wave - 1));
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { mode: "rest", wave: 0, restLeft: params.restTime, toSpawn: 0, alive: 0, nextSpawnIn: 0, waveTime: 0, killed: 0, spawned: 0 };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  // A report of more deaths than there are enemies cannot take the count below zero.
  const died = Math.max(0, Math.min(Math.floor(input.killed), state.alive));
  let s: State = { ...state, alive: state.alive - died, killed: state.killed + died, spawned: 0 };

  if (s.mode === "rest") {
    const restLeft = s.restLeft - dt;
    if (restLeft > TIMER_EPSILON) return { ...s, restLeft };
    const wave = s.wave + 1;
    return { ...s, mode: "spawn", wave, restLeft: 0, toSpawn: waveSize(wave, params), nextSpawnIn: dt, waveTime: 0 };
  }

  if (s.mode === "spawn") {
    let { alive, toSpawn, spawned } = s;
    let next = s.nextSpawnIn - dt;
    // Time that has run past an arrival carries over, so the pace does not depend on the frame rate.
    while (toSpawn > 0 && next <= TIMER_EPSILON) {
      if (alive >= params.maxAlive) {
        // Full: the next enemy comes as soon as there is room, but one at a time, not as a rush.
        // Setting it to one tick (not zero) keeps the gap after it at the full interval.
        next = dt;
        break;
      }
      alive += 1;
      toSpawn -= 1;
      spawned += 1;
      next += params.spawnInterval;
    }
    s = { ...s, alive, toSpawn, spawned, nextSpawnIn: next, waveTime: s.waveTime + dt };
    return toSpawn === 0 ? { ...s, mode: "fight" } : s;
  }

  if (s.mode === "fight") {
    const waveTime = s.waveTime + dt;
    const last = s.wave >= params.totalWaves;
    if (s.alive === 0) return last ? { ...s, mode: "won", waveTime } : { ...s, mode: "rest", restLeft: params.restTime, waveTime };
    // A stuck or hidden enemy must not hold the game up; the last wave still has to be cleared.
    if (!last && waveTime >= params.fightTimeout - TIMER_EPSILON) return { ...s, mode: "rest", restLeft: params.restTime, waveTime };
    return { ...s, waveTime };
  }

  return s;
}

export function phase(state: State): "resting" | "spawning" | "fighting" | "won" {
  return { rest: "resting", spawn: "spawning", fight: "fighting", won: "won" }[state.mode] as "resting" | "spawning" | "fighting" | "won";
}
