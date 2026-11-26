import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, KINDS, type Input, type Kind, type Params, type State, initialState, lengthOf, look, nextKind, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const calm: Input = { roll: 0.5, spread: 0.5 };

/** Runs the sky for the given seconds with one input, in steps of dt. */
function run(state: State, seconds: number, input: Input = calm, params: Params = P, dt = 1): State {
  let s = state;
  for (let t = 0; t < seconds - 1e-9; t += dt) s = step(s, input, params, dt);
  return s;
}

/** A spell that has run all but `left` seconds. */
const nearlyOver = (kind: Kind, left: number, params: Params = P): State => ({ kind, previous: kind, fade: 1, age: lengthOf(params, 0.5) - left, duration: lengthOf(params, 0.5), changed: false });

test("starts-clear-and-settled", () => {
  const s = initialState(P);
  assert.equal(s.kind, "clear");
  assert.deepEqual(look(s), { clear: 1, cloudy: 0, rain: 0, storm: 0 });
  assert.equal(phase(s), "clear");
});

test("a-spell-lasts-its-length", () => {
  let s = initialState(P);
  const stays = s.duration - s.age;
  s = run(s, stays - 1);
  assert.equal(s.kind, "clear");
  assert.equal(s.changed, false);
  s = run(s, 1);
  assert.equal(s.kind, "cloudy");
  assert.equal(s.changed, true);
  assert.equal(s.age, 0);
});

test("the-length-follows-the-spread", () => {
  assert.equal(lengthOf(P, 0), 90);
  assert.equal(lengthOf(P, 0.5), 180);
  assert.ok(Math.abs(lengthOf(P, 0.999) - 269.82) < 0.01);
});

test("changes-go-to-a-neighbour-only", () => {
  assert.equal(nextKind("clear", 0, { ...P, wetBias: 1 }), "cloudy");
  assert.equal(nextKind("clear", 0.99, P), "cloudy");
  for (const roll of [0, 0.3, 0.5, 0.99]) {
    assert.notEqual(nextKind("storm", roll, P), "clear");
    assert.equal(nextKind("storm", roll, P), "rain");
    assert.ok(["clear", "rain"].includes(nextKind("cloudy", roll, P)));
    assert.ok(["cloudy", "storm"].includes(nextKind("rain", roll, P)));
  }
});

test("the-rain-chance-follows-the-bias", () => {
  const dry = { ...P, wetBias: 0 };
  const wet = { ...P, wetBias: 1 };
  for (const roll of [0, 0.5, 0.999]) {
    assert.equal(nextKind("cloudy", roll, dry), "clear");
    assert.equal(nextKind("cloudy", roll, wet), "rain");
    assert.equal(nextKind("rain", roll, dry), "cloudy");
  }
  assert.equal(nextKind("cloudy", 0.39, P), "rain");
  assert.equal(nextKind("cloudy", 0.4, P), "clear");
  assert.equal(nextKind("rain", 0.19, P), "storm");
  assert.equal(nextKind("rain", 0.2, P), "cloudy");
});

test("the-fade-blends-old-into-new", () => {
  let s = step(nearlyOver("clear", 1), calm, P, 1);
  assert.equal(s.kind, "cloudy");
  assert.deepEqual(look(s), { clear: 1, cloudy: 0, rain: 0, storm: 0 });
  s = run(s, P.fadeTime / 2);
  assert.ok(Math.abs(look(s).clear - 0.5) < 1e-9 && Math.abs(look(s).cloudy - 0.5) < 1e-9);
  s = run(s, P.fadeTime / 2);
  assert.deepEqual(look(s), { clear: 0, cloudy: 1, rain: 0, storm: 0 });
});

test("a-short-spell-is-never-shorter-than-the-fade", () => {
  const params = { ...P, meanDuration: 30, fadeTime: 120 };
  assert.equal(lengthOf(params, 0), 120);
  let s = step(nearlyOver("clear", 1, params), calm, params, 1);
  assert.equal(s.duration, 120);
  s = run(s, 119, calm, params);
  assert.equal(s.fade < 1, true);
  assert.equal(s.kind, "cloudy", "it has not changed again before it finished fading");
});

test("edge: a spell as long as the fade lets the fade finish before the next change", () => {
  // With the spell cut to the fade time, the step that ends the spell is the step the fade would
  // reach 1. The change must wait for it, or the last part of the old blend jumps away.
  const params = { ...P, meanDuration: 30, fadeTime: 20 };
  const slow: Input = { roll: 0.5, spread: 0 };
  let s = step(nearlyOver("clear", 1, params), slow, params, 1);
  assert.equal(s.duration, 20);
  for (let i = 0; i < 40 && !(i > 0 && s.changed); i++) {
    const before = s;
    s = step(s, slow, params, 1);
    if (s.changed) assert.equal(before.fade, 1, `the fade was at ${before.fade} when the next change came`);
  }
  assert.equal(s.changed, true);
});

test("a-long-pause-changes-once", () => {
  const s = step(initialState(P), calm, P, 100000);
  assert.equal(s.kind, "cloudy");
  assert.equal(s.age, 0);
  assert.equal(s.fade, 0);
});

test("the-same-numbers-give-the-same-sky", () => {
  const play = () => {
    const r = seeded(7);
    let s = initialState(P);
    const kinds: Kind[] = [];
    for (let i = 0; i < 3000; i++) {
      s = step(s, { roll: r(), spread: r() }, P, 1);
      if (s.changed) kinds.push(s.kind);
    }
    return kinds.join(",");
  };
  const first = play();
  assert.equal(first, play());
  assert.ok(first.split(",").length > 5);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

const NEIGHBOURS: Record<Kind, Kind[]> = { clear: ["cloudy"], cloudy: ["clear", "rain"], rain: ["cloudy", "storm"], storm: ["rain"] };

test("property: every change goes to a neighbour, after a full spell, and the blend adds up", (t) => {
  forAll(t, 111, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params, r());
    for (let i = 0; i < 2000; i++) {
      const before = s;
      const dt = real(r, 0.01, 30);
      s = step(s, { roll: r(), spread: r() }, params, dt);
      if (s.changed) {
        assert.ok(NEIGHBOURS[before.kind].includes(s.kind), `${before.kind} to ${s.kind}`);
        assert.ok(before.duration >= params.fadeTime, "the spell was planned to last at least a fade");
        assert.ok(before.age + dt >= params.fadeTime - 1e-9, "the last fade had time to finish");
        assert.equal(s.previous, before.kind);
      } else {
        assert.equal(s.kind, before.kind);
      }
      assert.ok(s.fade >= 0 && s.fade <= 1);
      const sum = KINDS.reduce((total, k) => total + look(s)[k], 0);
      assert.ok(Math.abs(sum - 1) < 1e-9);
      assert.ok(KINDS.every((k) => look(s)[k] >= 0));
    }
  });
});

test("property: a change only happens when the spell is over", (t) => {
  forAll(t, 112, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params, r());
    for (let i = 0; i < 1000; i++) {
      const before = s;
      const dt = real(r, 0.01, 20);
      s = step(s, { roll: r(), spread: r() }, params, dt);
      // Over, and the last fade shown complete: a spell cut to the fade time waits one step for it.
      assert.equal(s.changed, before.age + dt >= before.duration - 1e-9 && before.fade >= 1 - 1e-9);
    }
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
    for (let run = 0; run < 40; run++) {
      const r = seeded(k * 1000 + run);
      let s = initialState(params, r());
      for (let i = 0; i < 4000; i++) {
        const before = phase(s);
        s = step(s, { roll: r(), spread: r() }, params, pick(r, [1, 5, 20]));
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
