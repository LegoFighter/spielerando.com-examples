import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, DEFAULT_RECIPES, type Action, type Params, type State, hintFor, initialState, mixKey, phase, reduce, validateRecipes } from "./reference.ts";

const P = DEFAULT_PARAMS;
const mix = (...ingredients: string[]): Action => ({ type: "mix", ingredients });
const wrong = mix("stick", "stick");

function run(state: State, actions: Action[], params: Params = P): State {
  return actions.reduce((s, a) => reduce(s, a, params), state);
}

test("right-mix-discovers", () => {
  const s = reduce(initialState(P), mix("water", "herb"), P);
  assert.deepEqual(s.known, ["tonic"]);
  assert.equal(s.outcome, "discovered");
  assert.equal(s.found, "tonic");
});

test("order-does-not-matter", () => {
  const a = reduce(initialState(P), mix("herb", "water"), P);
  const b = reduce(initialState(P), mix("water", "herb"), P);
  assert.deepEqual(a.known, ["tonic"]);
  assert.deepEqual(a, b);
  const salve = reduce(initialState(P), mix("herb", "oil", "herb"), P);
  assert.deepEqual(salve.known, ["salve"]);
});

test("amounts-matter", () => {
  const s = reduce(initialState(P), mix("herb", "herb", "water"), P);
  assert.equal(s.outcome, "nothing");
  assert.deepEqual(s.known, []);
  assert.equal(s.failStreak, 1);
  assert.equal(reduce(initialState(P), mix("herb"), P).outcome, "nothing");
});

test("known-recipe-changes-nothing", () => {
  let s = run(initialState(P), [mix("water", "herb"), wrong, wrong, wrong]);
  assert.equal(s.failStreak, 3);
  s = reduce(s, mix("herb", "water"), P);
  assert.equal(s.outcome, "known");
  assert.equal(s.found, null);
  assert.deepEqual(s.known, ["tonic"]);
  assert.equal(s.failStreak, 3);
});

test("hint-after-misses", () => {
  let s = run(initialState(P), [wrong, wrong, wrong, wrong]);
  assert.equal(s.hint, null);
  assert.equal(phase(s), "blank");
  s = reduce(s, wrong, P);
  assert.equal(s.failStreak, 5);
  assert.equal(s.hint, "water");
  assert.equal(phase(s), "hinted");
  const full = DEFAULT_RECIPES[0].ingredients;
  assert.ok(full.length > 1 && s.hint !== null && full.includes(s.hint), "a hint names one ingredient, not the whole recipe");
});

test("discovery-clears-hint-and-streak", () => {
  let s = run(initialState(P), [wrong, wrong, wrong, wrong, wrong]);
  assert.equal(s.hint, "water");
  s = reduce(s, mix("water", "herb"), P);
  assert.equal(s.hint, null);
  assert.equal(s.failStreak, 0);
  assert.equal(phase(s), "growing");
  s = run(s, [wrong, wrong, wrong, wrong, wrong]);
  assert.equal(s.hint, "oil", "the next hint is about a recipe that is still missing");
});

test("too-many-ingredients-rejected", () => {
  const before = run(initialState(P), [wrong, wrong]);
  const s = reduce(before, mix("water", "herb", "oil", "stick", "cloth"), P);
  assert.equal(s.outcome, "rejected");
  assert.equal(s.failStreak, 2);
  assert.deepEqual(s.known, []);
});

test("empty-mix-rejected", () => {
  const s = reduce(initialState(P), mix(), P);
  assert.equal(s.outcome, "rejected");
  assert.equal(s.failStreak, 0);
});

test("every-recipe-found", () => {
  let s = initialState(P);
  for (const r of DEFAULT_RECIPES) s = reduce(s, mix(...r.ingredients), P);
  assert.deepEqual(s.known, ["tonic", "salve", "torch", "antidote"]);
  assert.equal(phase(s), "complete");
  s = run(s, [wrong, wrong, wrong, wrong, wrong, wrong]);
  assert.equal(s.hint, null, "nothing is left to hint at");
  assert.equal(hintFor(s), null);
});

test("a recipe the table cannot hold is reported", () => {
  const small = { ...P, maxIngredients: 2 };
  const problems = validateRecipes(DEFAULT_RECIPES, small);
  assert.equal(problems.length, 3);
  assert.deepEqual(validateRecipes(DEFAULT_RECIPES, P), []);
  const twins = [{ id: "a", ingredients: ["x", "y"] }, { id: "b", ingredients: ["y", "x"] }];
  assert.equal(validateRecipes(twins, P).length, 1);
});

test("a mix is not changed by the call", () => {
  const ingredients = ["herb", "water"];
  reduce(initialState(P), { type: "mix", ingredients }, P);
  assert.deepEqual(ingredients, ["herb", "water"]);
  assert.equal(mixKey(["b", "a"]), mixKey(["a", "b"]));
});

const POOL = ["water", "herb", "oil", "stick", "cloth", "mushroom", "stone"];
const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function randomInput(r: Rng, params: Params): Action {
  const roll = r();
  if (roll < 0.25) return mix(...[...pick(r, DEFAULT_RECIPES).ingredients].sort(() => r() - 0.5));
  if (roll < 0.3) return mix();
  const count = int(r, 1, params.maxIngredients + 2);
  return mix(...Array.from({ length: count }, () => pick(r, POOL)));
}

function randomParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, Math.round(real(r, min, max))])]);
  return Object.fromEntries(values);
}

test("property: the book only holds real recipes, once each", (t) => {
  forAll(t, 91, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 200; i++) {
      s = reduce(s, randomInput(r, params), params);
      assert.equal(new Set(s.known).size, s.known.length, "a recipe was found twice");
      for (const id of s.known) assert.ok(DEFAULT_RECIPES.some((x) => x.id === id));
      assert.ok(s.failStreak >= 0);
    }
  });
});

test("property: a hint always points at a recipe that is still missing", (t) => {
  forAll(t, 92, 300, (r) => {
    const params = randomParams(r);
    let s = initialState(params);
    for (let i = 0; i < 200; i++) {
      s = reduce(s, randomInput(r, params), params);
      if (s.hint !== null) {
        const next = DEFAULT_RECIPES.find((x) => !s.known.includes(x.id));
        assert.ok(next && next.ingredients.includes(s.hint), `hint ${s.hint} fits no missing recipe`);
      }
    }
  });
});

test("property: the order of a mix never changes the result", (t) => {
  forAll(t, 93, 300, (r) => {
    const params = randomParams(r);
    const action = randomInput(r, params);
    const shuffled: Action = { type: "mix", ingredients: [...action.ingredients].sort(() => r() - 0.5) };
    assert.deepEqual(reduce(initialState(params), action, params), reduce(initialState(params), shuffled, params));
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
        s = reduce(s, randomInput(r, params), params);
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
