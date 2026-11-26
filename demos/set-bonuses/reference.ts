/* Set bonuses: pieces of gear that belong to a set give extra bonuses when enough of them are worn
   together. A set has steps, such as 2 pieces and 4 pieces, and every step the player has reached
   adds its bonus on top of the earlier ones.

   Nothing is added or taken away when gear changes. After every equip or unequip the bonuses are
   worked out again from what is worn right now, so swapping gear in any order always ends in the
   same bonuses and none are left behind. Only different pieces count: the same piece worn in two
   slots counts once. No clock and no randomness.

   Exports phase(state), the model state of the gear, for the model test. */

export interface Step {
  /** Different pieces of the set needed for this step. */
  at: number;
  /** What the step adds, by stat name. */
  stats: Record<string, number>;
}

export interface GearSet {
  id: string;
  pieces: string[];
  steps: Step[];
}

export interface Params {
  /** How many slots the character can wear gear in. At least as many as the biggest set has pieces. */
  slots: number;
  /** Multiplier on every set bonus. 1 is as written, 0 switches set bonuses off. */
  bonusScale: number;
}

export const DEFAULT_PARAMS: Params = { slots: 6, bonusScale: 1 };

export const DEFAULT_SETS: GearSet[] = [
  {
    id: "wolf",
    pieces: ["wolf-cap", "wolf-vest", "wolf-gloves", "wolf-boots"],
    steps: [
      { at: 2, stats: { speed: 5 } },
      { at: 4, stats: { armor: 12 } },
    ],
  },
  {
    id: "ember",
    pieces: ["ember-ring", "ember-amulet", "ember-cloak"],
    steps: [
      { at: 2, stats: { fire: 10 } },
      { at: 3, stats: { fire: 15, luck: 3 } },
    ],
  },
];

export interface State {
  sets: GearSet[];
  /** What is worn in each slot, or null for an empty slot. */
  slots: (string | null)[];
  /** Different pieces worn, per set id. */
  progress: Record<string, number>;
  /** The total bonus per stat from all sets, scaled. */
  bonuses: Record<string, number>;
}

export type Action = { type: "equip"; slot: number; item: string } | { type: "unequip"; slot: number };

export type Phase = "none" | "partial" | "full";

export function initialState(params: Params = DEFAULT_PARAMS, sets: GearSet[] = DEFAULT_SETS): State {
  return derive({ sets, slots: Array.from({ length: params.slots }, () => null), progress: {}, bonuses: {} }, params);
}

/** Works out progress and bonuses from the slots alone. */
export function derive(state: State, params: Params): State {
  const worn = new Set(state.slots.filter((s): s is string => s !== null));
  const progress: Record<string, number> = {};
  const raw: Record<string, number> = {};
  for (const set of state.sets) {
    const count = set.pieces.filter((p) => worn.has(p)).length;
    progress[set.id] = count;
    for (const step of set.steps) {
      if (count < step.at) continue;
      for (const [stat, amount] of Object.entries(step.stats)) raw[stat] = (raw[stat] ?? 0) + amount;
    }
  }
  const bonuses: Record<string, number> = {};
  for (const [stat, amount] of Object.entries(raw)) bonuses[stat] = amount * params.bonusScale;
  return { ...state, progress, bonuses };
}

function validSlot(slot: number, params: Params): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < params.slots;
}

export function reduce(state: State, action: Action, params: Params): State {
  if (!validSlot(action.slot, params)) return state;
  if (action.type === "equip" && (typeof action.item !== "string" || action.item === "")) return state;
  const slots = state.slots.slice();
  while (slots.length < params.slots) slots.push(null);
  slots[action.slot] = action.type === "equip" ? action.item : null;
  return derive({ ...state, slots }, params);
}

/** none: no step reached anywhere. full: some set has every step reached. partial: in between. */
export function phase(state: State): Phase {
  let any = false;
  for (const set of state.sets) {
    const count = state.progress[set.id] ?? 0;
    const reached = set.steps.filter((s) => count >= s.at).length;
    if (reached > 0) any = true;
    if (set.steps.length > 0 && reached === set.steps.length) return "full";
  }
  return any ? "partial" : "none";
}
