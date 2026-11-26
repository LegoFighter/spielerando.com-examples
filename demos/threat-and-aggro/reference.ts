/* Threat and aggro: an enemy keeps a threat number for each target and attacks the one with the most.
   Damage adds threat, healing adds a share of it, and threat fades with time. To stop the enemy from
   flipping back and forth between two close targets, a rival must pass the current target by a margin,
   and the enemy then needs a short moment to turn. A taunt forces the target for a while and lifts the
   taunter's threat to the top, so the enemy keeps them when the taunt ends.

   Time is in seconds, and the targets are numbered 0, 1, 2 and so on. Everything that happens in a tick
   (damage, healing, deaths, a taunt) comes in as a value. A target that is not alive loses all its
   threat, and starts from nothing if it comes back. Fading is applied before the new threat is added,
   so a hit always counts in full on the tick it lands.

   `phase` names where the enemy is, for the model in mechanic.json. */

export interface Params {
  /** A rival must have more than this many times the current target's threat to draw the enemy away. */
  switchMargin: number;
  /** The moment the enemy needs to turn once a rival has passed the margin, s. */
  switchDelay: number;
  /** Threat every target loses per second, units/s. */
  decayRate: number;
  /** The share of healing that counts as threat, 0 to 1. */
  healShare: number;
  /** How long a taunt holds the enemy, s. */
  tauntTime: number;
}

export const DEFAULT_PARAMS: Params = { switchMargin: 1.1, switchDelay: 0.4, decayRate: 2, healShare: 0.5, tauntTime: 3 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "idle" | "locked" | "turning" | "taunted";

export interface State {
  phase: Phase;
  /** Threat for each target. */
  threat: number[];
  /** Who the enemy attacks. -1 when it has no target. */
  target: number;
  /** Time left in the turn or in the taunt, s. */
  timer: number;
  /** Who taunted. -1 when nobody. */
  tauntBy: number;
}

export interface Input {
  /** Damage each target did to this enemy during the tick. */
  damage: number[];
  /** Healing each target did for the others during the tick. */
  healing: number[];
  /** Who is alive. A missing entry counts as alive. */
  alive: boolean[];
  /** A target that taunts this tick, or -1. */
  taunt: number;
}

export function initialState(targets = 3): State {
  return { phase: "idle", threat: new Array<number>(targets).fill(0), target: -1, timer: 0, tauntBy: -1 };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** The part of a number that counts: finite and above zero, else nothing. */
function counted(amount: number | undefined): number {
  return amount !== undefined && Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/** The target with the most threat, not counting `skip`. Nobody with no threat counts. The one with
    the lower number wins a tie. -1 when there is nobody. */
export function highest(threat: readonly number[], skip = -1): number {
  let best = -1;
  threat.forEach((value, i) => {
    if (i !== skip && value > 0 && (best < 0 || value > threat[best])) best = i;
  });
  return best;
}

/** Whether a rival has passed the current target by the margin. A tie never does. */
export function passes(threat: readonly number[], target: number, params: Params): number {
  const rival = highest(threat, target);
  return rival >= 0 && threat[rival] > threat[target] * params.switchMargin ? rival : -1;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const alive = (i: number): boolean => input.alive[i] !== false;
  const threat = state.threat.map((value, i) =>
    alive(i) ? Math.max(0, value - params.decayRate * dt) + counted(input.damage[i]) + counted(input.healing[i]) * params.healShare : 0,
  );

  const taunter = input.taunt;
  if (Number.isInteger(taunter) && taunter >= 0 && taunter < threat.length && alive(taunter)) {
    // The taunter's threat goes up to the top, not above it: just enough to keep the lead after the taunt.
    threat[taunter] = Math.max(threat[taunter], ...threat);
    return { phase: "taunted", threat, target: taunter, timer: params.tauntTime, tauntBy: taunter };
  }

  // Someone else to attack, straight away, when the target is gone.
  const pickAgain = (): State => {
    const next = highest(threat);
    return next < 0 ? { phase: "idle", threat, target: -1, timer: 0, tauntBy: -1 } : { phase: "locked", threat, target: next, timer: 0, tauntBy: -1 };
  };

  switch (state.phase) {
    case "idle":
      return pickAgain();

    case "taunted": {
      const timer = Math.max(0, state.timer - params.tauntTime * 0 - dt);
      if (alive(state.tauntBy) && timer > TIMER_EPSILON) return { ...state, threat, timer };
      // The taunt is over: the taunter keeps the enemy for now if they still have threat.
      if (alive(state.tauntBy) && threat[state.tauntBy] > 0) return { phase: "locked", threat, target: state.tauntBy, timer: 0, tauntBy: -1 };
      return pickAgain();
    }

    case "locked": {
      if (!alive(state.target) || highest(threat) < 0) return pickAgain();
      return passes(threat, state.target, params) >= 0 ? { ...state, phase: "turning", threat, timer: params.switchDelay } : { ...state, threat };
    }

    case "turning": {
      if (!alive(state.target) || highest(threat) < 0) return pickAgain();
      const timer = Math.max(0, state.timer - dt);
      if (timer > TIMER_EPSILON) return { ...state, threat, timer };
      // The turn is over. Switch only if the rival is still ahead by the margin.
      const rival = passes(threat, state.target, params);
      return { phase: "locked", threat, target: rival >= 0 ? rival : state.target, timer: 0, tauntBy: -1 };
    }
  }
}
