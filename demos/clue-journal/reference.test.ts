import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, type Case, DEFAULT_PARAMS, EXAMPLE_CASE, type Params, type State, initialState, known, missableProblems, openPairs, phase, reduce, satisfied, unsolvable } from "./reference.ts";

const P = DEFAULT_PARAMS;
const find = (clue: string): Action => ({ type: "find", clue });
const connect = (a: string, b: string): Action => ({ type: "connect", a, b });
const close: Action = { type: "close" };
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);
const fresh = () => initialState(P);
const all = EXAMPLE_CASE.clues.map(find);

test("a-found-clue-is-kept", () => {
  const s = run(fresh(), find("muddy-boots"));
  assert.deepEqual(s.found, ["muddy-boots"]);
  assert.equal(s.outcome, "ok");
  assert.equal(phase(s), "gathering");
});

test("the-same-clue-twice-is-kept-once", () => {
  const s = run(fresh(), find("muddy-boots"), find("muddy-boots"));
  assert.deepEqual(s.found, ["muddy-boots"]);
  assert.equal(s.outcome, "ignored");
});

test("a-fitting-pair-makes-a-deduction", () => {
  const s = run(fresh(), find("muddy-boots"), find("wet-cloak"), connect("muddy-boots", "wet-cloak"));
  assert.deepEqual(s.made, ["came-over-the-marsh"]);
  assert.equal(s.outcome, "ok");
});

test("a-pair-works-in-either-order", () => {
  const s = run(fresh(), find("muddy-boots"), find("wet-cloak"), connect("wet-cloak", "muddy-boots"));
  assert.deepEqual(s.made, ["came-over-the-marsh"]);
});

test("a-pair-that-does-not-fit-changes-nothing-but-the-counter", () => {
  const before = run(fresh(), find("muddy-boots"), find("torn-letter"));
  const s = reduce(before, connect("muddy-boots", "torn-letter"), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.misses, 1);
  assert.deepEqual(s.made, []);
  assert.deepEqual(s.found, before.found);
});

test("a-deduction-can-be-connected-like-a-clue", () => {
  const s = run(fresh(), find("muddy-boots"), find("wet-cloak"), find("cellar-key"), connect("muddy-boots", "wet-cloak"), connect("came-over-the-marsh", "cellar-key"));
  assert.deepEqual(s.made, ["came-over-the-marsh", "entered-the-cellar"]);
});

test("a-hint-comes-after-three-misses-and-names-only-pairs-in-hand", () => {
  let s = run(fresh(), find("muddy-boots"), find("wet-cloak"), find("torn-letter"), connect("muddy-boots", "torn-letter"), connect("wet-cloak", "torn-letter"));
  assert.deepEqual(s.hint, []);
  s = run(s, connect("muddy-boots", "torn-letter"));
  assert.equal(s.misses, 3);
  assert.deepEqual(s.hint, [["muddy-boots", "wet-cloak"]]);
  assert.equal(phase(s), "hinted");
});

test("a-good-connection-clears-the-misses-and-the-hint", () => {
  let s = run(fresh(), find("muddy-boots"), find("wet-cloak"), find("torn-letter"), connect("muddy-boots", "torn-letter"), connect("wet-cloak", "torn-letter"), connect("muddy-boots", "torn-letter"));
  s = run(s, connect("muddy-boots", "wet-cloak"));
  assert.equal(s.misses, 0);
  assert.deepEqual(s.hint, []);
});

test("closing-too-early-is-refused", () => {
  const s = run(fresh(), ...all, connect("muddy-boots", "wet-cloak"), close);
  assert.equal(s.outcome, "refused");
  assert.equal(s.closed, false);
  assert.equal(s.misses, 0);
});

test("closing-with-every-deduction-solves-the-case", () => {
  const s = run(fresh(), ...all, connect("muddy-boots", "wet-cloak"), connect("torn-letter", "ledger-page"), connect("cellar-key", "came-over-the-marsh"));
  assert.equal(phase(s), "ready");
  const done = reduce(s, close, P);
  assert.equal(done.closed, true);
  assert.equal(phase(done), "solved");
});

test("a-missable-clue-that-the-case-needs-is-found-by-the-check", () => {
  assert.deepEqual(unsolvable(EXAMPLE_CASE, EXAMPLE_CASE.clues.filter((x) => x !== "ledger-page")), ["owed-money"]);
  assert.deepEqual(missableProblems(EXAMPLE_CASE, ["ledger-page", "lantern-oil", "cellar-key"]), ["ledger-page", "cellar-key"]);
  assert.deepEqual(unsolvable(EXAMPLE_CASE, EXAMPLE_CASE.clues), []);
});

test("edge-a-red-herring-is-kept-and-needed-by-nothing", () => {
  const s = run(fresh(), find("lantern-oil"));
  assert.deepEqual(s.found, ["lantern-oil"]);
  assert.deepEqual(unsolvable(EXAMPLE_CASE, EXAMPLE_CASE.clues.filter((x) => x !== "lantern-oil")), []);
});

test("edge-a-clue-that-is-not-in-the-case-is-ignored", () => {
  const s = run(fresh(), find("a-made-up-clue"));
  assert.deepEqual(s.found, []);
  assert.equal(s.outcome, "ignored");
});

test("edge-a-deduction-cannot-be-used-before-it-is-made", () => {
  const s = run(fresh(), find("cellar-key"), connect("cellar-key", "came-over-the-marsh"));
  assert.equal(s.outcome, "ignored");
  assert.equal(s.misses, 0);
});

test("edge-making-the-same-deduction-again-is-not-a-miss", () => {
  const s = run(fresh(), find("muddy-boots"), find("wet-cloak"), connect("muddy-boots", "wet-cloak"), connect("wet-cloak", "muddy-boots"));
  assert.equal(s.outcome, "ignored");
  assert.deepEqual(s.made, ["came-over-the-marsh"]);
  assert.equal(s.misses, 0);
});

test("edge-the-hint-never-names-a-clue-not-found-yet", () => {
  const s = run(fresh(), find("muddy-boots"), find("torn-letter"), connect("muddy-boots", "torn-letter"), connect("muddy-boots", "torn-letter"), connect("muddy-boots", "torn-letter"));
  assert.equal(s.misses, 3);
  assert.deepEqual(s.hint, []);
  const later = reduce(s, find("wet-cloak"), P);
  assert.deepEqual(later.hint, [["muddy-boots", "wet-cloak"]]);
});

test("edge-a-clue-connected-to-itself-is-ignored", () => {
  const s = run(fresh(), find("muddy-boots"), connect("muddy-boots", "muddy-boots"));
  assert.equal(s.outcome, "ignored");
  assert.equal(s.misses, 0);
});

test("edge-a-case-that-asks-for-nothing-can-be-closed-after-the-first-clue", () => {
  const free: Case = { clues: ["a"], links: [], need: [] };
  const s = run(initialState(P, free), find("a"));
  assert.equal(phase(s), "ready");
  assert.equal(reduce(s, close, P).closed, true);
});

test("edge-a-case-that-asks-for-nothing-cannot-be-closed-before-the-first-clue", () => {
  const free: Case = { clues: ["a"], links: [], need: [] };
  const s = reduce(initialState(P, free), close, P);
  assert.equal(s.closed, false);
  assert.equal(s.outcome, "refused");
  assert.equal(phase(s), "empty");
});

test("edge-the-hint-count-follows-the-setting", () => {
  const three = { ...P, hintAfter: 1, revealPairs: 3 };
  const wide: Case = { clues: ["a", "b", "c", "d"], links: [{ a: "a", b: "b", makes: "x" }, { a: "c", b: "d", makes: "y" }], need: ["x", "y"] };
  let s = initialState(three, wide);
  for (const a of ["a", "b", "c", "d"]) s = reduce(s, find(a), three);
  s = reduce(s, connect("a", "c"), three);
  assert.deepEqual(s.hint, [["a", "b"], ["c", "d"]]);
  assert.deepEqual(openPairs(wide, ["a", "b"], []), [["a", "b"]]);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), Math.round(real(r, min, max))])]);
  return Object.fromEntries(values);
}

const NAMES = [...EXAMPLE_CASE.clues, ...EXAMPLE_CASE.links.map((l) => l.makes), "nonsense"];

function anyAction(r: Rng, s: State): Action {
  const roll = r();
  if (roll < 0.3) return find(pick(r, NAMES));
  if (roll < 0.45 && s.misses === 0) {
    const open = openPairs(s.case, known(s), s.made);
    if (open.length > 0) return connect(...pick(r, open));
  }
  if (roll < 0.9) return connect(pick(r, NAMES), pick(r, NAMES));
  return close;
}

test("property: nothing is kept twice and nothing unknown is kept", (t) => {
  forAll(t, 141, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      s = reduce(s, anyAction(r, s), params);
      assert.equal(new Set(s.found).size, s.found.length);
      assert.equal(new Set(s.made).size, s.made.length);
      for (const c of s.found) assert.ok(EXAMPLE_CASE.clues.includes(c));
      for (const d of s.made) assert.ok(EXAMPLE_CASE.links.some((l) => l.makes === d));
    }
  });
});

test("property: a deduction only comes from two things the player holds", (t) => {
  forAll(t, 142, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      const before = s;
      const action = anyAction(r, s);
      s = reduce(s, action, params);
      if (s.made.length > before.made.length) {
        assert.equal(action.type, "connect");
        if (action.type === "connect") {
          assert.ok(known(before).includes(action.a) && known(before).includes(action.b));
        }
      }
      assert.ok(s.found.length >= before.found.length && s.made.length >= before.made.length);
    }
  });
});

test("property: a hint names only pairs in hand that still make something new", (t) => {
  forAll(t, 143, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      s = reduce(s, anyAction(r, s), params);
      assert.ok(s.hint.length <= Math.max(1, Math.floor(params.revealPairs)));
      for (const [x, y] of s.hint) {
        assert.ok(known(s).includes(x) && known(s).includes(y));
        assert.ok(!s.made.includes((s.case.links.find((l) => (l.a === x && l.b === y)) as { makes: string }).makes));
      }
      if (s.misses < Math.max(1, Math.floor(params.hintAfter)) || satisfied(s.case, s.made)) assert.deepEqual(s.hint, []);
    }
  });
});

test("property: a closed case stays closed and changes nothing", (t) => {
  forAll(t, 144, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 300 && !s.closed; n++) s = reduce(s, anyAction(r, s), params);
    if (!s.closed) return;
    const done = s;
    for (let n = 0; n < 30; n++) {
      s = reduce(s, anyAction(r, s), params);
      assert.deepEqual({ ...s, outcome: "ok" }, { ...done, outcome: "ok" });
    }
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 150; episode++) {
    let s = initialState(params);
    seen.add(phase(s));
    for (let n = 0; n < 60; n++) {
      const before = phase(s);
      s = reduce(s, anyAction(r, s), params);
      const after = phase(s);
      seen.add(after);
      if (after !== before) changes.add(`${before}>${after}`);
    }
  }
  return { changes, seen };
}

test("model-matches-code", () => {
  assert.equal(phase(initialState()), MODEL.states.find((s) => s.start)?.id);
  const listed = new Set(MODEL.moves.map((m) => `${m.from}>${m.to}`));
  const ids = new Set(MODEL.states.map((s) => s.id));
  const cases: Params[] = [P];
  for (const { name, min, max } of LISTED) for (const value of [min, max]) cases.push({ ...P, [name]: value });
  const allChanges = new Set<string>();
  const allSeen = new Set<string>();
  cases.forEach((params, i) => {
    const { changes, seen } = observe(params, 700 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  // A case that asks for nothing is ready with its first clue.
  const free = initialState(P, { clues: ["a"], links: [], need: [] });
  allChanges.add(`${phase(free)}>${phase(reduce(free, find("a"), P))}`);
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
