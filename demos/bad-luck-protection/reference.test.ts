import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type State, chanceAt, expectedTries, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const MISS = 0.999999;
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

function missTimes(n: number, params: Params = P, state: State = initialState(params)): State {
  let s = state;
  for (let i = 0; i < n; i++) s = reduce(s, { type: "try", roll: 0.99 }, params);
  return s;
}

test("base-chance-at-the-start", () => {
  close(chanceAt(0, P), 0.02);
  assert.equal(reduce(initialState(P), { type: "try", roll: 0.0199 }, P).hit, true);
  assert.equal(reduce(initialState(P), { type: "try", roll: 0.02 }, P).hit, false);
});

test("chance-stays-flat-then-rises", () => {
  close(chanceAt(40, P), 0.02);
  close(chanceAt(41, P), 0.04);
  close(chanceAt(50, P), 0.22);
  close(chanceAt(58, P), 0.38);
  assert.equal(chanceAt(59, P), 1);
});

test("guarantee-on-the-last-try", () => {
  const s = missTimes(59);
  assert.equal(s.misses, 59);
  const last = reduce(s, { type: "try", roll: MISS }, P);
  assert.equal(last.hit, true);
  assert.equal(last.lastChance, 1);
  assert.equal(reduce(s, { type: "try", roll: 1 }, P).hit, true, "even a roll of 1 hits");
  assert.equal(reduce(s, { type: "try", roll: NaN }, P).hit, true, "even a roll that is not a number hits");
  assert.equal(reduce(missTimes(58), { type: "try", roll: MISS }, P).hit, false, "one try earlier is not certain");
});

test("hit-resets-the-count", () => {
  const s = reduce(missTimes(45), { type: "try", roll: 0 }, P);
  assert.equal(s.hit, true);
  assert.equal(s.misses, 0);
  assert.equal(chanceAt(s.misses, P), 0.02);
  assert.equal(s.hits, 1);
  assert.equal(s.tries, 46);
});

test("an-early-lucky-hit-also-resets", () => {
  const s = reduce(missTimes(10), { type: "try", roll: 0.001 }, P);
  assert.equal(s.misses, 0);
});

test("a-miss-adds-one", () => {
  const s = missTimes(3);
  assert.equal(s.misses, 3);
  assert.equal(s.hits, 0);
  assert.equal(s.tries, 3);
});

test("odd-roll-is-a-miss", () => {
  assert.equal(reduce(initialState(P), { type: "try", roll: NaN }, P).hit, false);
  assert.equal(reduce(initialState(P), { type: "try", roll: 1 }, P).hit, false);
  assert.equal(reduce(initialState(P), { type: "try", roll: 5 }, P).hit, false);
});

test("chance-never-above-one", () => {
  const steep = { baseChance: 0.5, softStart: 0, softStep: 0.5, hardCap: 500 };
  assert.equal(chanceAt(1, steep), 1);
  assert.equal(chanceAt(400, steep), 1);
  assert.ok(chanceAt(0, steep) <= 1);
});

test("protection-lifts-the-average", () => {
  const { average, reachGuarantee } = expectedTries(P);
  assert.ok(average > 31 && average < 32, `average ${average}`);
  assert.ok(reachGuarantee > 0.004 && reachGuarantee < 0.007, `reach ${reachGuarantee}`);
  const off = { ...P, softStep: 0, hardCap: 500 };
  assert.ok(Math.abs(expectedTries(off).average - 50) < 0.1);
});

test("cap-of-two-makes-the-second-try-certain", () => {
  const tight = { ...P, hardCap: 2 };
  const s = missTimes(1, tight);
  assert.equal(chanceAt(s.misses, tight), 1);
  assert.equal(reduce(s, { type: "try", roll: MISS }, tight).hit, true);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => {
    const v = pick(r, [min, max, real(r, min, max), real(r, min, max)]);
    return [name, name === "softStart" || name === "hardCap" ? Math.round(v) : v];
  });
  return Object.fromEntries(values);
}

function anyRoll(r: Rng): number {
  return pick(r, [0, MISS, 0.5, r(), r(), r(), NaN, 1]);
}

test("property: a hit always comes within the cap, whatever the rolls", (t) => {
  forAll(t, 121, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 1500; i++) {
      s = reduce(s, { type: "try", roll: anyRoll(r) }, params);
      assert.ok(s.misses <= params.hardCap - 1, `${s.misses} misses with cap ${params.hardCap}`);
    }
  });
});

test("property: the worst roll still hits on try number hardCap", (t) => {
  forAll(t, 122, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 1; i <= params.hardCap; i++) {
      s = reduce(s, { type: "try", roll: MISS }, params);
      if (s.hit) {
        assert.ok(i <= params.hardCap);
        return;
      }
    }
    assert.fail("no hit within the cap");
  });
});

test("property: the chance never falls as misses pile up, and stays within 0 to 1", (t) => {
  forAll(t, 123, 300, (r) => {
    const params = anyParams(r);
    let last = 0;
    for (let m = 0; m <= params.hardCap + 3; m++) {
      const c = chanceAt(m, params);
      assert.ok(c >= last && c > 0 && c <= 1, `misses ${m}: chance ${c}`);
      last = c;
    }
  });
});

test("property: a hit sets the count to zero and a miss adds exactly one", (t) => {
  forAll(t, 124, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 300; i++) {
      const before = s;
      s = reduce(s, { type: "try", roll: anyRoll(r) }, params);
      assert.equal(s.misses, s.hit ? 0 : before.misses + 1);
      assert.equal(s.tries, before.tries + 1);
      assert.ok(s.hits <= s.tries);
    }
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState(P), P), start);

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
        const before = phase(s, params);
        s = reduce(s, { type: "try", roll: r() < 0.9 ? MISS : r() }, params);
        const after = phase(s, params);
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
