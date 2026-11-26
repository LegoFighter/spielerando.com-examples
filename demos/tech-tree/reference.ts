/* A tech tree: projects the player researches over time. Each one has a price, an amount of work and
   other projects that must be finished first. One project runs at a time, the rest wait in a queue.
   Unlike a skill tree, which is bought at once with points, research takes time, and the time is
   what has to be handled with care.

   Rules that go wrong. The price is paid when a project starts, not when it is queued, so a queue
   costs nothing until its turn. A project can be queued behind the one it needs, but it can never be
   queued ahead of it, and taking a project out of the queue takes out everything waiting on it.
   Time is carried over: when one project ends in the middle of a tick, the rest of that tick goes to
   the next one. Cancelling gives back only part of the price, less for work already done, and the work
   is lost, so cancelling and restarting is never a way to make money.

   `phase` names where the research is, for the model in mechanic.json. Time and money come in as
   values: dt is seconds, income is an amount. */

export interface Params {
  /** Work done per second. */
  researchRate: number;
  /** Share of the price handed back for the unfinished part of a cancelled project. */
  cancelRefund: number;
  /** Projects that may wait behind the running one. */
  queueLimit: number;
  /** Money in the bank at the start. */
  startingBank: number;
}

export const DEFAULT_PARAMS: Params = { researchRate: 1, cancelRefund: 0.5, queueLimit: 4, startingBank: 25 };

export interface Tech {
  id: string;
  /** Paid when the project starts. */
  cost: number;
  /** Work needed; takes work / researchRate seconds. */
  work: number;
  requires: string[];
}

export const EXAMPLE_TREE: Tech[] = [
  { id: "pottery", cost: 10, work: 5, requires: [] },
  { id: "weaving", cost: 10, work: 5, requires: [] },
  { id: "irrigation", cost: 20, work: 10, requires: ["pottery"] },
  { id: "looms", cost: 20, work: 10, requires: ["weaving"] },
  { id: "dyes", cost: 30, work: 12, requires: ["pottery", "weaving"] },
  { id: "trade", cost: 50, work: 20, requires: ["irrigation", "looms"] },
];

export interface State {
  tree: Tech[];
  bank: number;
  /** Finished projects, in the order they finished. */
  researched: string[];
  /** The running project and the work done on it. */
  active: { id: string; progress: number } | null;
  /** Waiting projects, in order. */
  queue: string[];
}

export type Action = { type: "enqueue"; tech: string } | { type: "cancel"; tech: string } | { type: "income"; amount: number } | { type: "tick"; dt: number };

export type Phase = "idle" | "researching" | "stalled";

/** Summing time leaves rounding error: a project is done when the time it still needs is this small. */
export const TIME_EPSILON = 1e-9;

export function initialState(params: Params = DEFAULT_PARAMS, tree: Tech[] = EXAMPLE_TREE): State {
  return { tree, bank: params.startingBank, researched: [], active: null, queue: [] };
}

export function phase(state: State): Phase {
  if (state.active) return "researching";
  return state.queue.length > 0 ? "stalled" : "idle";
}

const find = (state: Pick<State, "tree">, id: string) => state.tree.find((t) => t.id === id);

/** Problems that make a tree unusable: unknown projects, projects needing themselves, bad numbers. */
export function validateTree(tree: Tech[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const t of tree) {
    if (ids.has(t.id)) problems.push(`"${t.id}" appears twice`);
    ids.add(t.id);
    if (!(t.cost >= 0) || !(t.work > 0)) problems.push(`"${t.id}" needs a cost of 0 or more and work above 0`);
  }
  for (const t of tree) for (const r of t.requires) if (!ids.has(r)) problems.push(`"${t.id}" needs "${r}", which does not exist`);
  const byId = new Map(tree.map((t) => [t.id, t]));
  const mark = new Map<string, "open" | "done">();
  const visit = (id: string, trail: string[]): void => {
    if (mark.get(id) === "done") return;
    if (mark.get(id) === "open") {
      problems.push(`a loop: ${[...trail, id].join(" -> ")}`);
      return;
    }
    mark.set(id, "open");
    for (const r of byId.get(id)?.requires ?? []) if (byId.has(r)) visit(r, [...trail, id]);
    mark.set(id, "done");
  };
  for (const t of tree) visit(t.id, []);
  return problems;
}

/** The tech and everything in the queue that waits on it, however far down. */
function withDependants(state: State, tech: string): Set<string> {
  const gone = new Set([tech]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of state.queue) {
      if (!gone.has(id) && find(state, id)?.requires.some((r) => gone.has(r))) {
        gone.add(id);
        grew = true;
      }
    }
  }
  return gone;
}

/** Starts the first waiting project if nothing runs and its price can be paid. */
function start(state: State): State {
  if (state.active || state.queue.length === 0) return state;
  const head = find(state, state.queue[0]);
  if (!head || state.bank < head.cost) return state;
  return { ...state, bank: state.bank - head.cost, active: { id: head.id, progress: 0 }, queue: state.queue.slice(1) };
}

function advance(state: State, dt: number, params: Params): State {
  let s = start(state);
  let remaining = dt;
  while (remaining > 0 && s.active) {
    const tech = find(s, s.active.id) as Tech;
    const needed = (tech.work - s.active.progress) / params.researchRate;
    if (needed <= remaining + TIME_EPSILON) {
      // Finished part-way through the tick: the rest of the tick goes on to the next project.
      remaining -= needed;
      s = start({ ...s, researched: [...s.researched, tech.id], active: null });
    } else {
      s = { ...s, active: { id: tech.id, progress: s.active.progress + params.researchRate * remaining } };
      remaining = 0;
    }
  }
  return s;
}

export function reduce(state: State, action: Action, params: Params = DEFAULT_PARAMS): State {
  switch (action.type) {
    case "enqueue": {
      const tech = find(state, action.tech);
      if (!tech || state.researched.includes(tech.id) || state.active?.id === tech.id || state.queue.includes(tech.id)) return state;
      if (state.queue.length >= params.queueLimit) return state;
      // Each need must be finished, running, or ahead of this one in the queue.
      const ahead = (id: string) => state.researched.includes(id) || state.active?.id === id || state.queue.includes(id);
      if (!tech.requires.every(ahead)) return state;
      return start({ ...state, queue: [...state.queue, tech.id] });
    }
    case "cancel": {
      const gone = withDependants(state, action.tech);
      if (state.active?.id === action.tech) {
        const tech = find(state, action.tech) as Tech;
        const refund = Math.floor(tech.cost * params.cancelRefund * (1 - state.active.progress / tech.work));
        return start({ ...state, bank: state.bank + refund, active: null, queue: state.queue.filter((id) => !gone.has(id)) });
      }
      if (!state.queue.includes(action.tech)) return state;
      return start({ ...state, queue: state.queue.filter((id) => !gone.has(id)) });
    }
    case "income":
      if (!Number.isFinite(action.amount) || action.amount <= 0) return state;
      return start({ ...state, bank: state.bank + action.amount });
    case "tick":
      if (!Number.isFinite(action.dt) || action.dt <= 0) return state;
      return advance(state, action.dt, params);
  }
}
