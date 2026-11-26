/* A dialogue system: a graph of lines. A node says something, then either moves on or offers
   choices, and a choice can depend on flags, set flags, or be available only once.

   The failure that matters is the soft lock: the player reaches a node where every choice is hidden
   and the conversation can neither go on nor end. A loop with no way out is the same failure in a
   quieter form: there is always something to pick, and it never finishes. `validateGraph` finds both
   before the game ships, by checking that every node a player can reach has a way to the end
   whatever the flags are.

   A link to a node that is not there is an error, not a state: in a graph nobody checked, `next`
   and `choose` both stop with the same message. */

export interface Params {
  /** Lines kept in the running history. */
  historyLimit: number;
}

export const DEFAULT_PARAMS: Params = { historyLimit: 50 };

export interface Choice {
  id: string;
  text: string;
  /** The node this leads to, or null to end the conversation. */
  next: string | null;
  /** Shown only if all of these flags are set. */
  requires?: string[];
  /** Hidden if any of these flags is set. */
  forbids?: string[];
  /** Flags set when taken. */
  sets?: string[];
  /** Offered only until it has been taken once. */
  once?: boolean;
}

export interface DialogueNode {
  speaker: string;
  text: string;
  /** The node after this one when there are no choices, or null to end. */
  next?: string | null;
  choices?: Choice[];
}

export interface Graph {
  start: string;
  nodes: Record<string, DialogueNode>;
}

export const EXAMPLE_GRAPH: Graph = {
  start: "greet",
  nodes: {
    greet: {
      speaker: "keeper",
      text: "The gate is shut.",
      choices: [
        { id: "ask", text: "Why is it shut?", next: "reason", once: true, sets: ["asked"] },
        { id: "key", text: "I have the key.", next: "open", requires: ["has-key"] },
        { id: "leave", text: "Never mind.", next: null },
      ],
    },
    reason: { speaker: "keeper", text: "Wolves, since the thaw.", next: "greet" },
    open: { speaker: "keeper", text: "Then go through.", next: null },
  },
};

export interface State {
  graph: Graph;
  /** The current node, or null once the conversation has ended. */
  node: string | null;
  flags: string[];
  /** Ids of the once-only choices already taken. */
  taken: string[];
  /** The lines so far, oldest first, at most `historyLimit`. */
  history: string[];
}

export type Action = { type: "next" } | { type: "choose"; choice: string };

function remember(history: string[], line: string, params: Params): string[] {
  return [...history, line].slice(-params.historyLimit);
}

export function initialState(params: Params = DEFAULT_PARAMS, graph: Graph = EXAMPLE_GRAPH, flags: string[] = []): State {
  const start = graph.nodes[graph.start];
  return { graph, node: graph.start, flags, taken: [], history: start ? remember([], start.text, params) : [] };
}

export function isVisible(choice: Choice, flags: string[], taken: string[]): boolean {
  if (choice.once && taken.includes(choice.id)) return false;
  if ((choice.requires ?? []).some((f) => !flags.includes(f))) return false;
  return !(choice.forbids ?? []).some((f) => flags.includes(f));
}

/** The choices on offer now. */
export function visibleChoices(state: State): Choice[] {
  const node = state.node === null ? undefined : state.graph.nodes[state.node];
  return (node?.choices ?? []).filter((c) => isVisible(c, state.flags, state.taken));
}

/** The node with this id. The one place a broken link surfaces, so every action fails alike. */
function nodeAt(graph: Graph, id: string): DialogueNode {
  const node = graph.nodes[id];
  if (!node) throw new Error(`broken link: the conversation has no node "${id}"`);
  return node;
}

function go(state: State, target: string | null, flags: string[], taken: string[], params: Params): State {
  const node = target === null ? undefined : nodeAt(state.graph, target);
  return { ...state, node: target, flags, taken, history: node ? remember(state.history, node.text, params) : state.history };
}

export function reduce(state: State, action: Action, params: Params): State {
  if (state.node === null) return state;
  const node = nodeAt(state.graph, state.node);
  if (action.type === "next") {
    if (node.choices?.length) return state;
    return go(state, node.next ?? null, state.flags, state.taken, params);
  }
  const choice = visibleChoices(state).find((c) => c.id === action.choice);
  if (!choice) return state;
  const flags = [...new Set([...state.flags, ...(choice.sets ?? [])])];
  const taken = choice.once ? [...state.taken, choice.id] : state.taken;
  return go(state, choice.next, flags, taken, params);
}

/** A choice with no conditions at all, so it is on offer whatever the flags are. */
const isAlwaysOffered = (c: Choice) => !c.once && !c.requires?.length && !c.forbids?.length;

/** The nodes the end can be reached from whatever the flags are, so by plain links and by choices
    with no conditions alone. Grows from the nodes that end outright until nothing more joins. */
function nodesThatCanEnd(graph: Graph): Set<string> {
  const ways = (node: DialogueNode) => (node.choices?.length ? node.choices.filter(isAlwaysOffered).map((c) => c.next) : [node.next ?? null]);
  const canEnd = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const [id, node] of Object.entries(graph.nodes)) {
      if (canEnd.has(id) || !ways(node).some((next) => next === null || canEnd.has(next))) continue;
      canEnd.add(id);
      grew = true;
    }
  }
  return canEnd;
}

/** Problems with a graph: unknown targets, nodes nobody reaches, soft locks, and conversations that
    can never end. Empty when fine. */
export function validateGraph(graph: Graph): string[] {
  const problems: string[] = [];
  const known = (id: string | null | undefined) => id === null || id === undefined || id in graph.nodes;
  if (!(graph.start in graph.nodes)) problems.push(`the start "${graph.start}" is not a node`);
  for (const [id, node] of Object.entries(graph.nodes)) {
    if (!known(node.next)) problems.push(`"${id}" leads to unknown "${node.next}"`);
    for (const c of node.choices ?? []) if (!known(c.next)) problems.push(`"${id}" offers "${c.id}" leading to unknown "${c.next}"`);
    if (node.choices?.length && !node.choices.some(isAlwaysOffered)) problems.push(`"${id}" can soft-lock: every choice has a condition`);
  }
  const reached = new Set<string>();
  const walk = (id: string | null | undefined) => {
    if (id === null || id === undefined || reached.has(id) || !(id in graph.nodes)) return;
    reached.add(id);
    const node = graph.nodes[id];
    walk(node.next);
    for (const c of node.choices ?? []) walk(c.next);
  };
  walk(graph.start);
  for (const id of Object.keys(graph.nodes)) if (!reached.has(id)) problems.push(`"${id}" cannot be reached`);
  const canEnd = nodesThatCanEnd(graph);
  for (const id of reached) if (!canEnd.has(id)) problems.push(`"${id}" can never end: no plain link or choice without conditions leads to an end`);
  return problems;
}
