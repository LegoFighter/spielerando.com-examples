import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_GATE, type Gate, type Params, type State, findSoftlocks, initialState, missing, passable, phase, reduce, satisfied } from "./reference.ts";

const P = DEFAULT_PARAMS;
const gain = (ability: string): Action => ({ type: "gain", ability });
const lose = (ability: string): Action => ({ type: "lose", ability });
const attempt: Action = { type: "try" };
const tick = (dt: number): Action => ({ type: "tick", dt });
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);

const both: Gate = { id: "deep-gate", needs: ["smash", "swim"], mode: "all" };
const either: Gate = { id: "side-gate", needs: ["smash", "swim"], mode: "any" };

test("locked-gate-bumps", () => {
  const s = run(initialState(P), attempt);
  assert.equal(s.outcome, "refused");
  assert.equal(s.status, "closed");
  assert.equal(s.bumps, 1);
  assert.deepEqual(s.hint, []);
  assert.equal(phase(s), "locked");
});

test("gate-opens-with-the-ability", () => {
  const s = run(initialState(P), gain("smash"), attempt);
  assert.equal(s.outcome, "ok");
  assert.equal(s.status, "opening");
  assert.equal(s.left, 0.6);
  assert.equal(phase(s), "opening");
});

test("opening-takes-time-and-only-then-lets-you-through", () => {
  let s = run(initialState(P), gain("smash"), attempt, tick(0.5));
  assert.equal(passable(s), false);
  assert.equal(s.status, "opening");
  s = run(s, tick(0.1));
  assert.equal(passable(s), true);
  assert.equal(s.status, "open");
});

test("hint-comes-after-a-few-bumps-and-names-only-what-is-missing", () => {
  let s = run(initialState(P, both, ["smash"]), attempt);
  assert.deepEqual(s.hint, []);
  s = run(s, attempt);
  assert.deepEqual(s.hint, ["swim"]);
});

test("all-of-needs-every-ability", () => {
  let s = run(initialState(P, both, ["smash"]), attempt);
  assert.equal(s.outcome, "refused");
  s = run(s, gain("swim"), attempt);
  assert.equal(s.status, "opening");
});

test("any-of-needs-just-one", () => {
  const s = run(initialState(P, either, ["swim"]), attempt);
  assert.equal(s.status, "opening");
  assert.equal(satisfied(either, []), false);
  assert.deepEqual(missing(either, []), ["smash", "swim"]);
});

test("open-gate-stays-open", () => {
  const s = run(initialState(P), gain("smash"), attempt, tick(1), lose("smash"));
  assert.equal(s.status, "open");
  assert.equal(passable(s), true);
  assert.equal(phase(s), "open");
});

test("gate-with-no-needs-opens-for-anyone", () => {
  const free: Gate = { id: "free", needs: [], mode: "all" };
  assert.equal(phase(initialState(P, free)), "ready");
  assert.equal(run(initialState(P, free), attempt).status, "opening");
  assert.equal(satisfied({ ...free, mode: "any" }, []), true);
});

test("opening-finishes-even-if-the-ability-is-lost", () => {
  const s = run(initialState(P), gain("smash"), attempt, lose("smash"), tick(0.7));
  assert.equal(s.status, "open");
});

test("opens-at-once-with-an-open-time-of-zero", () => {
  const zero = { ...P, openTime: 0 };
  const s = reduce(initialState(zero, EXAMPLE_GATE, ["smash"]), attempt, zero);
  assert.equal(s.status, "open");
  assert.equal(s.left, 0);
});

test("unreachable-ability-is-found", () => {
  const trapped = findSoftlocks({
    gates: { wall: { needs: ["smash"], mode: "all" }, bridge: { needs: ["swim"], mode: "all" } },
    abilities: { smash: { behind: "wall" }, swim: { behind: null } },
    start: [],
  });
  assert.deepEqual(trapped, { abilities: ["smash"], gates: ["wall"], unknown: [] });
});

test("a-world-that-can-be-finished-has-no-softlock", () => {
  const fine = findSoftlocks({
    gates: { wall: { needs: ["swim"], mode: "all" }, door: { needs: ["smash", "swim"], mode: "all" } },
    abilities: { swim: { behind: null }, smash: { behind: "wall" }, key: { behind: "door" } },
    start: [],
  });
  assert.deepEqual(fine, { abilities: [], gates: [], unknown: [] });
});

test("edge-the-ability-sits-behind-its-own-gate", () => {
  const circle = findSoftlocks({
    gates: { a: { needs: ["y"], mode: "all" }, b: { needs: ["x"], mode: "all" } },
    abilities: { x: { behind: "a" }, y: { behind: "b" } },
    start: [],
  });
  assert.deepEqual(circle.abilities, ["x", "y"]);
  assert.deepEqual(circle.gates, ["a", "b"]);
  // The same world is fine when one of them lies in the open.
  const mended = findSoftlocks({
    gates: { a: { needs: ["y"], mode: "all" }, b: { needs: ["x"], mode: "all" } },
    abilities: { x: { behind: "a" }, y: { behind: null } },
    start: [],
  });
  assert.deepEqual(mended, { abilities: [], gates: [], unknown: [] });
});

test("edge-a-misspelled-ability-can-never-be-owned", () => {
  const typo = findSoftlocks({ gates: { wall: { needs: ["smahs"], mode: "all" } }, abilities: { smash: { behind: null } }, start: [] });
  assert.deepEqual(typo.gates, ["wall"]);
  assert.deepEqual(typo.unknown, ["smahs"]);
  // A gate that wants any one of its abilities still opens through the right one, so only the
  // list of unknown names shows the typo (found by Z3 in proof/ability-gates.smt2).
  const either = findSoftlocks({ gates: { door: { needs: ["smash", "smahs"], mode: "any" } }, abilities: { smash: { behind: null } }, start: [] });
  assert.deepEqual(either, { abilities: [], gates: [], unknown: ["smahs"] });
  // Found while writing the symptom page on it (content/fixes/door-will-not-open-although-the-player-has-the-ability):
  // every object answers to "constructor", and the list took it for an ability.
  const builtIn = findSoftlocks({ gates: { door: { needs: ["swim", "constructor"], mode: "any" } }, abilities: { swim: { behind: null } }, start: [] });
  assert.deepEqual(builtIn.unknown, ["constructor"]);
});

test("edge-walking-through-a-half-open-gate", () => {
  const s = run(initialState(P), gain("smash"), attempt, tick(0.3));
  assert.equal(passable(s), false);
});

test("edge-losing-the-ability-closes-an-open-gate", () => {
  const s = run(initialState(P), gain("smash"), attempt, tick(1), lose("smash"), attempt);
  assert.equal(s.status, "open");
  assert.equal(s.outcome, "ignored");
});

test("edge-a-second-try-restarts-the-opening", () => {
  const s = run(initialState(P), gain("smash"), attempt, tick(0.4), attempt);
  assert.equal(s.outcome, "ignored");
  assert.ok(Math.abs(s.left - 0.2) < 1e-9);
});

test("edge-the-hint-asks-for-what-the-player-already-has", () => {
  let s = run(initialState(P, both), attempt, attempt);
  assert.deepEqual(s.hint, ["smash", "swim"]);
  s = run(s, gain("smash"));
  assert.deepEqual(s.hint, ["swim"]);
  s = run(s, gain("swim"));
  assert.deepEqual(s.hint, []);
});

test("edge-a-broken-clock-skips-or-freezes-the-opening", () => {
  const opening = run(initialState(P), gain("smash"), attempt);
  assert.equal(reduce(opening, tick(-5), P).left, 0.6);
  assert.equal(reduce(opening, tick(Number.NaN), P).left, 0.6);
  assert.equal(reduce(opening, tick(1000), P).status, "open");
});

test("edge-the-same-ability-twice", () => {
  const s = run(initialState(P), gain("smash"), gain("smash"));
  assert.deepEqual(s.owned, ["smash"]);
  assert.equal(s.outcome, "ignored");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), Math.round(real(r, min, max))])]);
  return Object.fromEntries(values);
}

const ABILITIES = ["smash", "swim", "glide"];
const GATES: Gate[] = [EXAMPLE_GATE, both, either, { id: "free", needs: [], mode: "all" }, { id: "trio", needs: ABILITIES, mode: "all" }];

function anyAction(r: Rng): Action {
  return pick<Action>(r, [gain(pick(r, ABILITIES)), lose(pick(r, ABILITIES)), attempt, attempt, attempt, tick(pick(r, [0.1, 0.5, real(r, 0, 1), -1, Number.NaN]))]);
}

test("property: only a fully open gate lets the player through", (t) => {
  forAll(t, 131, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params, pick(r, GATES));
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r), params);
      assert.equal(passable(s), s.status === "open");
      assert.ok(s.left >= 0 && (s.status === "opening" || s.left === 0));
    }
  });
});

test("property: a gate never starts opening without the needed abilities, and never closes again", (t) => {
  forAll(t, 132, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params, pick(r, GATES));
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, params);
      if (before.status === "closed" && s.status !== "closed") {
        assert.equal(action.type, "try");
        assert.ok(satisfied(before.gate, before.owned));
      }
      if (before.status === "open") assert.equal(s.status, "open");
      if (before.status === "opening") assert.notEqual(s.status, "closed");
      assert.equal(new Set(s.owned).size, s.owned.length);
    }
  });
});

test("property: the hint names only what is missing", (t) => {
  forAll(t, 133, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params, pick(r, GATES));
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r), params);
      if (s.status === "closed") assert.deepEqual(s.hint, s.bumps >= Math.max(1, Math.floor(params.hintAfter)) ? missing(s.gate, s.owned) : []);
      for (const a of s.hint) if (s.gate.mode === "all") assert.ok(!s.owned.includes(a));
    }
  });
});

test("property: abilities in the open are always reachable", (t) => {
  forAll(t, 134, 300, (r) => {
    const names = ["a", "b", "c", "d", "e"];
    const gates: Record<string, Gate> = {};
    const abilities: Record<string, { behind: string | null }> = {};
    names.forEach((name, i) => {
      gates[`g${i}`] = { id: `g${i}`, needs: names.filter(() => r() < 0.3), mode: pick(r, ["all", "any"] as const) };
      abilities[name] = { behind: i === 0 ? null : pick(r, [null, ...Object.keys(gates)]) };
    });
    const found = findSoftlocks({ gates, abilities, start: [] });
    assert.ok(!found.abilities.includes("a"));
    for (const name of names) if (abilities[name].behind === null) assert.ok(!found.abilities.includes(name));
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 80; episode++) {
    let s = initialState(params, GATES[episode % GATES.length]);
    seen.add(phase(s));
    for (let n = 0; n < 40; n++) {
      const before = phase(s);
      s = reduce(s, anyAction(r), params);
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
    const { changes, seen } = observe(params, 600 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
