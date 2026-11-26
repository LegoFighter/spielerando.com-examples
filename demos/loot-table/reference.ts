/* A weighted loot table: entries with whole weights, and a roll that is a whole number below the
   total weight, walked through the entries in order. An entry's chance is weight / total, exactly.

   Weights are whole numbers so the chances are exact rationals: floating-point weights do not add
   up to their total, and a roll can then fall off the end. The roll comes from a seeded generator
   by rejection, because taking a random number modulo the total favours the low rolls. */

export interface Entry {
  id: string;
  /** A whole number. Zero means the entry never drops. */
  weight: number;
}

export interface Params {
  seed: number;
  /** Rolls made each time the table is opened. */
  rollsPerOpening: number;
}

export const DEFAULT_PARAMS: Params = { seed: 1, rollsPerOpening: 1 };

export const DEFAULT_TABLE: Entry[] = [
  { id: "nothing", weight: 40 },
  { id: "common", weight: 40 },
  { id: "rare", weight: 15 },
  { id: "epic", weight: 5 },
];

export interface State {
  table: Entry[];
  /** The generator's state. */
  rng: number;
  /** What the last opening dropped, ids in order. */
  drops: string[];
  opened: number;
}

export type Action = { type: "open" } | { type: "setTable"; table: Entry[] };

export function initialState(params: Params = DEFAULT_PARAMS, table: Entry[] = DEFAULT_TABLE): State {
  return { table, rng: params.seed >>> 0, drops: [], opened: 0 };
}

export function totalWeight(entries: Entry[]): number {
  return entries.reduce((sum, e) => sum + e.weight, 0);
}

/** The position a roll lands on, or -1 for a roll at or past the total. */
export function pickIndex(entries: Entry[], roll: number): number {
  let left = roll;
  for (let i = 0; i < entries.length; i++) {
    if (left < entries[i].weight) return i;
    left -= entries[i].weight;
  }
  return -1;
}

export interface Fraction {
  num: number;
  den: number;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** An entry's chance as an exact fraction in lowest terms. Undefined for an empty table. */
export function probability(entries: Entry[], index: number): Fraction {
  const total = totalWeight(entries);
  if (total === 0) throw new Error("a table with no weight has no probabilities");
  const shared = gcd(entries[index].weight, total) || 1;
  return { num: entries[index].weight / shared, den: total / shared };
}

/** The largest total weight a roll can be drawn for: the generator's 2^32 numbers. */
export const MAX_TOTAL = 0x100000000;

/** Problems that make a table unusable. Empty when it is fine. */
export function validateTable(entries: Entry[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.id)) problems.push(`"${e.id}" appears twice`);
    seen.add(e.id);
    if (!Number.isInteger(e.weight) || e.weight < 0) problems.push(`"${e.id}" needs a whole weight of 0 or more`);
  }
  const total = totalWeight(entries);
  if (total <= 0) problems.push("the table has no weight");
  // the generator gives 2^32 numbers; a larger total keeps none of them, and the draw never ends
  // (found by the Z3 check in proof/loot-table.smt2)
  if (total > MAX_TOTAL) problems.push(`the weights add up to more than ${MAX_TOTAL}`);
  return problems;
}

/** One step of the generator: a 32-bit value and the next state. */
export function next(rng: number): { value: number; rng: number } {
  const advanced = (rng + 0x6d2b79f5) >>> 0;
  let t = advanced;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: (t ^ (t >>> 14)) >>> 0, rng: advanced };
}

/** A uniform whole number below `limit`, by rejection: values past the last whole multiple of the
    limit are thrown away, so no remainder is favoured. */
export function uniformBelow(rng: number, limit: number): { value: number; rng: number } {
  const span = 0x100000000;
  // A limit past the generator's numbers (or not a number at all) keeps no draw, and the loop below
  // would never end. validateTable refuses such a table; this stops a game that skipped it.
  if (!(limit > 0 && limit <= span)) throw new RangeError(`no fair roll below ${limit} from ${span} numbers`);
  const usable = span - span % limit;
  let state = rng;
  for (;;) {
    const drawn = next(state);
    state = drawn.rng;
    if (drawn.value < usable) return { value: drawn.value % limit, rng: state };
  }
}

export function reduce(state: State, action: Action, params: Params): State {
  if (action.type === "setTable") return { ...state, table: action.table, drops: [] };
  const total = totalWeight(state.table);
  if (total === 0) return { ...state, drops: [], opened: state.opened + 1 };
  const drops: string[] = [];
  let rng = state.rng;
  for (let i = 0; i < params.rollsPerOpening; i++) {
    const roll = uniformBelow(rng, total);
    rng = roll.rng;
    drops.push(state.table[pickIndex(state.table, roll.value)].id);
  }
  return { ...state, rng, drops, opened: state.opened + 1 };
}
