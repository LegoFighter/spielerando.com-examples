/* A skill tree: nodes with ranks, bought with points, each needing others first. The structure is
   data, checked once by `validateTree`; the rules are the same for any tree.

   The rule that goes wrong is the refund: taking a rank back must never leave a node standing whose
   prerequisite is gone. A node that others still need cannot be refunded, so the ranks stay closed
   under the prerequisites after every action. */

export interface Params {
  /** Points gained per level. */
  pointsPerLevel: number;
}

export const DEFAULT_PARAMS: Params = { pointsPerLevel: 1 };

export interface Requirement {
  node: string;
  /** The rank that node must have. */
  rank: number;
}

export interface SkillNode {
  id: string;
  /** Points per rank. */
  cost: number;
  maxRank: number;
  requires: Requirement[];
}

export const EXAMPLE_TREE: SkillNode[] = [
  { id: "strike", cost: 1, maxRank: 3, requires: [] },
  { id: "guard", cost: 1, maxRank: 2, requires: [] },
  { id: "cleave", cost: 2, maxRank: 2, requires: [{ node: "strike", rank: 2 }] },
  { id: "riposte", cost: 2, maxRank: 1, requires: [{ node: "strike", rank: 1 }, { node: "guard", rank: 1 }] },
  { id: "whirl", cost: 3, maxRank: 1, requires: [{ node: "cleave", rank: 1 }, { node: "riposte", rank: 1 }] },
];

export interface State {
  tree: SkillNode[];
  level: number;
  /** Points not yet spent. */
  points: number;
  /** Rank per node id; a node without an entry has rank 0. */
  ranks: Record<string, number>;
}

export type Action = { type: "levelUp" } | { type: "buy"; node: string } | { type: "refund"; node: string } | { type: "respec" };

export function initialState(_params: Params = DEFAULT_PARAMS, tree: SkillNode[] = EXAMPLE_TREE): State {
  return { tree, level: 0, points: 0, ranks: {} };
}

export const rankOf = (state: Pick<State, "ranks">, id: string) => state.ranks[id] ?? 0;

/** Problems that make a tree unusable: unknown nodes, impossible ranks, cycles. Empty when fine. */
export function validateTree(tree: SkillNode[]): string[] {
  const problems: string[] = [];
  const byId = new Map<string, SkillNode>();
  for (const n of tree) {
    if (byId.has(n.id)) problems.push(`"${n.id}" appears twice`);
    byId.set(n.id, n);
    if (!Number.isInteger(n.maxRank) || n.maxRank < 1) problems.push(`"${n.id}" needs a max rank of 1 or more`);
    if (!Number.isInteger(n.cost) || n.cost < 0) problems.push(`"${n.id}" needs a whole cost`);
  }
  for (const n of tree) {
    for (const r of n.requires) {
      const other = byId.get(r.node);
      if (!other) problems.push(`"${n.id}" requires unknown "${r.node}"`);
      else if (r.rank < 1 || r.rank > other.maxRank) problems.push(`"${n.id}" requires a rank "${r.node}" cannot reach`);
    }
  }
  const seen = new Map<string, "visiting" | "done">();
  const visit = (id: string): boolean => {
    if (seen.get(id) === "visiting") return true;
    if (seen.get(id) === "done") return false;
    seen.set(id, "visiting");
    const cycle = (byId.get(id)?.requires ?? []).some((r) => visit(r.node));
    seen.set(id, "done");
    return cycle;
  };
  for (const n of tree) {
    if (visit(n.id)) {
      problems.push(`"${n.id}" is part of a cycle`);
      break;
    }
  }
  return problems;
}

/** Whether a node's requirements hold for these ranks. */
export function requirementsMet(node: SkillNode, ranks: State["ranks"]): boolean {
  return node.requires.every((r) => rankOf({ ranks }, r.node) >= r.rank);
}

export function canBuy(state: State, id: string): boolean {
  const node = state.tree.find((n) => n.id === id);
  return !!node && rankOf(state, id) < node.maxRank && state.points >= node.cost && requirementsMet(node, state.ranks);
}

/** A rank can go back only if every node still standing would keep its requirements. */
export function canRefund(state: State, id: string): boolean {
  const rank = rankOf(state, id);
  if (rank === 0) return false;
  const after = { ...state.ranks, [id]: rank - 1 };
  return state.tree.every((n) => rankOf({ ranks: after }, n.id) === 0 || requirementsMet(n, after));
}

/** Points tied up in the ranks. */
export function spentPoints(state: Pick<State, "tree" | "ranks">): number {
  return state.tree.reduce((sum, n) => sum + n.cost * rankOf(state, n.id), 0);
}

export function reduce(state: State, action: Action, params: Params): State {
  switch (action.type) {
    case "levelUp":
      return { ...state, level: state.level + 1, points: state.points + params.pointsPerLevel };
    case "buy": {
      if (!canBuy(state, action.node)) return state;
      const node = state.tree.find((n) => n.id === action.node)!;
      return { ...state, points: state.points - node.cost, ranks: { ...state.ranks, [node.id]: rankOf(state, node.id) + 1 } };
    }
    case "refund": {
      if (!canRefund(state, action.node)) return state;
      const node = state.tree.find((n) => n.id === action.node)!;
      return { ...state, points: state.points + node.cost, ranks: { ...state.ranks, [node.id]: rankOf(state, node.id) - 1 } };
    }
    case "respec":
      return { ...state, points: state.points + spentPoints(state), ranks: {} };
  }
}
