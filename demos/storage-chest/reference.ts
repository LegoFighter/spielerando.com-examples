/* A storage chest: a second place to keep items, next to the bag. The chest can be locked, closed
   or open, and items move between bag and chest only while it is open. Moving is one step that takes
   from one side and gives to the other, so an item is never in both places and never in neither.

   The chest belongs to the game, not to the screen that shows it. Closing it, or walking away, keeps
   what is inside.

   There is no time and no randomness: whether the player has the key comes in as a value. */

export interface Params {
  /** How many items the chest holds in all. */
  chestLimit: number;
  /** How many items the bag holds in all. */
  bagLimit: number;
}

export const DEFAULT_PARAMS: Params = { chestLimit: 30, bagLimit: 20 };

/** How many of each item. An item that is not listed counts as zero. */
export type Counts = Record<string, number>;

export type Status = "locked" | "closed" | "open";

export type Reason = "" | "bad-amount" | "no-key" | "locked" | "shut" | "not-held" | "no-room";

export interface State {
  status: Status;
  bag: Counts;
  chest: Counts;
  /** The chest holds as much as it can. */
  full: boolean;
  /** What the last action did. */
  outcome: "ok" | "refused" | "ignored";
  reason: Reason;
  /** How many items the last move put across. */
  moved: number;
  /** How many items of the last move did not fit and stayed where they were. */
  left: number;
}

export type Action =
  | { type: "unlock"; hasKey: boolean }
  | { type: "lock"; hasKey: boolean }
  | { type: "open" }
  | { type: "close" }
  | { type: "deposit"; item: string; count: number }
  | { type: "withdraw"; item: string; count: number };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { status: "locked", bag: { gem: 6, rope: 4 }, chest: {}, full: false, outcome: "ok", reason: "", moved: 0, left: 0 };
}

const own = (counts: Counts, item: string): number => (Object.hasOwn(counts, item) ? counts[item] : 0);

export function countOf(counts: Counts): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

export type Phase = "locked" | "closed" | "open" | "full";

/** Which state of the diagram the chest is in. */
export function phase(state: State): Phase {
  if (state.status === "open") return state.full ? "full" : "open";
  return state.status;
}

/** Takes `count` of an item out of one side and puts as many as fit into the other. */
function transfer(from: Counts, to: Counts, item: string, count: number, room: number): { from: Counts; to: Counts; moved: number } {
  const moved = Math.min(count, room);
  const rest = own(from, item) - moved;
  const nextFrom = { ...from };
  if (rest === 0) delete nextFrom[item];
  else nextFrom[item] = rest;
  return { from: nextFrom, to: { ...to, [item]: own(to, item) + moved }, moved };
}

export function reduce(state: State, action: Action, params: Params): State {
  const done = (over: Partial<State>): State => {
    const next = { ...state, outcome: "ok" as const, reason: "" as Reason, moved: 0, left: 0, ...over };
    return { ...next, full: countOf(next.chest) >= params.chestLimit };
  };
  const refuse = (reason: Reason): State => done({ outcome: "refused", reason });
  const ignore = (reason: Reason = ""): State => done({ outcome: "ignored", reason });

  switch (action.type) {
    case "unlock":
      if (state.status !== "locked") return ignore();
      return action.hasKey ? done({ status: "closed" }) : refuse("no-key");
    case "lock":
      if (state.status !== "closed") return ignore();
      return action.hasKey ? done({ status: "locked" }) : refuse("no-key");
    case "open":
      if (state.status === "locked") return refuse("locked");
      return state.status === "open" ? ignore() : done({ status: "open" });
    case "close":
      return state.status === "open" ? done({ status: "closed" }) : ignore();
    default:
  }

  const { item, count } = action;
  if (!Number.isInteger(count) || count <= 0) return ignore("bad-amount");
  if (state.status !== "open") return refuse(state.status === "locked" ? "locked" : "shut");
  const deposit = action.type === "deposit";
  const source = deposit ? state.bag : state.chest;
  const target = deposit ? state.chest : state.bag;
  if (own(source, item) < count) return refuse("not-held");
  const room = (deposit ? params.chestLimit : params.bagLimit) - countOf(target);
  if (room <= 0) return refuse("no-room");
  const result = transfer(source, target, item, count, room);
  return done({
    bag: deposit ? result.from : result.to,
    chest: deposit ? result.to : result.from,
    moved: result.moved,
    left: count - result.moved,
  });
}
