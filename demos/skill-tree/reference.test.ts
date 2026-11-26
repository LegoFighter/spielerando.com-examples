import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_TREE, type SkillNode, type State, canBuy, canRefund, initialState, rankOf, reduce, requirementsMet, spentPoints, validateTree } from "./reference.ts";

const P = DEFAULT_PARAMS;

function withPoints(points: number, ranks: State["ranks"] = {}, tree: SkillNode[] = EXAMPLE_TREE): State {
  return { ...initialState(P, tree), points, ranks };
}

test("buying-spends-the-cost", () => {
  const s = reduce(withPoints(3), { type: "buy", node: "strike" }, P);
  assert.equal(rankOf(s, "strike"), 1);
  assert.equal(s.points, 2);
});

test("cannot-buy-without-the-prerequisite", () => {
  const start = withPoints(10);
  assert.equal(reduce(start, { type: "buy", node: "cleave" }, P), start);
});

test("prerequisite-rank-must-be-reached", () => {
  const short = withPoints(10, { strike: 1 });
  assert.equal(canBuy(short, "cleave"), false);
  assert.equal(canBuy(withPoints(10, { strike: 2 }), "cleave"), true);
});

test("all-prerequisites-are-needed", () => {
  assert.equal(canBuy(withPoints(10, { strike: 1 }), "riposte"), false);
  assert.equal(canBuy(withPoints(10, { strike: 1, guard: 1 }), "riposte"), true);
});

test("cannot-buy-past-max-rank", () => {
  const start = withPoints(10, { guard: 2 });
  assert.equal(reduce(start, { type: "buy", node: "guard" }, P), start);
});

test("cannot-buy-without-points", () => {
  const start = withPoints(1, { strike: 2 });
  assert.equal(reduce(start, { type: "buy", node: "cleave" }, P), start);
});

test("refund-returns-the-cost", () => {
  const s = reduce(withPoints(0, { guard: 2 }), { type: "refund", node: "guard" }, P);
  assert.equal(rankOf(s, "guard"), 1);
  assert.equal(s.points, 1);
});

test("refund-refused-while-a-node-depends-on-it", () => {
  const start = withPoints(0, { strike: 2, cleave: 1 });
  assert.equal(canRefund(start, "strike"), false);
  assert.equal(reduce(start, { type: "refund", node: "strike" }, P), start);
});

test("refund-allowed-above-what-dependants-need", () => {
  const start = withPoints(0, { strike: 3, cleave: 1 });
  assert.equal(rankOf(reduce(start, { type: "refund", node: "strike" }, P), "strike"), 2);
});

test("respec-returns-everything", () => {
  const s = reduce(withPoints(1, { strike: 2, cleave: 1 }), { type: "respec" }, P);
  assert.deepEqual(s.ranks, {});
  assert.equal(s.points, 1 + 2 + 2);
});

test("validate-finds-cycles-and-unknown-nodes", () => {
  assert.deepEqual(validateTree(EXAMPLE_TREE), []);
  const a: SkillNode = { id: "a", cost: 1, maxRank: 1, requires: [{ node: "b", rank: 1 }] };
  const b: SkillNode = { id: "b", cost: 1, maxRank: 1, requires: [{ node: "a", rank: 1 }] };
  assert.ok(validateTree([a, b]).some((p) => p.includes("cycle")));
  assert.ok(validateTree([{ ...a, requires: [{ node: "gone", rank: 1 }] }]).some((p) => p.includes("unknown")));
  assert.ok(validateTree([{ ...a, requires: [{ node: "b", rank: 2 }] }, { ...b, requires: [] }]).some((p) => p.includes("cannot reach")));
});

/** A random tree that is acyclic by construction: a node only requires earlier nodes. */
function anyTree(r: Rng): SkillNode[] {
  const size = int(r, 1, 10);
  const tree: SkillNode[] = [];
  for (let i = 0; i < size; i++) {
    const requires = tree.filter(() => chance(r, 0.35)).map((n) => ({ node: n.id, rank: int(r, 1, n.maxRank) }));
    tree.push({ id: `n${i}`, cost: int(r, 0, 3), maxRank: int(r, 1, 4), requires });
  }
  return tree;
}

function anyAction(r: Rng, tree: SkillNode[]): Action {
  const node = pick(r, tree).id;
  return pick<Action>(r, [{ type: "levelUp" }, { type: "levelUp" }, { type: "buy", node }, { type: "buy", node }, { type: "refund", node }, ...(chance(r, 0.1) ? [{ type: "respec" } as Action] : [])]);
}

test("property: every action leaves the ranks closed under the prerequisites", (t) => {
  forAll(t, 101, 500, (r) => {
    const tree = anyTree(r);
    assert.deepEqual(validateTree(tree), []);
    let s = initialState(P, tree);
    for (let i = 0; i < 150; i++) {
      s = reduce(s, anyAction(r, tree), P);
      for (const n of tree) if (rankOf(s, n.id) > 0) assert.ok(requirementsMet(n, s.ranks), `${n.id} stands without its requirements`);
    }
  });
});

test("property: points earned always equal points held plus points spent", (t) => {
  forAll(t, 102, 500, (r) => {
    const tree = anyTree(r);
    const params = { pointsPerLevel: int(r, 1, 3) };
    let s = initialState(params, tree);
    for (let i = 0; i < 150; i++) {
      s = reduce(s, anyAction(r, tree), params);
      assert.equal(s.points + spentPoints(s), s.level * params.pointsPerLevel);
      assert.ok(s.points >= 0);
    }
  });
});

test("property: ranks stay between zero and the node's maximum", (t) => {
  forAll(t, 103, 500, (r) => {
    const tree = anyTree(r);
    let s = initialState(P, tree);
    for (let i = 0; i < 150; i++) {
      s = reduce(s, anyAction(r, tree), P);
      for (const n of tree) assert.ok(rankOf(s, n.id) >= 0 && rankOf(s, n.id) <= n.maxRank);
    }
  });
});

test("property: an acyclic tree can always be bought out with enough points", (t) => {
  forAll(t, 104, 300, (r) => {
    const tree = anyTree(r);
    let s: State = { ...initialState(P, tree), points: 1000 };
    for (let pass = 0; pass < tree.length + 5; pass++) for (const n of tree) while (canBuy(s, n.id)) s = reduce(s, { type: "buy", node: n.id }, P);
    for (const n of tree) assert.equal(rankOf(s, n.id), n.maxRank);
  });
});
