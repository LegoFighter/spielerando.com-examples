/* An inventory: a row of slots, each empty or holding a stack of one item. Moving, splitting and
   merging only ever shift items between slots, so none of them may create or destroy anything.

   That is easy to lose. The usual way is a slot paired with itself: read both, write both, and the
   second write forgets the first. These actions are defined for every slot number, including ones
   off the end, and do nothing where they cannot apply. */

export interface Params {
  /** How many slots the inventory has. */
  slots: number;
  /** How many of one item a slot holds. */
  maxStack: number;
}

export const DEFAULT_PARAMS: Params = { slots: 12, maxStack: 20 };

export interface Stack {
  item: string;
  count: number;
}

export type Slot = Stack | null;

export interface State {
  slots: Slot[];
  /** How much of the last add did not fit, or the last remove could not take. */
  rejected: number;
}

export type Action =
  | { type: "add"; item: string; count: number }
  | { type: "remove"; item: string; count: number }
  | { type: "move"; from: number; to: number }
  | { type: "split"; from: number; to: number; count: number }
  | { type: "merge"; from: number; to: number };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { slots: new Array<Slot>(params.slots).fill(null), rejected: 0 };
}

/** How many of an item the whole inventory holds. */
export function total(slots: Slot[], item: string): number {
  return slots.reduce((sum, s) => sum + (s && s.item === item ? s.count : 0), 0);
}

const valid = (slots: Slot[], i: number) => Number.isInteger(i) && i >= 0 && i < slots.length;

function write(slots: Slot[], changes: [number, Slot][]): Slot[] {
  const copy = [...slots];
  for (const [i, value] of changes) copy[i] = value;
  return copy;
}

/** Fills stacks of the item first, then empty slots. Whatever does not fit is reported, not lost. */
function add(state: State, item: string, count: number, params: Params): State {
  if (!(count > 0)) return { ...state, rejected: 0 };
  const slots = [...state.slots];
  let left = count;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const s = slots[i];
    if (s && s.item === item && s.count < params.maxStack) {
      const moved = Math.min(left, params.maxStack - s.count);
      slots[i] = { item, count: s.count + moved };
      left -= moved;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i] === null) {
      const moved = Math.min(left, params.maxStack);
      slots[i] = { item, count: moved };
      left -= moved;
    }
  }
  return { slots, rejected: left };
}

/** Takes the whole amount or nothing. */
function remove(state: State, item: string, count: number): State {
  if (!(count > 0)) return { ...state, rejected: 0 };
  if (total(state.slots, item) < count) return { ...state, rejected: count };
  const slots = [...state.slots];
  let left = count;
  for (let i = slots.length - 1; i >= 0 && left > 0; i--) {
    const s = slots[i];
    if (s && s.item === item) {
      const taken = Math.min(left, s.count);
      slots[i] = s.count === taken ? null : { item, count: s.count - taken };
      left -= taken;
    }
  }
  return { slots, rejected: 0 };
}

export function reduce(state: State, action: Action, params: Params): State {
  if (action.type === "add") return add(state, action.item, action.count, params);
  if (action.type === "remove") return remove(state, action.item, action.count);

  const { from, to } = action;
  if (from === to || !valid(state.slots, from) || !valid(state.slots, to)) return state;
  const a = state.slots[from];
  const b = state.slots[to];

  if (action.type === "move") return { ...state, slots: write(state.slots, [[from, b], [to, a]]) };
  if (action.type === "split") {
    if (!a || b || !Number.isInteger(action.count) || action.count <= 0 || action.count >= a.count) return state;
    return { ...state, slots: write(state.slots, [[from, { item: a.item, count: a.count - action.count }], [to, { item: a.item, count: action.count }]]) };
  }
  if (!a || !b || a.item !== b.item) return state;
  const moved = Math.min(a.count, Math.max(0, params.maxStack - b.count));
  return { ...state, slots: write(state.slots, [[from, a.count === moved ? null : { item: a.item, count: a.count - moved }], [to, { item: b.item, count: b.count + moved }]]) };
}
