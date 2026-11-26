/* Hotbar: a short row of quick-use slots with one of them selected. Number keys jump to a slot,
   the scroll wheel steps along the row (round the ends, or stopping there), and using the selected
   slot spends one of that item from the bag. A slot holds a shortcut to an item, not the item
   itself: when the last one is used up, the shortcut stays, so picking more up lights it again.

   There is no time and no randomness, and no states that change over time: each action is one step
   that takes the bar in and gives the bar out, so this blueprint has no state diagram. */

export interface Params {
  /** How many slots the bar has. */
  slots: number;
  /** 1: scrolling past one end continues at the other. 0: it stops at the end. */
  wrap: number;
  /** 1: scrolling passes over slots with no shortcut. 0: it lands on them too. */
  skipEmpty: number;
}

export const DEFAULT_PARAMS: Params = { slots: 9, wrap: 1, skipEmpty: 1 };

export type Outcome = "ok" | "used" | "none-left" | "ignored";

export interface State {
  /** The item each slot points at, or null. An item is on the bar at most once. */
  slots: (string | null)[];
  /** The selected slot, always a slot that exists. */
  selected: number;
  /** How many of each item the bag holds. The bar only reads it and spends one at a time. */
  held: Record<string, number>;
  /** What the last action did. */
  outcome: Outcome;
  /** The item the last "use" spent, or null. */
  used: string | null;
}

export type Action =
  | { type: "select"; slot: number }
  | { type: "scroll"; delta: number }
  | { type: "assign"; slot: number; item: string | null }
  | { type: "give"; item: string; count: number }
  | { type: "use" };

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return { slots: new Array<string | null>(params.slots).fill(null), selected: 0, held: {}, outcome: "ok", used: null };
}

/** Scrolling is cut here, so a wild wheel value cannot loop for long. */
const MAX_STEPS = 1000;

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
/** How many of an item the bag holds. Own keys only, so an item called "constructor" is not a function. */
export const heldOf = (state: State, item: string): number => (Object.hasOwn(state.held, item) ? state.held[item] : 0);

const ignored = (state: State): State => ({ ...state, outcome: "ignored", used: null });

/** One step along the bar. Returns the slot we land on, or the same slot if there is nowhere to go. */
function stepOnce(state: State, from: number, direction: 1 | -1, params: Params): number {
  const n = state.slots.length;
  for (let tried = 1; tried <= n; tried++) {
    let at = from + direction * tried;
    if (params.wrap === 1) at = ((at % n) + n) % n;
    else if (at < 0 || at >= n) return from;
    if (params.skipEmpty !== 1 || state.slots[at] !== null) return at;
  }
  return from;
}

function scroll(state: State, delta: number, params: Params): State {
  if (!whole(delta) || delta === 0) return ignored(state);
  const direction = delta > 0 ? 1 : -1;
  let at = state.selected;
  for (let i = 0; i < Math.min(Math.abs(delta), MAX_STEPS); i++) {
    const next = stepOnce(state, at, direction, params);
    if (next === at) break;
    at = next;
  }
  return { ...state, selected: at, outcome: "ok", used: null };
}

function assign(state: State, slot: number, item: string | null): State {
  if (!whole(slot) || slot < 0 || slot >= state.slots.length) return ignored(state);
  if (item === "") return ignored(state);
  const slots = [...state.slots];
  const old = slots[slot];
  if (item !== null) {
    const elsewhere = slots.indexOf(item);
    // The item is already on the bar: the two shortcuts trade places, so it never appears twice.
    if (elsewhere >= 0 && elsewhere !== slot) slots[elsewhere] = old;
  }
  slots[slot] = item;
  return { ...state, slots, outcome: "ok", used: null };
}

export function reduce(state: State, action: Action, params: Params): State {
  switch (action.type) {
    case "select":
      if (!whole(action.slot) || action.slot < 0 || action.slot >= state.slots.length) return ignored(state);
      return { ...state, selected: action.slot, outcome: "ok", used: null };
    case "scroll":
      return scroll(state, action.delta, params);
    case "assign":
      return assign(state, action.slot, action.item);
    case "give":
      if (!whole(action.count) || action.count <= 0 || action.item === "") return ignored(state);
      return { ...state, held: { ...state.held, [action.item]: heldOf(state, action.item) + action.count }, outcome: "ok", used: null };
    case "use": {
      const item = state.slots[state.selected];
      if (item === null) return ignored(state);
      const left = heldOf(state, item);
      if (left <= 0) return { ...state, outcome: "none-left", used: null };
      return { ...state, held: { ...state.held, [item]: left - 1 }, outcome: "used", used: item };
    }
  }
}
