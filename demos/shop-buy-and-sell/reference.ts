/* A shop where the player buys and sells. Every amount is a whole number, a buy costs the full
   price or does not happen, and the shop pays back only a share of the price, rounded down for each
   single item. That keeps buying and selling in a circle from ever making coins.

   No model here: each action is one step that is checked and then done or refused, and no state
   carries over from one action to the next except the counts themselves.

   There is no time and no randomness: an action goes in, the new shop and bag come out. */

export interface Params {
  /** The share of an item's price that the shop pays when it buys back, from 0 to 1. Never above 1: a higher share would pay for buying and selling in a circle. */
  sellShare: number;
  /** How many items the bag holds in all. */
  bagLimit: number;
}

export const DEFAULT_PARAMS: Params = { sellShare: 0.4, bagLimit: 20 };

/** How many of each item. An item that is not listed counts as zero. */
export type Counts = Record<string, number>;

export type Reason = "" | "bad-amount" | "not-traded" | "no-stock" | "no-room" | "no-coins" | "not-held" | "worthless";

export interface State {
  coins: number;
  bag: Counts;
  /** What the shop has on its shelf. */
  stock: Counts;
  /** What one item costs to buy, in whole coins. The shop trades only items listed here. */
  prices: Record<string, number>;
  /** What the last action did. */
  outcome: "ok" | "refused" | "ignored";
  /** Why the last action did not go through, or empty. */
  reason: Reason;
  /** How the last action changed the coins, positive or negative. */
  change: number;
}

export type Action = { type: "buy"; item: string; count: number } | { type: "sell"; item: string; count: number };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return {
    coins: 100,
    bag: {},
    stock: { potion: 5, rope: 3, lantern: 1 },
    prices: { potion: 30, rope: 12, lantern: 50 },
    outcome: "ok",
    reason: "",
    change: 0,
  };
}

const own = (counts: Counts, item: string): number => (Object.hasOwn(counts, item) ? counts[item] : 0);

/** How many items the bag holds in all. */
export function bagCount(bag: Counts): number {
  return Object.values(bag).reduce((sum, n) => sum + n, 0);
}

/** What the shop pays for one item. Rounded down per item, so selling ten at once pays exactly what ten single sales pay. The tiny
    addition keeps a share like 0.29 times 100 from landing just under a whole number. */
export function sellValue(price: number, params: Params): number {
  const share = Math.min(1, Math.max(0, params.sellShare));
  return Math.floor(price * share + 1e-9);
}

function setCount(counts: Counts, item: string, count: number): Counts {
  return { ...counts, [item]: count };
}

export function reduce(state: State, action: Action, params: Params): State {
  const refuse = (reason: Reason): State => ({ ...state, outcome: "refused", reason, change: 0 });
  const { item, count } = action;
  if (!Number.isInteger(count) || count <= 0) return { ...state, outcome: "ignored", reason: "bad-amount", change: 0 };
  if (!Object.hasOwn(state.prices, item)) return refuse("not-traded");
  const price = state.prices[item];

  if (action.type === "buy") {
    if (own(state.stock, item) < count) return refuse("no-stock");
    if (bagCount(state.bag) + count > params.bagLimit) return refuse("no-room");
    const cost = price * count;
    if (state.coins < cost) return refuse("no-coins");
    return {
      ...state,
      coins: state.coins - cost,
      bag: setCount(state.bag, item, own(state.bag, item) + count),
      stock: setCount(state.stock, item, own(state.stock, item) - count),
      outcome: "ok",
      reason: "",
      change: -cost,
    };
  }

  if (own(state.bag, item) < count) return refuse("not-held");
  const each = sellValue(price, params);
  // An item worth nothing is refused. Taking it for no coins would only make the player lose it.
  if (each === 0) return refuse("worthless");
  const left = own(state.bag, item) - count;
  const bag = { ...state.bag };
  if (left === 0) delete bag[item];
  else bag[item] = left;
  return {
    ...state,
    coins: state.coins + each * count,
    bag,
    stock: setCount(state.stock, item, own(state.stock, item) + count),
    outcome: "ok",
    reason: "",
    change: each * count,
  };
}
