import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_TREE, type Params, type State, type Tech, initialState, phase, reduce, validateTree } from "./reference.ts";

const P = DEFAULT_PARAMS;

function close(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
}

function run(s: State, actions: Action[], params: Params = P): State {
  for (const a of actions) s = reduce(s, a, params);
  return s;
}
const queue = (...techs: string[]): Action[] => techs.map((tech) => ({ type: "enqueue", tech }));
const tick = (dt: number): Action => ({ type: "tick", dt });
const withBank = (bank: number, params: Params = P): State => ({ ...initialState(params), bank });

test("an-unfinished-prerequisite-blocks-queueing", () => {
  const s = initialState(P);
  assert.equal(reduce(s, { type: "enqueue", tech: "irrigation" }, P), s);
  assert.equal(phase(s), "idle");
});

test("a-chain-can-be-queued-in-order", () => {
  const s = run(initialState(P), queue("pottery", "irrigation", "trade"));
  // trade also needs looms, which is not there yet, so it was refused.
  assert.equal(s.active?.id, "pottery");
  assert.deepEqual(s.queue, ["irrigation"]);
});

test("cost-is-paid-when-research-starts", () => {
  let s = run(initialState(P), queue("pottery"));
  assert.equal(s.bank, 15);
  // A second project only waits, and costs nothing yet.
  s = run(s, queue("weaving"));
  assert.equal(s.bank, 15);
  assert.deepEqual(s.queue, ["weaving"]);
});

test("progress-grows-with-time", () => {
  const s = run(initialState(P), [...queue("pottery"), tick(2)]);
  close(s.active?.progress ?? -1, 2);
});

test("finishing-unlocks-the-tech", () => {
  const s = run(initialState(P), [...queue("pottery"), tick(5)]);
  assert.deepEqual(s.researched, ["pottery"]);
  assert.equal(s.active, null);
  assert.equal(phase(s), "idle");
  // What needed it can be queued now. It costs 20 and only 15 is left, so it waits for money.
  const next = run(s, queue("irrigation"));
  assert.deepEqual(next.queue, ["irrigation"]);
  assert.equal(phase(next), "stalled");
});

test("leftover-time-goes-to-the-next-project", () => {
  const s = run(withBank(100), [...queue("pottery", "irrigation"), tick(7)]);
  assert.deepEqual(s.researched, ["pottery"]);
  assert.equal(s.active?.id, "irrigation");
  close(s.active?.progress ?? -1, 2);
  assert.equal(s.bank, 100 - 10 - 20);
});

test("a-project-that-cannot-be-paid-waits", () => {
  const s = run(withBank(5), [...queue("pottery"), tick(100)]);
  assert.equal(phase(s), "stalled");
  assert.equal(s.bank, 5);
  assert.deepEqual(s.researched, []);
});

test("income-starts-a-waiting-project", () => {
  const s = run(withBank(5), [...queue("pottery"), { type: "income", amount: 5 }]);
  assert.equal(phase(s), "researching");
  assert.equal(s.bank, 0);
});

test("cancelling-refunds-the-unfinished-share", () => {
  // Price 10, half back for the whole price, and 2 of 5 work done: 10 * 0.5 * 0.6 = 3.
  let s = run(initialState(P), [...queue("pottery"), tick(2)]);
  s = reduce(s, { type: "cancel", tech: "pottery" }, P);
  assert.equal(s.bank, 15 + 3);
  assert.equal(s.active, null);
  assert.deepEqual(s.researched, []);
});

test("cancel-and-restart-never-makes-money", () => {
  let s = run(withBank(40), [...queue("pottery"), tick(1)]);
  const before = s.bank;
  s = run(s, [{ type: "cancel", tech: "pottery" }, ...queue("pottery")]);
  assert.ok(s.bank < before, `${s.bank} is not below ${before}`);
  close(s.active?.progress ?? -1, 0);
});

test("cancelling-also-removes-what-waits-on-it", () => {
  let s = run(withBank(200), queue("pottery", "irrigation", "weaving", "dyes"));
  assert.deepEqual(s.queue, ["irrigation", "weaving", "dyes"]);
  s = reduce(s, { type: "cancel", tech: "pottery" }, P);
  // irrigation and dyes both needed pottery; weaving did not, and starts.
  assert.equal(s.active?.id, "weaving");
  assert.deepEqual(s.queue, []);
});

test("a-finished-tech-cannot-be-queued-again", () => {
  const s = run(initialState(P), [...queue("pottery"), tick(5)]);
  assert.equal(reduce(s, { type: "enqueue", tech: "pottery" }, P), s);
});

test("a-full-queue-refuses-more", () => {
  const p = { ...P, queueLimit: 1 };
  const s = run(withBank(500, p), queue("pottery", "weaving", "irrigation"), p);
  assert.equal(s.active?.id, "pottery");
  assert.deepEqual(s.queue, ["weaving"]);
});

test("edge: one long tick finishes several projects in order", () => {
  const s = run(withBank(500), [...queue("pottery", "weaving", "irrigation", "looms"), tick(1000)]);
  assert.deepEqual(s.researched, ["pottery", "weaving", "irrigation", "looms"]);
  assert.equal(s.bank, 500 - 10 - 10 - 20 - 20);
});

test("edge: a queue cancelled in the middle removes only what waits on it", () => {
  let s = run(withBank(500), queue("pottery", "weaving", "irrigation", "looms"));
  s = reduce(s, { type: "cancel", tech: "weaving" }, P);
  assert.deepEqual(s.queue, ["irrigation"]);
});

test("edge: a bad time or amount changes nothing", () => {
  const s = run(initialState(P), queue("pottery"));
  for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(reduce(s, tick(dt), P), s);
  assert.equal(reduce(s, { type: "income", amount: -3 }, P), s);
  assert.equal(reduce(s, { type: "enqueue", tech: "nothing" }, P), s);
  assert.equal(reduce(s, { type: "cancel", tech: "trade" }, P), s);
});

test("edge: a tree with a loop or a missing need is found", () => {
  assert.deepEqual(validateTree(EXAMPLE_TREE), []);
  const loop: Tech[] = [
    { id: "a", cost: 1, work: 1, requires: ["b"] },
    { id: "b", cost: 1, work: 1, requires: ["a"] },
  ];
  assert.ok(validateTree(loop).some((p) => p.startsWith("a loop")));
  assert.ok(validateTree([{ id: "a", cost: 1, work: 1, requires: ["z"] }]).some((p) => p.includes('"z"')));
});

function randomAction(r: () => number): Action {
  const t = pick(r, ["enqueue", "enqueue", "enqueue", "cancel", "income", "tick", "tick"] as const);
  const tech = pick(r, EXAMPLE_TREE).id;
  if (t === "income") return { type: t, amount: int(r, 1, 40) };
  if (t === "tick") return { type: t, dt: chance(r, 0.1) ? real(r, 10, 60) : real(r, 0, 4) };
  return { type: t, tech };
}

test("property: the queue never holds a project ahead of what it needs", (t) => {
  forAll(t, 91, 400, (r) => {
    const params: Params = { researchRate: real(r, 0.2, 5), cancelRefund: real(r, 0, 1), queueLimit: int(r, 1, 6), startingBank: int(r, 0, 80) };
    let s = initialState(params);
    for (let i = 0; i < 200; i++) {
      s = reduce(s, randomAction(r), params);
      assert.ok(s.bank >= 0);
      const seen = new Set(s.researched);
      const all = [...(s.active ? [s.active.id] : []), ...s.queue];
      assert.equal(new Set([...all, ...s.researched]).size, all.length + s.researched.length, "a project is in two places");
      for (const id of s.researched) assert.ok(s.tree.find((x) => x.id === id)?.requires.every((q) => s.researched.indexOf(q) !== -1 && s.researched.indexOf(q) < s.researched.indexOf(id)), `${id} finished before its needs`);
      const earlier = new Set(seen);
      if (s.active) {
        assert.ok(s.tree.find((x) => x.id === s.active?.id)?.requires.every((q) => seen.has(q)));
        earlier.add(s.active.id);
      }
      for (const id of s.queue) {
        assert.ok(s.tree.find((x) => x.id === id)?.requires.every((q) => earlier.has(q)), `${id} waits ahead of a need`);
        earlier.add(id);
      }
      assert.ok(s.queue.length <= params.queueLimit);
    }
  });
});

test("property: cancelling never pays back more than was paid", (t) => {
  forAll(t, 92, 400, (r) => {
    const params: Params = { ...P, cancelRefund: real(r, 0, 1), startingBank: 500 };
    let s = run(initialState(params), queue("pottery", "irrigation"), params);
    s = reduce(s, tick(real(r, 0, 4)), params);
    if (!s.active) return;
    const cost = s.tree.find((x) => x.id === s.active?.id)?.cost ?? 0;
    const before = s.bank;
    s = reduce(s, { type: "cancel", tech: s.active.id }, params);
    assert.ok(s.bank - before <= cost * params.cancelRefund + 1e-9);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, steps: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < steps; i++) {
    const before = phase(s);
    s = reduce(s, randomAction(r), params);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
    // Everything researched leaves nothing to do: start again.
    if (s.researched.length === s.tree.length) s = initialState(params);
  }
}

test("model-matches-code", () => {
  const specs = mechanic.spec.parameters as { name: keyof Params; min: number; max: number }[];
  const variants: Params[] = [P];
  for (const p of specs) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 1500, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
