/* Enemy patrol and chase, along a line: an enemy walks a route back and forth, notices the player,
   chases, searches the place it last saw the player, gives up and walks home. Sight is a short
   check with two ranges: it takes a shorter range to notice than to keep the player, so an enemy
   at the edge does not flicker between the two. Sight needs a clear line (the caller says when
   something is in the way), the enemy sees in front of it and only very close behind it, and a
   leash around home keeps a chase from dragging the enemy across the whole level.

   Order inside one tick: sight is judged first from where everyone stands now, then the enemy
   acts on it. Changing mode uses up the tick: the enemy does not also move. Time and the
   player's position come in as values. */

export interface Params {
  /** Walking speed on the route, units/s. */
  patrolSpeed: number;
  /** Running speed in a chase and while heading for the last place the player was seen, units/s. */
  chaseSpeed: number;
  /** How far the route reaches either side of home, units. */
  patrolRadius: number;
  /** How far ahead the enemy notices the player, units. */
  sightRange: number;
  /** How far the enemy still sees a player it has already noticed, units. Counts as at least sightRange. */
  loseRange: number;
  /** How close the player has to be to be noticed even from behind, units. */
  senseRange: number;
  /** The pause between seeing the player and starting the chase, s. */
  noticeTime: number;
  /** How long the enemy looks around after losing the player before it gives up, s. */
  searchTime: number;
  /** How far from home the enemy goes, and the player counts, units. Counts as at least patrolRadius. */
  leashRange: number;
}

export const DEFAULT_PARAMS: Params = {
  patrolSpeed: 2,
  chaseSpeed: 4.5,
  patrolRadius: 5,
  sightRange: 7,
  loseRange: 11,
  senseRange: 2,
  noticeTime: 0.5,
  searchTime: 3,
  leashRange: 20,
};

export type Phase = "patrol" | "noticing" | "chasing" | "searching" | "returning";

export interface State {
  x: number;
  /** The middle of the route and the place the enemy walks back to. */
  home: number;
  /** Which way the enemy looks: 1 is right, -1 is left. */
  facing: 1 | -1;
  mode: Phase;
  /** Seconds left in noticing or searching. */
  timer: number;
  /** Where the player was when the enemy last saw it. */
  lastSeenX: number;
}

export interface Input {
  /** Where the player stands. */
  playerX: number;
  /** Something blocks the line between enemy and player. */
  hidden: boolean;
}

export function initialState(params: Params = DEFAULT_PARAMS, home = 0): State {
  void params;
  return { x: home, home, facing: 1, mode: "patrol", timer: 0, lastSeenX: home };
}

export function phase(state: State): Phase {
  return state.mode;
}

/** The ranges as the code uses them: never a smaller lose range than sight range, never a leash shorter than the route. */
export function ranges(params: Params): { lose: number; leash: number } {
  return { lose: Math.max(params.loseRange, params.sightRange), leash: Math.max(params.leashRange, params.patrolRadius) };
}

export function canSee(state: State, input: Input, params: Params): boolean {
  if (input.hidden || !Number.isFinite(input.playerX)) return false;
  const { lose, leash } = ranges(params);
  if (Math.abs(input.playerX - state.home) > leash) return false;
  const dx = input.playerX - state.x;
  const distance = Math.abs(dx);
  if (distance <= params.senseRange) return true;
  // A player the enemy already knows about is kept at the longer range, from any side.
  const known = state.mode === "noticing" || state.mode === "chasing";
  if (distance > (known ? lose : params.sightRange)) return false;
  return known || Math.sign(dx) === state.facing;
}

function amount(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Walks toward a place and stops on it, never past it. */
function walk(x: number, target: number, speed: number, time: number): number {
  const gap = target - x;
  const reach = speed * time;
  return Math.abs(gap) <= reach ? target : x + Math.sign(gap) * reach;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const time = amount(dt);
  const { leash } = ranges(params);
  const sees = canSee(state, input, params);
  let { x, facing, mode, timer, lastSeenX } = state;
  const turnTo = (place: number) => {
    if (place !== x) facing = place > x ? 1 : -1;
  };

  switch (state.mode) {
    case "patrol": {
      if (sees) {
        mode = "noticing";
        timer = params.noticeTime;
        turnTo(input.playerX);
        break;
      }
      const end = state.home + facing * params.patrolRadius;
      turnTo(end);
      x = walk(x, end, params.patrolSpeed, time);
      if (x === end) facing = facing === 1 ? -1 : 1;
      break;
    }
    case "noticing": {
      if (!sees) {
        mode = "patrol";
        break;
      }
      turnTo(input.playerX);
      timer -= time;
      if (timer <= 0) {
        mode = "chasing";
        lastSeenX = input.playerX;
      }
      break;
    }
    case "chasing": {
      if (!sees) {
        mode = "searching";
        timer = params.searchTime;
        break;
      }
      lastSeenX = input.playerX;
      turnTo(input.playerX);
      // The player is inside the leash, so walking to it keeps the enemy inside as well.
      x = walk(x, Math.max(state.home - leash, Math.min(state.home + leash, input.playerX)), params.chaseSpeed, time);
      break;
    }
    case "searching": {
      if (sees) {
        mode = "chasing";
        lastSeenX = input.playerX;
        turnTo(input.playerX);
        break;
      }
      turnTo(lastSeenX);
      x = walk(x, lastSeenX, params.chaseSpeed, time);
      timer -= time;
      if (timer <= 0) mode = "returning";
      break;
    }
    case "returning": {
      if (sees) {
        mode = "noticing";
        timer = params.noticeTime;
        turnTo(input.playerX);
        break;
      }
      turnTo(state.home);
      x = walk(x, state.home, params.patrolSpeed, time);
      if (x === state.home) mode = "patrol";
      break;
    }
  }
  return { x, home: state.home, facing, mode, timer, lastSeenX };
}
