/* Item stacking: the rules for how identical items share a slot. Each item brings its own limit
   (a stack of arrows may hold 40, a sword holds 1), a pickup tops up unfinished stacks before it
   opens a new slot, and what does not fit is reported back, never thrown away.

   There is no time and no randomness here, and no states that change over time: each action is one
   step that takes the slots in and gives the new slots out, so this blueprint has no state diagram.
   Counts are whole numbers throughout. */

export interface Params {
  /** How many slots the bag has. */
  slots: number;
  /** The stack limit for an item that does not bring its own, items per slot. */
  defaultLimit: number;
}

export const DEFAULT_PARAMS: Params = { slots: 8, defaultLimit: 16 };

export interface Stack {
  item: string;
  count: number;
  /** How many of this item one slot holds. Kept with the stack, so a later change to an item's limit cannot break a stack that already exists. */
  limit: number;
}

export type Slot = Stack | null;

export interface State {
  slots: Slot[];
  /** How much of the last add did not fit. */
  rejected: number;
}

export type Action =
  | { type: "add"; item: string; count: number; limit?: number }
  | { type: "merge"; from: number; to: number }
  | { type: "split"; from: number; to: number; count: number }
  | { type: "splitHalf"; from: number; to: number }
  | { type: "tidy" };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { slots: new Array<Slot>(params.slots).fill(null), rejected: 0 };
}

/** How many of an item the whole bag holds. */
export function total(slots: Slot[], item: string): number {
  return slots.reduce((sum, s) => sum + (s && s.item === item ? s.count : 0), 0);
}

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const valid = (slots: Slot[], i: number) => whole(i) && i >= 0 && i < slots.length;

/** The limit a new stack gets. A missing, fractional or zero limit falls back to the default. */
export function limitFor(limit: unknown, params: Params): number {
  return whole(limit) && limit >= 1 ? limit : params.defaultLimit;
}

function add(state: State, item: string, count: number, given: unknown, params: Params): State {
  if (!whole(count) || count <= 0 || item === "") return { ...state, rejected: 0 };
  const limit = limitFor(given, params);
  const slots = [...state.slots];
  let left = count;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const s = slots[i];
    if (s && s.item === item && s.count < s.limit) {
      const moved = Math.min(left, s.limit - s.count);
      slots[i] = { ...s, count: s.count + moved };
      left -= moved;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i] === null) {
      const moved = Math.min(left, limit);
      slots[i] = { item, count: moved, limit };
      left -= moved;
    }
  }
  return { slots, rejected: left };
}

function write(slots: Slot[], changes: [number, Slot][]): Slot[] {
  const copy = [...slots];
  for (const [i, value] of changes) copy[i] = value;
  return copy;
}

/** Pours every stack of an item into the earliest stack that has room, then packs the slots to the front. */
function tidy(state: State): State {
  const packed: Stack[] = [];
  for (const s of state.slots) {
    if (!s) continue;
    let left = s.count;
    for (const p of packed) {
      if (left === 0) break;
      if (p.item !== s.item) continue;
      const moved = Math.min(left, Math.max(0, p.limit - p.count));
      p.count += moved;
      left -= moved;
    }
    if (left > 0) packed.push({ ...s, count: left });
  }
  const slots: Slot[] = state.slots.map((_, i) => packed[i] ?? null);
  return { slots, rejected: 0 };
}

export function reduce(state: State, action: Action, params: Params): State {
  if (action.type === "add") return add(state, action.item, action.count, action.limit, params);
  if (action.type === "tidy") return tidy(state);

  const { from, to } = action;
  if (from === to || !valid(state.slots, from) || !valid(state.slots, to)) return state;
  const a = state.slots[from];
  const b = state.slots[to];
  if (!a) return state;

  if (action.type === "merge") {
    if (!b || a.item !== b.item) return state;
    const moved = Math.min(a.count, Math.max(0, b.limit - b.count));
    if (moved === 0) return state;
    return { ...state, slots: write(state.slots, [[from, a.count === moved ? null : { ...a, count: a.count - moved }], [to, { ...b, count: b.count + moved }]]) };
  }

  const count = action.type === "splitHalf" ? Math.ceil(a.count / 2) : action.count;
  if (b || !whole(count) || count <= 0 || count >= a.count) return state;
  return { ...state, slots: write(state.slots, [[from, { ...a, count: a.count - count }], [to, { ...a, count }]]) };
}
