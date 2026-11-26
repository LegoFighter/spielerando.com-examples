/* Damage types: every point of damage has a kind, and the one hit has to deal with can be weak,
   normal, resisting, immune or absorbing against each kind. A hit can carry several kinds at once.

   This has no model in mechanic.json on purpose: a hit is one step with no states that change over
   time. The same input always gives the same answer, so there is nothing to walk through.

   The order is fixed, because a different order gives a different number:
     1. flat armour comes off physical damage first,
     2. then the kind's multiplier applies (weak, normal, resist),
     3. the parts are added up,
     4. a hit that touched something never does less than the minimum chip,
     5. the total is rounded once, and not part by part.
   Immune parts do nothing and get no chip. Absorbing parts heal instead of hurt, and the healing
   and the damage of one hit are settled together as one change, so absorbing can save a character
   that the rest of the hit would have finished. */

export type DamageType = "physical" | "fire" | "frost" | "shock";
export type Affinity = "weak" | "normal" | "resist" | "immune" | "absorb";

export interface Params {
  /** The full health. */
  maxHealth: number;
  /** Flat damage taken off every physical part before anything else. */
  armor: number;
  /** What weak takes: damage times this. Above 1. */
  weakMultiplier: number;
  /** What resist takes: damage times this. Between 0 and 1. */
  resistMultiplier: number;
  /** The share of an absorbed part that heals. */
  absorbShare: number;
  /** The least a hit that touched something does, after armour. Zero lets armour cancel a hit. */
  minChip: number;
}

export const DEFAULT_PARAMS: Params = { maxHealth: 100, armor: 5, weakMultiplier: 1.5, resistMultiplier: 0.5, absorbShare: 0.5, minChip: 1 };

export interface State {
  health: number;
  /** How the character stands against each kind. A kind that is missing counts as normal. */
  affinities: Partial<Record<DamageType, Affinity>>;
  /** The damage of the last hit, whole points. */
  dealt: number;
  /** The healing of the last hit, whole points. */
  healed: number;
}

export interface Part {
  type: DamageType;
  amount: number;
}

export interface Input {
  /** The kinds a hit carries. */
  parts: Part[];
}

export function initialState(params: Params = DEFAULT_PARAMS, affinities: State["affinities"] = {}): State {
  return { health: params.maxHealth, affinities, dealt: 0, healed: 0 };
}

export function affinityOf(state: State, type: DamageType): Affinity {
  return state.affinities[type] ?? "normal";
}

/** The two halves of one hit before it is settled: what hurts and what heals, in whole points. */
export function resolve(state: State, input: Input, params: Params): { dealt: number; healed: number } {
  let damage = 0;
  let heal = 0;
  let touched = false;
  for (const part of input.parts) {
    // Only a finite amount above zero counts: endless times a share of 0 is not a number.
    if (!(Number.isFinite(part.amount) && part.amount > 0)) continue;
    const affinity = affinityOf(state, part.type);
    if (affinity === "immune") continue;
    if (affinity === "absorb") {
      heal += part.amount * params.absorbShare;
      continue;
    }
    touched = true;
    const raw = part.type === "physical" ? Math.max(0, part.amount - params.armor) : part.amount;
    const multiplier = affinity === "weak" ? params.weakMultiplier : affinity === "resist" ? params.resistMultiplier : 1;
    damage += raw * multiplier;
  }
  if (touched) damage = Math.max(damage, params.minChip);
  return { dealt: Math.round(damage), healed: Math.round(heal) };
}

export function step(state: State, input: Input, params: Params): State {
  const { dealt, healed } = resolve(state, input, params);
  const health = Math.min(params.maxHealth, Math.max(0, state.health - dealt + healed));
  return { ...state, health, dealt, healed };
}
