/* Equipment slots: a few named places on a character, each taking only one kind of item. Equipping
   moves an item from the bag to the slot and sends whatever was there back to the bag. Nothing is
   ever deleted, so an equip that would leave an item with nowhere to go is refused whole.

   There is no time and no randomness, and no states that change over time: each action is one step
   that takes the character in and gives the character out, so this blueprint has no state diagram. */

export interface Params {
  /** How many places the bag has. */
  bagSlots: number;
}

export const DEFAULT_PARAMS: Params = { bagSlots: 10 };

export type Kind = "head" | "body" | "weapon" | "shield" | "ring";
export type SlotName = "head" | "body" | "mainHand" | "offHand" | "ringLeft" | "ringRight";

export interface Item {
  /** Unique: two items never share an id. */
  id: string;
  kind: Kind;
  /** Needs both hands: the main hand holds it and the off hand must stay empty. */
  twoHanded?: boolean;
  /** What the item adds to the total, whole number. */
  power: number;
}

export type Outcome = "ok" | "wrong-slot" | "bag-full" | "ignored";

export interface State {
  bag: (Item | null)[];
  equipped: Record<SlotName, Item | null>;
  /** What the last action did. */
  outcome: Outcome;
}

export type Action = { type: "equip"; from: number; slot?: SlotName } | { type: "unequip"; slot: SlotName };

export const SLOTS: SlotName[] = ["head", "body", "mainHand", "offHand", "ringLeft", "ringRight"];

/** Which slots take which kind, in the order they are tried. */
const FITS: Record<Kind, SlotName[]> = {
  head: ["head"],
  body: ["body"],
  weapon: ["mainHand"],
  shield: ["offHand"],
  ring: ["ringLeft", "ringRight"],
};

export function initialState(params: Params = DEFAULT_PARAMS): State {
  return {
    bag: new Array<Item | null>(params.bagSlots).fill(null),
    equipped: { head: null, body: null, mainHand: null, offHand: null, ringLeft: null, ringRight: null },
    outcome: "ok",
  };
}

/** The sum of power over everything worn. */
export function totalPower(state: State): number {
  return SLOTS.reduce((sum, name) => sum + (state.equipped[name]?.power ?? 0), 0);
}

/** Every item the character has, in the bag or worn. */
export function allItems(state: State): Item[] {
  return [...state.bag, ...SLOTS.map((n) => state.equipped[n])].filter((x): x is Item => x !== null);
}

const ignored = (state: State): State => ({ ...state, outcome: "ignored" });

/** The slot an item goes to when the player does not choose: a free matching slot, else the first. */
function defaultSlot(state: State, kind: Kind): SlotName {
  const options = FITS[kind];
  return options.find((n) => state.equipped[n] === null) ?? options[0];
}

/** Puts the displaced items into the bag: the first goes where the new item came from. */
function returnToBag(bag: (Item | null)[], vacated: number, displaced: Item[]): (Item | null)[] | null {
  const next = [...bag];
  next[vacated] = displaced[0] ?? null;
  for (const item of displaced.slice(1)) {
    const at = next.indexOf(null);
    if (at < 0) return null;
    next[at] = item;
  }
  return next;
}

function equip(state: State, from: number, wanted: SlotName | undefined): State {
  const item = Number.isInteger(from) ? state.bag[from] : undefined;
  if (!item) return ignored(state);
  if (!FITS[item.kind]) return ignored(state);
  const slot = wanted ?? defaultSlot(state, item.kind);
  if (!FITS[item.kind].includes(slot)) return { ...state, outcome: "wrong-slot" };

  const equipped = { ...state.equipped };
  const displaced: Item[] = [];
  const take = (name: SlotName) => {
    const old = equipped[name];
    if (old) displaced.push(old);
    equipped[name] = null;
  };
  take(slot);
  // A two-handed weapon needs the off hand free, and a shield cannot be held with one.
  if (item.twoHanded) take("offHand");
  if (item.kind === "shield" && equipped.mainHand?.twoHanded) take("mainHand");
  equipped[slot] = item;

  // The vacated place counts as free, so a plain swap never needs spare room.
  const bag = returnToBag(state.bag, from, displaced);
  if (!bag) return { ...state, outcome: "bag-full" };
  return { bag, equipped, outcome: "ok" };
}

function unequip(state: State, slot: SlotName): State {
  const item = state.equipped[slot];
  if (!item) return ignored(state);
  const at = state.bag.indexOf(null);
  if (at < 0) return { ...state, outcome: "bag-full" };
  const bag = [...state.bag];
  bag[at] = item;
  return { bag, equipped: { ...state.equipped, [slot]: null }, outcome: "ok" };
}

export function reduce(state: State, action: Action, _params: Params = DEFAULT_PARAMS): State {
  if (action.type === "equip") return equip(state, action.from, action.slot);
  if (!SLOTS.includes(action.slot)) return ignored(state);
  return unequip(state, action.slot);
}
