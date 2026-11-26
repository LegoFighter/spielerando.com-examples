/* Quest log: a list of quests, each with goals that count up. A quest is open, active, ready to hand
   in, done or failed. Game events add to the goals of every active quest that wants them, progress is
   held at the goal, a quest with a hand-in waits for the player before it is done, and the log shows
   one tracked quest at a time.

   There is no clock and no randomness: every action is one value in and the new state out. */

export interface Params {
  /** Quests that can be active (or waiting for hand-in) at once. */
  maxActive: number;
  /** 1: abandoning a quest keeps its progress. 0: it starts from zero when taken again. */
  keepProgressOnAbandon: number;
}

export const DEFAULT_PARAMS: Params = { maxActive: 5, keepProgressOnAbandon: 0 };

export interface Goal {
  id: string;
  /** The game event that counts toward this goal. */
  event: string;
  /** How many times the event is needed. */
  need: number;
  /** Not needed to finish the quest. */
  optional?: boolean;
}

export interface QuestDef {
  id: string;
  goals: Goal[];
  /** The player must go back to hand it in. Otherwise it is done the moment the goals are met. */
  handIn: boolean;
  /** A quest that must be done before this one can be taken. */
  requires?: string;
}

export const QUESTS: QuestDef[] = [
  { id: "wolves", goals: [{ id: "kill", event: "wolf-killed", need: 3 }, { id: "pelt", event: "pelt-found", need: 1, optional: true }], handIn: true },
  { id: "cull", goals: [{ id: "kill", event: "wolf-killed", need: 2 }], handIn: false },
  { id: "bridge", goals: [{ id: "wood", event: "wood-gathered", need: 5 }, { id: "nails", event: "nail-found", need: 2 }], handIn: false },
  { id: "message", goals: [{ id: "deliver", event: "letter-delivered", need: 1 }], handIn: false, requires: "wolves" },
  { id: "rescue", goals: [{ id: "find", event: "child-found", need: 1 }], handIn: true },
];

export type Status = "open" | "active" | "ready" | "done" | "failed";

export interface QuestState {
  status: Status;
  /** Times each goal has been counted, held at its need. */
  progress: Record<string, number>;
}

export interface State {
  quests: Record<string, QuestState>;
  /** The quest the log shows first, or null. */
  tracked: string | null;
  /** The quest the last action was about. */
  focus: string;
  outcome: "ok" | "refused" | "ignored";
}

export type Action =
  | { type: "accept"; quest: string }
  | { type: "event"; name: string; amount?: number }
  | { type: "handIn"; quest: string }
  | { type: "abandon"; quest: string }
  | { type: "fail"; quest: string }
  | { type: "retry"; quest: string }
  | { type: "track"; quest: string };

const zero = (def: QuestDef): Record<string, number> => Object.fromEntries(def.goals.map((g) => [g.id, 0]));

export function initialState(_params: Params = DEFAULT_PARAMS, catalog: QuestDef[] = QUESTS): State {
  return { quests: Object.fromEntries(catalog.map((q) => [q.id, { status: "open" as Status, progress: zero(q) }])), tracked: null, focus: catalog[0].id, outcome: "ok" };
}

/** The status of a quest, the one the last action was about unless another is named. */
export function phase(state: State, quest: string = state.focus): Status {
  return state.quests[quest].status;
}

const busy = (s: Status) => s === "active" || s === "ready";

/** Every required goal met. */
export function goalsMet(def: QuestDef, progress: Record<string, number>): boolean {
  return def.goals.every((g) => g.optional || progress[g.id] >= g.need);
}

/** How many quests take up a place in the log. */
export function activeCount(state: State): number {
  return Object.values(state.quests).filter((q) => busy(q.status)).length;
}

/** Keeps the tracked quest one that is still being worked on: if it is not, the next one takes over. */
function settle(state: State, catalog: QuestDef[]): State {
  if (state.tracked && busy(state.quests[state.tracked].status)) return state;
  const next = catalog.find((q) => busy(state.quests[q.id].status));
  return { ...state, tracked: next ? next.id : null };
}

/** What a quest becomes when its goals have just been met. */
function completed(def: QuestDef): Status {
  return def.handIn ? "ready" : "done";
}

export function reduce(state: State, action: Action, params: Params, catalog: QuestDef[] = QUESTS): State {
  const ignore = (): State => ({ ...state, outcome: "ignored" });
  const refuse = (focus: string): State => ({ ...state, focus, outcome: "refused" });
  const put = (id: string, quest: QuestState): State => settle({ ...state, quests: { ...state.quests, [id]: quest }, focus: id, outcome: "ok" }, catalog);

  if (action.type === "event") {
    const times = Number.isFinite(action.amount ?? 1) ? Math.trunc(action.amount ?? 1) : 0;
    if (typeof action.name !== "string" || times < 1) return ignore();
    let next = state;
    let touched = false;
    for (const def of catalog) {
      const q = next.quests[def.id];
      if (!busy(q.status)) continue;
      const hit = def.goals.filter((g) => g.event === action.name && (q.status === "active" || g.optional));
      if (hit.length === 0) continue;
      const progress = { ...q.progress };
      for (const g of hit) progress[g.id] = Math.min(g.need, progress[g.id] + times);
      // A goal that was already full has nothing to count: the event is not a change for this quest.
      if (hit.every((g) => progress[g.id] === q.progress[g.id])) continue;
      const status = q.status === "active" && goalsMet(def, progress) ? completed(def) : q.status;
      next = { ...next, quests: { ...next.quests, [def.id]: { status, progress } }, focus: def.id };
      touched = true;
    }
    return touched ? settle({ ...next, outcome: "ok" }, catalog) : ignore();
  }

  const def = catalog.find((q) => q.id === action.quest);
  if (!def) return ignore();
  const q = state.quests[def.id];

  switch (action.type) {
    case "accept": {
      if (q.status !== "open") return refuse(def.id);
      if (def.requires && state.quests[def.requires]?.status !== "done") return refuse(def.id);
      if (activeCount(state) >= Math.max(1, Math.floor(params.maxActive))) return refuse(def.id);
      // Progress kept from an earlier try may already be enough.
      return put(def.id, { status: goalsMet(def, q.progress) ? completed(def) : "active", progress: q.progress });
    }
    case "handIn":
      return q.status === "ready" ? put(def.id, { ...q, status: "done" }) : refuse(def.id);
    case "abandon":
      return busy(q.status) ? put(def.id, { status: "open", progress: params.keepProgressOnAbandon >= 1 ? q.progress : zero(def) }) : refuse(def.id);
    case "fail":
      return busy(q.status) ? put(def.id, { ...q, status: "failed" }) : refuse(def.id);
    case "retry":
      return q.status === "failed" ? put(def.id, { status: "open", progress: zero(def) }) : refuse(def.id);
    case "track":
      return busy(q.status) ? { ...state, tracked: def.id, focus: def.id, outcome: "ok" } : refuse(def.id);
  }
}
