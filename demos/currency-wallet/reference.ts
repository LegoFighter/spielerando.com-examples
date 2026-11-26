/* Currency wallet: a balance of whole coins that the player earns, spends and gets back by selling.
   Every amount is a whole number, so no money is lost to tiny rounding errors. Spending is all or
   nothing. A cap limits how much the wallet holds, and the result says how much did not fit, so the
   game can keep the rest of a pickup. Selling returns at most what the item cost, so buying and
   selling in a loop can never make money.

   There is no time and no randomness here: each action is one value in and the new wallet out. */

export interface Params {
  /** The most coins the wallet holds. */
  capacity: number;
  /** The share of an item's price that selling gives back, from 0 to 1. Never above 1: a higher share would pay for buying and selling in a loop. */
  sellRatio: number;
  /** Multiplier on coins earned (not on selling). 1 means no bonus. Never below 1 here: a bonus is a reward, not a tax. */
  incomeBonus: number;
}

export const DEFAULT_PARAMS: Params = { capacity: 9999, sellRatio: 0.5, incomeBonus: 1 };

export interface State {
  /** Whole coins in the wallet. */
  balance: number;
  /** The wallet is at the cap. */
  full: boolean;
  /** All coins that ever came in, a running total. */
  earned: number;
  /** All coins that ever went out by buying, a running total. */
  spent: number;
  /** What the last action did. */
  outcome: "ok" | "refused" | "ignored";
  /** What the last action changed the balance by, positive or negative. */
  change: number;
  /** Coins of the last action that did not fit under the cap. */
  lost: number;
}

export type Action = { type: "earn"; amount: number } | { type: "spend"; price: number } | { type: "sell"; price: number };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { balance: 0, full: false, earned: 0, spent: 0, outcome: "ok", change: 0, lost: 0 };
}

export type Phase = "empty" | "some" | "full";

/** Which state of the diagram the wallet is in. */
export function phase(state: State): Phase {
  if (state.full) return "full";
  return state.balance === 0 ? "empty" : "some";
}

/** A usable amount: a finite number above zero. Anything else is no amount at all. */
function usable(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** Whole coins and a share multiplied, rounded down. In a computer such a product can land a hair
    below the whole number it is (100 * 0.29 gives 28.999999999999996), and a hair below counts as
    that number, so no coin is lost to rounding. */
function roundDown(value: number): number {
  return Math.floor(value + 1e-9);
}

export function reduce(state: State, action: Action, params: Params): State {
  // Coins are whole, so the cap is too. A smaller cap than before cannot hold more than it fits,
  // and the coins it cuts off are reported as lost, like any other coins that do not fit.
  const capacity = Math.floor(params.capacity);
  const held = Math.min(state.balance, capacity);
  const cut = state.balance - held;
  const done = (balance: number, over: Partial<State>): State => ({ ...state, balance, full: balance >= capacity, outcome: "ok", change: balance - state.balance, lost: cut, ...over });

  if (action.type === "spend") {
    if (!usable(action.price)) return done(held, { outcome: "ignored" });
    // A price with a fraction is rounded up: the player never pays less than the price.
    const price = Math.ceil(action.price);
    if (price > held) return done(held, { outcome: "refused" });
    return done(held - price, { spent: state.spent + price });
  }

  const wanted = action.type === "earn" ? action.amount : action.price;
  if (!usable(wanted)) return done(held, { outcome: "ignored" });
  // Fractions are cut off: the player never gets more than the amount.
  const whole = Math.floor(wanted);
  const coming = roundDown(whole * (action.type === "earn" ? params.incomeBonus : params.sellRatio));
  const taken = Math.min(coming, capacity - held);
  return done(held + taken, { earned: state.earned + taken, lost: cut + coming - taken, outcome: coming > 0 ? "ok" : "ignored" });
}
