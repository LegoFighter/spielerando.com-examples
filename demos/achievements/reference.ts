/* Achievements: goals that unlock once, when a counter the game keeps reaches a target, or when a
   group of other achievements is done. Two things are kept apart on purpose. The list of unlocked
   achievements is the truth and only ever grows. The pop-up that tells the player is decoration: it
   shows one at a time, waits in a short line, and when too many pile up the rest are folded into one
   "and more" pop-up. Dropping a pop-up never drops an unlock.

   Counters only go up. A "total" counter adds what it is given, a "best" counter keeps the highest
   value it has seen. Time comes in as a value (`dt`). */

export interface Params {
  /** How long one pop-up stays on screen, s. */
  toastTime: number;
  /** How many pop-ups may wait behind the one on screen; more are folded into one summary. */
  queueLimit: number;
}

export const DEFAULT_PARAMS: Params = { toastTime: 3, queueLimit: 5 };

/** A timer counts as run out below this: summing dt leaves rounding error. */
const TIMER_EPSILON = 1e-9;

/** The id of the summary pop-up. */
export const MORE = "more";

export type Condition = { kind: "stat"; stat: string; target: number } | { kind: "all"; of: string[] };

export interface Achievement {
  id: string;
  /** Shown as a mystery until it is unlocked. */
  hidden?: boolean;
  when: Condition;
}

export interface Defs {
  /** Every counter and how it grows. */
  stats: Record<string, "total" | "best">;
  achievements: Achievement[];
}

export const EXAMPLE_DEFS: Defs = {
  stats: { jumps: "total", coins: "total", "best-combo": "best" },
  achievements: [
    { id: "first-jump", when: { kind: "stat", stat: "jumps", target: 1 } },
    { id: "jumper", when: { kind: "stat", stat: "jumps", target: 100 } },
    { id: "combo-5", hidden: true, when: { kind: "stat", stat: "best-combo", target: 5 } },
    { id: "rich", when: { kind: "stat", stat: "coins", target: 500 } },
    { id: "all-rounder", when: { kind: "all", of: ["first-jump", "jumper", "combo-5", "rich"] } },
  ],
};

export type Outcome = "ok" | "ignored";

export interface State {
  defs: Defs;
  stats: Record<string, number>;
  /** Unlocked achievements, in the order they unlocked, each once. */
  unlocked: string[];
  /** The pop-up on screen, or null. */
  toast: string | null;
  /** Seconds the pop-up has left. */
  left: number;
  /** Pop-ups waiting behind it. */
  queue: string[];
  /** Unlocks that did not fit in the line and wait to be folded into one summary. */
  more: number;
  outcome: Outcome;
}

export type Action = { type: "record"; stat: string; value: number } | { type: "check" } | { type: "tick"; dt: number };

export function initialState(_params: Params = DEFAULT_PARAMS, defs: Defs = EXAMPLE_DEFS, stats: Record<string, number> = {}): State {
  return { defs, stats: { ...stats }, unlocked: [], toast: null, left: 0, queue: [], more: 0, outcome: "ok" };
}

export const valueOf = (state: Pick<State, "stats">, stat: string) => state.stats[stat] ?? 0;

function met(a: Achievement, state: Pick<State, "stats" | "unlocked">): boolean {
  if (a.when.kind === "stat") return valueOf(state, a.when.stat) >= a.when.target;
  return a.when.of.every((id) => state.unlocked.includes(id));
}

/** Puts one unlock on screen, in the line, or in the summary. */
function announce(state: State, id: string, params: Params): State {
  if (state.toast === null) return { ...state, toast: id, left: params.toastTime };
  if (state.queue.length < Math.max(1, Math.floor(params.queueLimit))) return { ...state, queue: [...state.queue, id] };
  return { ...state, more: state.more + 1 };
}

/** Unlocks everything whose condition holds, again and again, so a "collect them all" goal unlocks in
    the same moment as the last goal it waits for. */
export function unlockWhatIsMet(state: State, params: Params): State {
  let s = state;
  for (let pass = 0; pass <= s.defs.achievements.length; pass++) {
    const next = s.defs.achievements.find((a) => !s.unlocked.includes(a.id) && met(a, s));
    if (!next) break;
    s = announce({ ...s, unlocked: [...s.unlocked, next.id] }, next.id, params);
  }
  return s;
}

export interface Progress {
  id: string;
  /** False while a hidden goal is still locked: the screen shows a mystery. */
  revealed: boolean;
  unlocked: boolean;
  have: number;
  target: number;
  /** From 0 to 1. */
  fraction: number;
}

/** What the achievements screen shows for each goal. */
export function view(state: State): Progress[] {
  return state.defs.achievements.map((a) => {
    const unlocked = state.unlocked.includes(a.id);
    const revealed = unlocked || !a.hidden;
    const target = a.when.kind === "stat" ? a.when.target : a.when.of.length;
    const have = a.when.kind === "stat" ? valueOf(state, a.when.stat) : a.when.of.filter((id) => state.unlocked.includes(id)).length;
    const fraction = unlocked ? 1 : target <= 0 ? 1 : Math.min(1, Math.max(0, have / target));
    return { id: a.id, revealed, unlocked, have: revealed ? Math.min(have, target) : 0, target: revealed ? target : 0, fraction: revealed ? fraction : 0 };
  });
}

/** Which state of the diagram the pop-ups are in. */
export function phase(state: State): "quiet" | "showing" | "backlog" | "complete" {
  if (state.toast === null) return state.unlocked.length === state.defs.achievements.length ? "complete" : "quiet";
  return state.queue.length > 0 || (state.more > 0 && state.toast !== MORE) ? "backlog" : "showing";
}

export function reduce(state: State, action: Action, params: Params): State {
  switch (action.type) {
    case "record": {
      const kind = state.defs.stats[action.stat];
      // A counter never goes down and a broken number counts for nothing.
      if (kind === undefined || !Number.isFinite(action.value) || (kind === "total" && action.value <= 0)) return { ...state, outcome: "ignored" };
      const now = valueOf(state, action.stat);
      const value = kind === "total" ? now + action.value : Math.max(now, action.value);
      if (!Number.isFinite(value)) return { ...state, outcome: "ignored" };
      return { ...unlockWhatIsMet({ ...state, stats: { ...state.stats, [action.stat]: value } }, params), outcome: value === now ? "ignored" : "ok" };
    }
    case "check":
      return { ...unlockWhatIsMet(state, params), outcome: "ok" };
    case "tick": {
      if (state.toast === null) return { ...state, outcome: "ignored" };
      const left = state.left - (Number.isFinite(action.dt) ? Math.max(0, action.dt) : 0);
      if (left > TIMER_EPSILON) return { ...state, left, outcome: "ok" };
      // The pop-up is done. Next in line comes up with a full time of its own. A summary that ends
      // has told all it held, those folded in while it showed included, so its count goes.
      const more = state.toast === MORE ? 0 : state.more;
      if (state.queue.length > 0) return { ...state, toast: state.queue[0], queue: state.queue.slice(1), left: params.toastTime, more, outcome: "ok" };
      if (more > 0) return { ...state, toast: MORE, left: params.toastTime, outcome: "ok" };
      return { ...state, toast: null, left: 0, more: 0, outcome: "ok" };
    }
  }
}
