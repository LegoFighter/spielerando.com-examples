import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, DEFAULT_SETS, type Action, type Params, type State, derive, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const equip = (slot: number, item: string): Action => ({ type: "equip", slot, item });
const off = (slot: number): Action => ({ type: "unequip", slot });

function run(actions: Action[], params: Params = P, state: State = initialState(params)): State {
  return actions.reduce((s, a) => reduce(s, a, params), state);
}

test("one-piece-no-bonus", () => {
  const s = run([equip(0, "wolf-cap")]);
  assert.deepEqual(s.bonuses, {});
  assert.equal(s.progress.wolf, 1);
  assert.equal(phase(s), "none");
});

test("two-pieces-first-bonus", () => {
  const s = run([equip(0, "wolf-cap"), equip(1, "wolf-vest")]);
  assert.deepEqual(s.bonuses, { speed: 5 });
  assert.equal(phase(s), "partial");
});

test("steps-add-up", () => {
  const s = run([equip(0, "wolf-cap"), equip(1, "wolf-vest"), equip(2, "wolf-gloves"), equip(3, "wolf-boots")]);
  assert.deepEqual(s.bonuses, { speed: 5, armor: 12 });
  assert.equal(phase(s), "full");
  const three = run([equip(0, "wolf-cap"), equip(1, "wolf-vest"), equip(2, "wolf-gloves")]);
  assert.deepEqual(three.bonuses, { speed: 5 }, "three pieces still give only the 2-piece step");
});

test("same-piece-counts-once", () => {
  const s = run([equip(0, "wolf-cap"), equip(1, "wolf-cap")]);
  assert.equal(s.progress.wolf, 1);
  assert.deepEqual(s.bonuses, {});
  const ring = run([equip(0, "ember-ring"), equip(1, "ember-ring"), equip(2, "ember-ring")]);
  assert.deepEqual(ring.bonuses, {});
});

test("sets-count-separately", () => {
  const s = run([equip(0, "wolf-cap"), equip(1, "ember-ring"), equip(2, "wolf-boots"), equip(3, "ember-amulet")]);
  assert.deepEqual(s.bonuses, { speed: 5, fire: 10 });
  assert.equal(phase(s), "partial");
  const one = run([equip(0, "wolf-cap"), equip(1, "ember-ring")]);
  assert.deepEqual(one.bonuses, {}, "one piece from each set is not two pieces of one set");
});

test("taking-off-removes-the-bonus", () => {
  let s = run([equip(0, "wolf-cap"), equip(1, "wolf-vest")]);
  assert.deepEqual(s.bonuses, { speed: 5 });
  s = reduce(s, off(1), P);
  assert.deepEqual(s.bonuses, {});
  assert.equal(phase(s), "none");
  assert.deepEqual(reduce(s, off(1), P), s, "taking off from an empty slot changes nothing");
});

test("swapping-recomputes", () => {
  let s = run([equip(0, "wolf-cap"), equip(1, "wolf-vest"), equip(2, "wolf-gloves"), equip(3, "wolf-boots")]);
  s = reduce(s, equip(3, "plain-boots"), P);
  assert.deepEqual(s.bonuses, { speed: 5 }, "the 4-piece step is gone and the 2-piece step stays");
  s = reduce(s, equip(2, "ember-cloak"), P);
  assert.deepEqual(s.bonuses, { speed: 5 });
  s = reduce(s, equip(1, "ember-ring"), P);
  assert.deepEqual(s.bonuses, { fire: 10 });
});

test("bad-slot-ignored", () => {
  const before = run([equip(0, "wolf-cap")]);
  for (const slot of [-1, 6, 2.5, NaN, Infinity]) {
    assert.deepEqual(reduce(before, equip(slot, "wolf-vest"), P), before);
    assert.deepEqual(reduce(before, off(slot), P), before);
  }
  assert.deepEqual(reduce(before, equip(1, ""), P), before);
});

test("bonus-scale", () => {
  const half = { ...P, bonusScale: 0.5 };
  const s = run([equip(0, "ember-ring"), equip(1, "ember-amulet"), equip(2, "ember-cloak")], half);
  assert.deepEqual(s.bonuses, { fire: 12.5, luck: 1.5 });
  const none = run([equip(0, "ember-ring"), equip(1, "ember-amulet")], { ...P, bonusScale: 0 });
  assert.deepEqual(none.bonuses, { fire: 0 });
  assert.equal(phase(none), "partial", "the step is still reached when its bonus is switched off");
});

test("the-same-gear-gives-the-same-bonus-in-any-order", () => {
  const gear = ["wolf-cap", "wolf-vest", "ember-ring", "ember-cloak", "plain-boots"];
  const fresh = run(gear.map((g, i) => equip(i, g)));
  const reversed = run([...gear].reverse().map((g, i) => equip(gear.length - 1 - i, g)));
  assert.deepEqual(fresh.bonuses, reversed.bonuses);
  // swap the cap out and back: nothing is left behind
  const back = run([equip(0, "plain-boots"), equip(0, "wolf-cap")], P, fresh);
  assert.deepEqual(back.bonuses, fresh.bonuses);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;
const ITEMS = [...DEFAULT_SETS.flatMap((s) => s.pieces), "plain-boots", "plain-ring"];

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, name === "slots" ? int(r, min, max) : real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params): Action {
  const slot = int(r, -1, params.slots);
  return r() < 0.3 ? off(slot) : equip(slot, pick(r, ITEMS));
}

test("property: the bonuses always match what is worn right now", (t) => {
  forAll(t, 111, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 150; i++) {
      s = reduce(s, anyAction(r, params), params);
      assert.deepEqual(s, derive(s, params), "the bonuses drifted from the gear");
      for (const set of DEFAULT_SETS) assert.equal(s.progress[set.id], new Set(s.slots.filter((x) => x && set.pieces.includes(x))).size);
    }
  });
});

test("property: more pieces of a set never give a smaller bonus", (t) => {
  forAll(t, 112, 300, (r) => {
    const params = { ...P, slots: 12, bonusScale: 1 };
    let s = initialState(params);
    const pieces = [...DEFAULT_SETS[0].pieces].sort(() => r() - 0.5);
    let last = 0;
    pieces.forEach((piece, i) => {
      s = reduce(s, equip(i, piece), params);
      const total = Object.values(s.bonuses).reduce((a, b) => a + b, 0);
      assert.ok(total >= last);
      last = total;
    });
  });
});

test("property: the gear order in the slots does not change the bonus", (t) => {
  forAll(t, 113, 300, (r) => {
    const params = anyParams(r);
    const gear = Array.from({ length: params.slots }, () => pick(r, ITEMS));
    const a = run(gear.map((g, i) => equip(i, g)), params);
    const shuffled = [...gear].sort(() => r() - 0.5);
    const b = run(shuffled.map((g, i) => equip(i, g)), params);
    assert.deepEqual(a.bonuses, b.bonuses);
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P)), start);

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 60; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params);
      for (let i = 0; i < 300; i++) {
        const before = phase(s);
        s = reduce(s, anyAction(r, params), params);
        const after = phase(s);
        seenStates.add(after);
        seenMoves.add(`${before}>${after}`);
      }
    }
  });
  for (const move of seenMoves) assert.ok(listed.has(move), `the code does ${move}, the model does not list it`);
  for (const move of listed) assert.ok(seenMoves.has(move), `the model lists ${move}, the code never does it`);
  for (const id of states) assert.ok(seenStates.has(id), `state ${id} never happens`);
  for (const id of seenStates) assert.ok(states.has(id), `state ${id} is not in the model`);
});
