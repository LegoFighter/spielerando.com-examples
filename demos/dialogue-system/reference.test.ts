import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_GRAPH, type Graph, type State, initialState, reduce, validateGraph, visibleChoices } from "./reference.ts";

const P = DEFAULT_PARAMS;
const ids = (s: Parameters<typeof visibleChoices>[0]) => visibleChoices(s).map((c) => c.id);

test("conversation-starts-at-the-start-node", () => {
  const s = initialState(P);
  assert.equal(s.node, "greet");
  assert.deepEqual(s.history, ["The gate is shut."]);
});

test("a-condition-hides-a-choice", () => {
  assert.deepEqual(ids(initialState(P)), ["ask", "leave"]);
  assert.deepEqual(ids(initialState(P, EXAMPLE_GRAPH, ["has-key"])), ["ask", "key", "leave"]);
});

test("a-forbidding-flag-hides-a-choice", () => {
  const graph: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", choices: [{ id: "c", text: "c", next: null, forbids: ["seen"] }, { id: "d", text: "d", next: null }] } } };
  assert.deepEqual(ids(initialState(P, graph, ["seen"])), ["d"]);
});

test("a-hidden-choice-cannot-be-taken", () => {
  const start = initialState(P);
  assert.equal(reduce(start, { type: "choose", choice: "key" }, P), start);
  assert.equal(reduce(start, { type: "choose", choice: "nothing" }, P), start);
});

test("taking-a-choice-sets-its-flags-and-moves-on", () => {
  const s = reduce(initialState(P), { type: "choose", choice: "ask" }, P);
  assert.equal(s.node, "reason");
  assert.deepEqual(s.flags, ["asked"]);
});

test("a-once-only-choice-goes-away", () => {
  let s = reduce(initialState(P), { type: "choose", choice: "ask" }, P);
  s = reduce(s, { type: "next" }, P);
  assert.equal(s.node, "greet");
  assert.deepEqual(ids(s), ["leave"]);
});

test("next-does-nothing-while-choices-are-waiting", () => {
  const start = initialState(P);
  assert.equal(reduce(start, { type: "next" }, P), start);
});

test("the-end-is-the-end", () => {
  const s = reduce(initialState(P), { type: "choose", choice: "leave" }, P);
  assert.equal(s.node, null);
  assert.equal(reduce(s, { type: "next" }, P), s);
  assert.equal(reduce(s, { type: "choose", choice: "ask" }, P), s);
});

test("history-stays-within-its-limit", () => {
  const params = { historyLimit: 2 };
  const graph: Graph = { start: "a", nodes: { a: { speaker: "x", text: "1", next: "b" }, b: { speaker: "x", text: "2", next: "c" }, c: { speaker: "x", text: "3", next: null } } };
  let s = initialState(params, graph);
  s = reduce(reduce(s, { type: "next" }, params), { type: "next" }, params);
  assert.deepEqual(s.history, ["2", "3"]);
});

test("validate-finds-soft-locks-and-bad-links", () => {
  assert.deepEqual(validateGraph(EXAMPLE_GRAPH), []);
  const locked: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", choices: [{ id: "c", text: "c", next: null, requires: ["f"] }] } } };
  assert.ok(validateGraph(locked).some((p) => p.includes("soft-lock")));
  const onlyOnce: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", choices: [{ id: "c", text: "c", next: "a", once: true }] } } };
  assert.ok(validateGraph(onlyOnce).some((p) => p.includes("soft-lock")));
  const bad: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", next: "gone" } } };
  assert.ok(validateGraph(bad).some((p) => p.includes("unknown")));
  const lonely: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", next: null }, b: { speaker: "x", text: "b", next: null } } };
  assert.ok(validateGraph(lonely).some((p) => p.includes("cannot be reached")));
  assert.ok(validateGraph({ start: "z", nodes: {} }).length > 0);
});

test("validate-finds-a-conversation-that-never-ends", () => {
  const speak = (next: string): Graph["nodes"][string] => ({ speaker: "x", text: "t", next });
  const answer = (id: string, next: string | null, over = {}) => ({ id, text: id, next, ...over });
  const loop: Graph = { start: "a", nodes: { a: speak("b"), b: { speaker: "x", text: "b", choices: [answer("back", "a")] } } };
  assert.ok(validateGraph(loop).some((p) => p.includes("can never end")));
  assert.ok(validateGraph({ start: "a", nodes: { a: speak("a") } }).some((p) => p.includes("can never end")));
  // A way out that needs a flag is no way out: not every player has it.
  const flagged: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", choices: [answer("stay", "a"), answer("leave", null, { requires: ["key"] })] } } };
  assert.ok(validateGraph(flagged).some((p) => p.includes("can never end")));
  // One plain way out anywhere on the loop is enough.
  const open: Graph = { start: "a", nodes: { a: speak("b"), b: { speaker: "x", text: "b", choices: [answer("back", "a"), answer("leave", null)] } } };
  assert.deepEqual(validateGraph(open), []);
});

test("a-broken-link-stops-every-action-the-same-way", () => {
  const message = /broken link: the conversation has no node "gone"/;
  const byLine: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", next: "gone" } } };
  const byAnswer: Graph = { start: "a", nodes: { a: { speaker: "x", text: "a", choices: [{ id: "c", text: "c", next: "gone" }] } } };
  assert.throws(() => reduce(initialState(P, byLine), { type: "next" }, P), message);
  assert.throws(() => reduce(initialState(P, byAnswer), { type: "choose", choice: "c" }, P), message);
  // A start that is not there fails the same way, for both actions.
  const lost = initialState(P, { start: "gone", nodes: {} });
  assert.throws(() => reduce(lost, { type: "next" }, P), message);
  assert.throws(() => reduce(lost, { type: "choose", choice: "c" }, P), message);
});

/** A random graph that passes the validator: every node with choices has a plain way out, and the
    plain links run from the first node to the last, which ends. */
function anyGraph(r: Rng): Graph {
  const count = int(r, 1, 10);
  const name = (i: number) => `n${i}`;
  const target = () => (chance(r, 0.25) ? null : name(int(r, 0, count - 1)));
  const nodes: Graph["nodes"] = {};
  for (let i = 0; i < count; i++) {
    if (chance(r, 0.5)) nodes[name(i)] = { speaker: "x", text: `line ${i}`, next: target() };
    else {
      const extra = Array.from({ length: int(r, 0, 3) }, (_, k) => ({
        id: `c${i}-${k}`,
        text: "c",
        next: target(),
        ...(chance(r) ? { requires: [pick(r, ["a", "b"])] } : {}),
        ...(chance(r) ? { forbids: [pick(r, ["a", "b"])] } : {}),
        ...(chance(r) ? { sets: [pick(r, ["a", "b", "c"])] } : {}),
        ...(chance(r) ? { once: true } : {}),
      }));
      nodes[name(i)] = { speaker: "x", text: `line ${i}`, choices: [...extra, { id: `plain-${i}`, text: "go", next: target() }] };
    }
  }
  // Every node after the first can be reached from the one before it.
  for (let i = 1; i < count; i++) {
    const node = nodes[name(i - 1)];
    if (node.choices) node.choices.push({ id: `link-${i}`, text: "on", next: name(i) });
    else node.next = name(i);
  }
  const last = nodes[name(count - 1)];
  if (last.choices) last.choices.push({ id: "out", text: "out", next: null });
  else last.next = null;
  return { start: name(0), nodes };
}

/** Whether real play, from here, can reach an end: every action on offer, followed through. */
function endInReach(from: State): boolean {
  const seen = new Set<string>();
  const queue = [from];
  while (queue.length > 0) {
    const s = queue.pop()!;
    if (s.node === null) return true;
    const key = JSON.stringify([s.node, [...s.flags].sort(), [...s.taken].sort()]);
    if (seen.has(key)) continue;
    seen.add(key);
    const offered = visibleChoices(s);
    const actions: Action[] = offered.length > 0 ? offered.map((c) => ({ type: "choose", choice: c.id })) : [{ type: "next" }];
    for (const action of actions) queue.push(reduce(s, action, P));
  }
  return false;
}

test("property: a valid graph is never stuck, whatever the player does", (t) => {
  forAll(t, 131, 500, (r) => {
    const graph = anyGraph(r);
    assert.deepEqual(validateGraph(graph), []);
    let s = initialState(P, graph, chance(r) ? ["a"] : []);
    for (let i = 0; i < 200 && s.node !== null; i++) {
      const node = graph.nodes[s.node];
      assert.ok(node, "left the graph");
      if (node.choices?.length) {
        const offered = visibleChoices(s);
        assert.ok(offered.length > 0, "nothing on offer");
        s = reduce(s, { type: "choose", choice: pick(r, offered).id }, P);
      } else s = reduce(s, { type: "next" }, P);
    }
  });
});

test("property: in a valid graph the end stays in reach, whatever the player has done", (t) => {
  forAll(t, 135, 200, (r) => {
    const graph = anyGraph(r);
    assert.deepEqual(validateGraph(graph), []);
    let s = initialState(P, graph, chance(r) ? ["a"] : []);
    for (let i = 0; i < 30 && s.node !== null; i++) {
      assert.ok(endInReach(s), `no way to the end from ${s.node}`);
      const offered = visibleChoices(s);
      s = offered.length ? reduce(s, { type: "choose", choice: pick(r, offered).id }, P) : reduce(s, { type: "next" }, P);
    }
  });
});

test("property: only choices on offer change anything", (t) => {
  forAll(t, 132, 500, (r) => {
    const graph = anyGraph(r);
    let s = initialState(P, graph);
    for (let i = 0; i < 100 && s.node !== null; i++) {
      const offered = new Set(visibleChoices(s).map((c) => c.id));
      const all = (graph.nodes[s.node].choices ?? []).map((c) => c.id);
      if (!all.length) {
        s = reduce(s, { type: "next" }, P);
        continue;
      }
      const choice = pick(r, all);
      const after = reduce(s, { type: "choose", choice }, P);
      if (!offered.has(choice)) assert.equal(after, s);
      s = after;
    }
  });
});

test("property: flags are only ever added, and a once-only choice is taken at most once", (t) => {
  forAll(t, 133, 500, (r) => {
    const graph = anyGraph(r);
    let s = initialState(P, graph);
    for (let i = 0; i < 200 && s.node !== null; i++) {
      const before = s;
      const offered = visibleChoices(s);
      s = offered.length ? reduce(s, { type: "choose", choice: pick(r, offered).id }, P) : reduce(s, { type: "next" }, P);
      for (const f of before.flags) assert.ok(s.flags.includes(f));
      assert.equal(new Set(s.taken).size, s.taken.length);
    }
  });
});

test("property: the history never passes its limit", (t) => {
  forAll(t, 134, 300, (r) => {
    const params = { historyLimit: int(r, 1, 6) };
    const graph = anyGraph(r);
    let s = initialState(params, graph);
    for (let i = 0; i < 100 && s.node !== null; i++) {
      const offered = visibleChoices(s);
      s = offered.length ? reduce(s, { type: "choose", choice: pick(r, offered).id }, params) : reduce(s, { type: "next" }, params);
      assert.ok(s.history.length <= params.historyLimit);
    }
  });
});
