/* A combo: pressing attack again at the right moment links the next hit into a chain. Each attack
   lands one hit as it starts and then plays out. A press during an attack is remembered for its end;
   after it comes a short window for the next press. Miss the window and the chain drops. The last
   hit is the finisher: it ends in a recovery that ignores presses, so a chain always ends. */

export interface Params {
  /** Hits in a full chain, the finisher included. */
  maxChain: number;
  /** How long one attack plays out, s. */
  attackTime: number;
  /** The time after an attack for the next press, s. */
  linkWindow: number;
  /** The lockout after the finisher, s. */
  finisherRecovery: number;
  /** Damage of the opening hit. */
  baseDamage: number;
  /** Extra damage for each hit further along the chain. */
  damageStep: number;
}

export const DEFAULT_PARAMS: Params = { maxChain: 4, attackTime: 0.24, linkWindow: 0.3, finisherRecovery: 0.55, baseDamage: 10, damageStep: 3 };

export type Phase = "idle" | "attack" | "link" | "recovery";

export interface State {
  phase: Phase;
  /** Hits so far in this chain; 0 when idle. */
  chain: number;
  /** Time left in this phase, s. */
  timer: number;
  /** A press was made during this attack. */
  queued: boolean;
  /** Damage dealt on this tick. Above zero on exactly the ticks a hit lands. */
  hit: number;
  /** Hits landed in this chain. */
  landed: number;
}

export interface Input {
  /** The attack button went down this tick. */
  pressed: boolean;
}

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { phase: "idle", chain: 0, timer: 0, queued: false, hit: 0, landed: 0 };
}

export function damageOfHit(chain: number, params: Params): number {
  return params.baseDamage + (chain - 1) * params.damageStep;
}

function attack(chain: number, landed: number, params: Params): State {
  return { phase: "attack", chain, timer: params.attackTime, queued: false, hit: damageOfHit(chain, params), landed: landed + 1 };
}

const idle = (): State => initialState();

export function step(state: State, input: Input, params: Params, dt: number): State {
  const timer = state.timer - dt;
  const over = timer <= 1e-9;
  switch (state.phase) {
    case "idle":
      return input.pressed ? attack(1, 0, params) : idle();
    case "attack": {
      const queued = state.queued || input.pressed;
      if (!over) return { ...state, timer, queued, hit: 0 };
      if (state.chain >= params.maxChain) return { ...state, phase: "recovery", timer: params.finisherRecovery, queued: false, hit: 0 };
      if (queued) return attack(state.chain + 1, state.landed, params);
      return { ...state, phase: "link", timer: params.linkWindow, hit: 0 };
    }
    case "link":
      if (input.pressed) return attack(state.chain + 1, state.landed, params);
      return over ? idle() : { ...state, timer, hit: 0 };
    case "recovery":
      return over ? idle() : { ...state, timer, hit: 0 };
  }
}
