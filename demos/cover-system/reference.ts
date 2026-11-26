/* Cover: an object the character can stand behind to stop hits from one side. Cover has a side it
   shields and health of its own. A hit from that side, while the character is fully behind it, goes
   into the cover first; only what the cover cannot take goes through. Stepping in takes time and
   peeking to shoot is open, so cover has a price at both ends. A hit from the other side
   ignores cover completely.

   What a tick does is decided from the state it began in: a hit and a peek in the same tick
   are judged as the character stood when the tick began. Time is in seconds.

   `phase` names where the character is, for the model in mechanic.json. */

export interface Params {
  /** The character's full health. */
  maxHealth: number;
  /** What a new piece of cover can take before it breaks. */
  coverHealth: number;
  /** Time to step in behind cover, s. Not protected yet. */
  enterTime: number;
  /** The least time a peek lasts once it has begun, s. Letting go early does not shorten it. */
  peekTime: number;
}

export const DEFAULT_PARAMS: Params = { maxHealth: 100, coverHealth: 60, enterTime: 0.3, peekTime: 0.45 };

/** Summing dt leaves rounding error: a timer counts as run out below this. */
export const TIMER_EPSILON = 1e-9;

export type Phase = "open" | "entering" | "covered" | "peeking";

export interface State {
  phase: Phase;
  health: number;
  /** What the cover can still take. At zero it is gone. */
  coverHealth: number;
  /** The side of the attackers this cover shields: -1 left, 1 right. */
  coverSide: 1 | -1;
  /** Time left in stepping in or in the shortest peek, s. */
  timer: number;
  /** The character fired during the last tick. */
  fired: boolean;
}

export interface Hit {
  /** The side the attack comes from: -1 left, 1 right. */
  side: 1 | -1;
  damage: number;
}

export interface Input {
  /** The cover button is held. */
  takeCover: boolean;
  /** The peek button is held. */
  peek: boolean;
  /** The fire button went down during this tick. */
  fire: boolean;
  /** The cover within reach: 0 none, otherwise the side it shields. */
  cover: -1 | 0 | 1;
  /** An attack reaches the character during this tick. */
  hit: Hit | null;
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { phase: "open", health: params.maxHealth, coverHealth: params.coverHealth, coverSide: 1, timer: 0, fired: false };
}

export function phase(state: State): Phase {
  return state.phase;
}

/** Whether a hit would go into the cover. Only fully behind it, and only from the side it shields. */
export function isShielded(state: State, hit: Hit | null): boolean {
  return state.phase === "covered" && state.coverHealth > 0 && hit !== null && hit.side === state.coverSide;
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  let health = state.health;
  let coverHealth = state.coverHealth;
  const damage = input.hit !== null && input.hit.damage > 0 ? input.hit.damage : 0;
  if (damage > 0) {
    if (isShielded(state, input.hit)) {
      const taken = Math.min(damage, coverHealth);
      coverHealth -= taken;
      health = Math.max(0, health - (damage - taken));
    } else {
      health = Math.max(0, health - damage);
    }
  }
  const fired = input.fire && (state.phase === "open" || state.phase === "peeking");
  const base = { health, coverHealth, fired };
  const wants = input.takeCover && input.cover !== 0 && coverHealth > 0;

  switch (state.phase) {
    case "open":
      if (wants && input.cover !== 0) return { ...state, ...base, phase: "entering", coverSide: input.cover, timer: params.enterTime };
      return { ...state, ...base };

    case "entering": {
      if (!wants || input.cover !== state.coverSide) return { ...state, ...base, phase: "open", timer: 0 };
      const timer = Math.max(0, state.timer - dt);
      return timer <= TIMER_EPSILON ? { ...state, ...base, phase: "covered", timer: 0 } : { ...state, ...base, timer };
    }

    case "covered":
      if (!wants || input.cover !== state.coverSide) return { ...state, ...base, phase: "open" };
      if (input.peek) return { ...state, ...base, phase: "peeking", timer: params.peekTime };
      return { ...state, ...base };

    case "peeking": {
      if (!wants || input.cover !== state.coverSide) return { ...state, ...base, phase: "open", timer: 0 };
      const timer = Math.max(0, state.timer - dt);
      if (!input.peek && timer <= TIMER_EPSILON) return { ...state, ...base, phase: "covered", timer: 0 };
      return { ...state, ...base, timer };
    }
  }
}
