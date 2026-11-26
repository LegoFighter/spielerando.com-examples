import assert from "node:assert/strict";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, EXAMPLE_RECIPES, type Line, type Params, type Recipe, type State, type Stock, amount, canAfford, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const ITEMS = ["log", "plank", "stone", "rope", "pick"];
const [PLANK] = EXAMPLE_RECIPES;

const craft = (stock: Stock, recipe: Recipe, params: Params = P) => reduce(initialState(params, stock), { type: "craft", recipe }, params);
const have = (s: State, item: string) => s.stock[item] ?? 0;

test("craft-takes-inputs-and-gives-outputs", () => {
  const s = craft({ log: 3 }, PLANK);
  assert.equal(s.outcome, "crafted");
  assert.equal(have(s, "log"), 2);
  assert.equal(have(s, "plank"), 4);
});

test("short-stock-changes-nothing", () => {
  const stock = { handle: 1, stone: 2 };
  const s = craft(stock, EXAMPLE_RECIPES[2]);
  assert.equal(s.outcome, "short");
  assert.deepEqual(s.stock, stock);
});

test("recipe-naming-an-item-twice-is-added-up", () => {
  const recipe: Recipe = { id: "double", inputs: [{ item: "stone", count: 2 }, { item: "stone", count: 2 }], outputs: [{ item: "pick", count: 1 }] };
  assert.equal(craft({ stone: 3 }, recipe).outcome, "short");
  assert.deepEqual(craft({ stone: 3 }, recipe).stock, { stone: 3 });
  const done = craft({ stone: 4 }, recipe);
  assert.equal(done.outcome, "crafted");
  assert.equal(have(done, "stone"), 0);
});

test("full-output-is-refused-before-anything-is-taken", () => {
  const stock = { log: 1, plank: 98 };
  const s = craft(stock, PLANK);
  assert.equal(s.outcome, "full");
  assert.deepEqual(s.stock, stock);
});

test("an-input-freed-by-the-craft-counts-as-room", () => {
  const recipe: Recipe = { id: "refine", inputs: [{ item: "stone", count: 5 }], outputs: [{ item: "stone", count: 2 }, { item: "pick", count: 1 }] };
  const s = craft({ stone: 99 }, recipe);
  assert.equal(s.outcome, "crafted");
  assert.equal(have(s, "stone"), 96);
});

test("recipes-chain-through-the-stock", () => {
  let s = initialState(P, { log: 1, stone: 3 });
  for (const recipe of EXAMPLE_RECIPES) s = reduce(s, { type: "craft", recipe }, P);
  assert.equal(s.outcome, "crafted");
  assert.equal(have(s, "pick"), 1);
  assert.equal(have(s, "plank"), 2);
});

test("gain-stops-at-the-cap", () => {
  const s = reduce(initialState(P, { log: 95 }), { type: "gain", item: "log", count: 10 }, P);
  assert.equal(have(s, "log"), 99);
  const same = initialState(P);
  assert.equal(reduce(same, { type: "gain", item: "log", count: -3 }, P), same);
});

function anyLines(r: Rng): Line[] {
  return Array.from({ length: int(r, 0, 4) }, () => ({ item: pick(r, ITEMS), count: int(r, 1, 6) }));
}

const anyRecipe = (r: Rng): Recipe => ({ id: "any", inputs: anyLines(r), outputs: anyLines(r) });

function anyStock(r: Rng, params: Params): Stock {
  return Object.fromEntries(ITEMS.map((item) => [item, int(r, 0, params.maxStock)]));
}

const anyParams = (r: Rng): Params => ({ maxStock: int(r, 5, 99) });

test("property: a craft takes and gives exactly what the recipe says, for every item", (t) => {
  forAll(t, 91, 2000, (r) => {
    const params = anyParams(r);
    const stock = anyStock(r, params);
    const recipe = anyRecipe(r);
    const s = craft(stock, recipe, params);
    for (const item of ITEMS) {
      const before = stock[item];
      if (s.outcome === "crafted") assert.equal(have(s, item) + amount(item, recipe.inputs), before + amount(item, recipe.outputs));
      else assert.equal(have(s, item), before);
    }
  });
});

test("property: the stock is never negative and never over the cap", (t) => {
  forAll(t, 92, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params, anyStock(r, params));
    for (let i = 0; i < 60; i++) {
      s = reduce(s, { type: "craft", recipe: anyRecipe(r) }, params);
      for (const item of ITEMS) assert.ok(have(s, item) >= 0 && have(s, item) <= params.maxStock, `${item} ${have(s, item)}`);
    }
  });
});

test("property: an affordable recipe is refused only for lack of room", (t) => {
  forAll(t, 93, 1000, (r) => {
    const params = anyParams(r);
    const stock = anyStock(r, params);
    const recipe = anyRecipe(r);
    const s = craft(stock, recipe, params);
    assert.equal(s.outcome === "short", !canAfford(stock, recipe));
  });
});
