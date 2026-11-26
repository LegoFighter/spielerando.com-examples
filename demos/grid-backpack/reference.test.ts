import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, freeCells, initialState, reduce, usedCells } from "./reference.ts";

const P = DEFAULT_PARAMS;
const place = (id: string, w: number, h: number, x: number, y: number): Action => ({ type: "place", id, w, h, x, y });
const auto = (id: string, w: number, h: number): Action => ({ type: "auto", id, w, h });
const run = (steps: Action[], p: Params = P): State => steps.reduce((s, a) => reduce(s, a, p), initialState(p));
const spot = (s: State, id: string) => {
  const i = s.items.find((x) => x.id === id);
  return i ? [i.x, i.y, i.w, i.h] : null;
};

test("place-in-free-space", () => {
  const s = run([place("sword", 1, 3, 2, 1), place("shield", 2, 2, 3, 0)]);
  assert.equal(s.outcome, "ok");
  assert.deepEqual(spot(s, "sword"), [2, 1, 1, 3]);
  assert.deepEqual(spot(s, "shield"), [3, 0, 2, 2]);
  assert.equal(usedCells(s), 7);
  assert.equal(freeCells(s, P), 40 - 7);
});

test("overlap-refused", () => {
  const before = run([place("a", 2, 2, 0, 0)]);
  const s = reduce(before, place("b", 2, 2, 1, 1), P);
  assert.equal(s.outcome, "no-room");
  assert.deepEqual(s.items, before.items);
  assert.equal(reduce(before, place("c", 2, 2, 2, 0), P).outcome, "ok", "touching edges is not overlapping");
});

test("off-the-edge-refused", () => {
  for (const [w, h, x, y] of [[2, 2, 7, 0], [2, 2, 0, 4], [1, 1, 8, 0], [1, 1, 0, 5], [1, 1, -1, 0], [1, 1, 0, -1], [9, 1, 0, 0]]) {
    const s = reduce(initialState(P), place("a", w, h, x, y), P);
    assert.equal(s.outcome, "no-room", `${w}x${h} at ${x},${y}`);
    assert.equal(s.items.length, 0);
  }
  assert.equal(reduce(initialState(P), place("a", 2, 2, 6, 3), P).outcome, "ok", "the bottom-right corner exactly");
});

test("auto-finds-first-free-spot", () => {
  const s = run([place("a", 3, 1, 0, 0), auto("b", 2, 2), auto("c", 5, 1)]);
  assert.deepEqual(spot(s, "b"), [3, 0, 2, 2], "row by row, left to right");
  assert.deepEqual(spot(s, "c"), [0, 2, 5, 1], "rows 0 and 1 have no five free cells in a row, so the first row with room");
});

test("auto-turns-item-when-needed", () => {
  const p = { ...P, width: 3, height: 5 };
  const s = run([auto("long", 5, 1)], p);
  assert.deepEqual(spot(s, "long"), [0, 0, 1, 5], "turned to stand upright");
  const upright = run([auto("tall", 1, 2)], P);
  assert.deepEqual(spot(upright, "tall"), [0, 0, 1, 2], "an item that fits as it is stays as it is");
});

test("auto-without-turning-when-off", () => {
  const p = { ...P, width: 3, height: 5, allowTurn: 0 };
  const s = run([auto("long", 5, 1)], p);
  assert.equal(s.outcome, "no-room");
  assert.equal(s.items.length, 0);
});

test("move-ignores-its-own-cells", () => {
  const s = run([place("bar", 3, 1, 0, 0), { type: "move", id: "bar", x: 1, y: 0 }]);
  assert.equal(s.outcome, "ok");
  assert.deepEqual(spot(s, "bar"), [1, 0, 3, 1]);
});

test("failed-move-keeps-item-where-it-was", () => {
  const s = run([place("a", 2, 2, 0, 0), place("b", 2, 2, 4, 0), { type: "move", id: "a", x: 3, y: 0 }]);
  assert.equal(s.outcome, "no-room");
  assert.deepEqual(spot(s, "a"), [0, 0, 2, 2]);
  const out = reduce(s, { type: "move", id: "a", x: 7, y: 4 }, P);
  assert.equal(out.outcome, "no-room");
  assert.deepEqual(spot(out, "a"), [0, 0, 2, 2]);
});

test("rotate-needs-room", () => {
  const s = run([place("rod", 3, 1, 0, 0), { type: "turn", id: "rod" }]);
  assert.deepEqual(spot(s, "rod"), [0, 0, 1, 3]);
  const boxed = run([place("rod", 3, 1, 0, 0), place("block", 1, 1, 0, 1), { type: "turn", id: "rod" }]);
  assert.equal(boxed.outcome, "no-room");
  assert.deepEqual(spot(boxed, "rod"), [0, 0, 3, 1]);
  const edge = run([place("rod", 1, 3, 7, 1), { type: "turn", id: "rod" }]);
  assert.equal(edge.outcome, "no-room", "turned it would be 3 wide at column 7 and run off the right side");
  assert.deepEqual(spot(edge, "rod"), [7, 1, 1, 3]);
});

test("duplicate-id-refused", () => {
  const before = run([place("a", 1, 1, 0, 0)]);
  for (const a of [place("a", 1, 1, 5, 0), auto("a", 1, 1)]) {
    const s = reduce(before, a, P);
    assert.equal(s.outcome, "ignored");
    assert.deepEqual(s.items, before.items);
  }
});

test("zero-or-fractional-size-refused", () => {
  const before = run([place("a", 1, 1, 0, 0)]);
  for (const a of [place("z", 0, 2, 3, 0), place("z", 2, -1, 3, 0), place("z", 1.5, 1, 3, 0), place("z", 1, 1, 3.5, 0), auto("z", 0, 0), auto("z", Number.NaN, 1), place("", 1, 1, 4, 4)]) {
    const s = reduce(before, a, P);
    assert.equal(s.outcome, "ignored", JSON.stringify(a));
    assert.deepEqual(s.items, before.items);
  }
});

test("edge: free cells enough in total but not in one piece", () => {
  const p = { ...P, width: 4, height: 2 };
  const s = run([place("a", 1, 2, 1, 0), place("b", 1, 2, 3, 0), auto("c", 2, 2)], p);
  assert.equal(freeCells(s, p), 4, "four cells are free");
  assert.equal(s.outcome, "no-room", "but no two of them touch");
});

test("edge: removing frees the cells", () => {
  const s = run([place("a", 8, 5, 0, 0), place("b", 1, 1, 0, 0), { type: "remove", id: "a" }, place("b", 1, 1, 0, 0)]);
  assert.equal(s.outcome, "ok");
  assert.equal(s.items.length, 1);
  assert.equal(reduce(s, { type: "remove", id: "ghost" }, P).outcome, "ignored");
});

test("edge: a square cannot be turned and a turn needs the option", () => {
  assert.equal(run([place("sq", 2, 2, 0, 0), { type: "turn", id: "sq" }]).outcome, "ignored");
  assert.equal(run([place("rod", 3, 1, 0, 0), { type: "turn", id: "rod" }], { ...P, allowTurn: 0 }).outcome, "ignored");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, Math.min(max, 12))])])) as unknown as Params;
}

function anyAction(r: Rng, p: Params): Action {
  const id = `i${int(r, 0, 9)}`;
  const w = int(r, 0, 4);
  const h = int(r, 0, 4);
  return pick<Action>(r, [
    { type: "place", id, w, h, x: int(r, -1, p.width), y: int(r, -1, p.height) },
    { type: "auto", id, w, h },
    { type: "auto", id, w, h },
    { type: "move", id, x: int(r, -1, p.width), y: int(r, -1, p.height) },
    { type: "turn", id },
    { type: "remove", id },
  ]);
}

test("property: every item is inside the grid, no two overlap, and a refused action changes nothing", (t) => {
  forAll(t, 121, 500, (r) => {
    const p = anyParams(r);
    let s = initialState(p);
    for (let i = 0; i < 150; i++) {
      const a = anyAction(r, p);
      const next = reduce(s, a, p);
      const cells = new Set<string>();
      for (const it of next.items) {
        assert.ok(it.x >= 0 && it.y >= 0 && it.x + it.w <= p.width && it.y + it.h <= p.height, `${it.id} is outside`);
        for (let dy = 0; dy < it.h; dy++) for (let dx = 0; dx < it.w; dx++) {
          const key = `${it.x + dx},${it.y + dy}`;
          assert.ok(!cells.has(key), `two items cover ${key}`);
          cells.add(key);
        }
      }
      assert.equal(new Set(next.items.map((x) => x.id)).size, next.items.length, "ids are unique");
      assert.equal(cells.size, usedCells(next));
      if (next.outcome !== "ok") assert.deepEqual(next.items, s.items);
      if (a.type === "move" || a.type === "turn") assert.equal(next.items.length, s.items.length);
      if (a.type === "move" && next.outcome === "ok") assert.equal(usedCells(next), usedCells(s), "moving keeps the area");
      s = next;
    }
  });
});

test("property: auto places the item in the earliest free spot upright, or reports no room only when nothing fits", (t) => {
  forAll(t, 122, 300, (r) => {
    const p = { ...anyParams(r), allowTurn: 0 };
    let s = initialState(p);
    for (let i = 0; i < 25; i++) s = reduce(s, { type: "auto", id: `f${i}`, w: int(r, 1, 3), h: int(r, 1, 3) }, p);
    const w = int(r, 1, 3);
    const h = int(r, 1, 3);
    const next = reduce(s, { type: "auto", id: "probe", w, h }, p);
    const free = (x: number, y: number) => {
      const rect = { id: "probe", w, h, x, y };
      return x + w <= p.width && y + h <= p.height && s.items.every((o) => !(rect.x < o.x + o.w && o.x < rect.x + w && rect.y < o.y + o.h && o.y < rect.y + h));
    };
    let first: [number, number] | null = null;
    for (let y = 0; y < p.height && !first; y++) for (let x = 0; x < p.width && !first; x++) if (free(x, y)) first = [x, y];
    if (first) assert.deepEqual(spot(next, "probe"), [first[0], first[1], w, h]);
    else assert.equal(next.outcome, "no-room");
  });
});
