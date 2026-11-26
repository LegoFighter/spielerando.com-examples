import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Footprint, type Input, type Params, type State, anchor, check, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const C = P.cellSize;
/** The cursor at a place given in cells, fractions allowed. */
const at = (cx: number, cy: number, over: Partial<Input> = {}): Input => ({ cursorX: cx * C, cursorY: cy * C, ...over });
const one: Footprint = { w: 1, h: 1 };

function put(state: State, fp: Footprint, cx: number, cy: number): State {
  return reduce(reduce(state, at(cx, cy, { pick: fp }), P), at(cx, cy, { place: true }), P);
}

test("snaps-to-the-cell-under-the-cursor", () => {
  const s = reduce(initialState(P), at(5.9, 3.1, { pick: one }), P);
  assert.deepEqual([s.ghost?.x, s.ghost?.y], [5, 3]);
  assert.equal(reduce(s, at(5.0, 3.0), P).ghost?.x, 5);
  assert.equal(reduce(s, at(6 - 1e-9, 3.0), P).ghost?.x, 5);
  assert.equal(reduce(s, at(6.0, 3.0), P).ghost?.x, 6);
});

test("odd-footprint-centres-on-the-cell", () => {
  const s = reduce(initialState(P), at(5.5, 4.5, { pick: { w: 3, h: 3 } }), P);
  assert.deepEqual([s.ghost?.x, s.ghost?.y], [4, 3]);
  assert.equal(reduce(s, at(5.01, 4.99), P).ghost?.x, 4);
  assert.equal(reduce(s, at(5.99, 4.5), P).ghost?.x, 4);
});

test("even-footprint-centres-on-a-grid-line", () => {
  const s = reduce(initialState(P), at(5.4, 4.4, { pick: { w: 2, h: 2 } }), P);
  assert.deepEqual([s.ghost?.x, s.ghost?.y], [4, 3], "nearer the line at 5, so cells 4 and 5");
  assert.deepEqual([reduce(s, at(5.6, 4.6), P).ghost?.x, reduce(s, at(5.6, 4.6), P).ghost?.y], [5, 4], "nearer the line at 6, so cells 5 and 6");
  assert.equal(anchor(5.5 * C, 2, C), 5);
});

test("negative-positions-are-outside", () => {
  const s = reduce(initialState(P), at(-0.4, 2, { pick: one }), P);
  assert.equal(s.ghost?.x, -1);
  assert.equal(s.ghost?.why, "outside");
  const placed = reduce(s, at(-0.4, 2, { place: true }), P);
  assert.equal(placed.event, "refused");
  assert.deepEqual(placed.cells, initialState(P).cells);
  assert.equal(phase(placed), "blocked");
});

test("the-last-cell-and-the-edge", () => {
  const s = reduce(initialState(P), at(0, 0, { pick: one }), P);
  const last = reduce(s, { cursorX: P.gridWidth * C - 0.001, cursorY: 0 }, P);
  assert.equal(last.ghost?.ok, true);
  assert.equal(last.ghost?.x, P.gridWidth - 1);
  const past = reduce(s, { cursorX: P.gridWidth * C, cursorY: 0 }, P);
  assert.equal(past.ghost?.why, "outside");
});

test("off-the-edge-is-refused", () => {
  const s = reduce(initialState(P), at(0.2, 3.5, { pick: { w: 2, h: 3 } }), P);
  assert.equal(s.ghost?.x, -1);
  assert.equal(s.ghost?.why, "outside");
  const placed = reduce(s, at(0.2, 3.5, { place: true }), P);
  assert.deepEqual(placed.cells, initialState(P).cells);
  assert.equal(placed.coins, P.startCoins);
  const bottom = reduce(initialState(P), at(3.5, P.gridHeight - 0.2, { pick: { w: 2, h: 2 } }), P);
  assert.equal(bottom.ghost?.why, "outside");
});

test("placing-fills-every-cell-and-takes-the-price", () => {
  const s = put(initialState(P), { w: 2, h: 3 }, 4.5, 4.5);
  assert.equal(s.event, "placed");
  assert.equal(s.coins, P.startCoins - 60);
  const filled = s.cells.flatMap((c, i) => (c === 2 ? [i] : []));
  assert.equal(filled.length, 6);
  const xs = new Set(filled.map((i) => i % s.width));
  const ys = new Set(filled.map((i) => Math.floor(i / s.width)));
  assert.equal(xs.size, 2);
  assert.equal(ys.size, 3);
  assert.equal(s.paid[2], 60);
  assert.equal(s.nextId, 3);
});

test("overlap-is-refused", () => {
  const first = put(initialState(P), { w: 2, h: 2 }, 5, 4);
  const again = reduce(first, at(5.5, 4.5, { place: true }), P);
  assert.equal(first.ghost?.why, "overlap", "the preview already says so");
  assert.equal(again.event, "refused");
  assert.deepEqual(again.cells, first.cells);
  assert.equal(again.coins, first.coins);
  const touching = reduce(first, at(7, 4), P);
  assert.equal(touching.ghost?.ok, true, "touching is not overlapping");
});

test("overlapping-by-one-cell-counts", () => {
  const first = put(initialState(P), { w: 3, h: 3 }, 5.5, 4.5);
  const s = reduce(first, at(7.5, 6.5, { pick: { w: 3, h: 3 } }), P);
  assert.equal(s.ghost?.why, "overlap");
});

test("too-poor-is-refused", () => {
  const params = { ...P, startCoins: 39 };
  let s = reduce(initialState(params), at(3.5, 3.5, { pick: { w: 2, h: 2 } }), params);
  assert.equal(s.ghost?.why, "poor");
  assert.equal(s.ghost?.cost, 40);
  s = reduce(s, at(3.5, 3.5, { place: true }), params);
  assert.equal(s.event, "refused");
  assert.equal(s.coins, 39);
  const exact = reduce(initialState({ ...P, startCoins: 40 }), at(3.5, 3.5, { pick: { w: 2, h: 2 } }), { ...P, startCoins: 40 });
  assert.equal(exact.ghost?.ok, true);
});

test("rotating-swaps-width-and-height", () => {
  let s = reduce(initialState(P), at(5.5, 4.5, { pick: { w: 3, h: 1 } }), P);
  assert.deepEqual([s.ghost?.x, s.ghost?.y, s.ghost?.w, s.ghost?.h], [4, 4, 3, 1]);
  s = reduce(s, at(5.5, 4.5, { rotate: true }), P);
  assert.deepEqual([s.ghost?.x, s.ghost?.y, s.ghost?.w, s.ghost?.h], [5, 3, 1, 3]);
  s = reduce(s, at(5.5, 4.5, { rotate: true }), P);
  assert.deepEqual([s.ghost?.w, s.ghost?.h], [3, 1]);
  const edge = reduce(reduce(initialState(P), at(P.gridWidth - 0.5, 0.5, { pick: { w: 1, h: 3 } }), P), at(P.gridWidth - 0.5, 0.5, { rotate: true }), P);
  assert.equal(edge.ghost?.why, "outside", "turning can push a building off the grid");
});

test("removal-frees-the-whole-building-and-refunds", () => {
  let s = put(initialState(P), { w: 2, h: 2 }, 5, 4);
  s = reduce(s, at(5, 4, { cancel: true }), P);
  s = reduce(s, at(4.2, 3.3, { remove: true }), P);
  assert.equal(s.event, "removed");
  assert.deepEqual(s.cells, initialState(P).cells);
  assert.equal(s.coins, P.startCoins - 40 + 20);
  assert.deepEqual(s.paid, {});
  const empty = reduce(s, at(1, 1, { remove: true }), P);
  assert.equal(empty.event, "none");
  assert.equal(empty.coins, s.coins);
});

test("a-refund-never-pays-more-than-was-paid", () => {
  const params = { ...P, refund: 1 };
  let s = put(initialState(params), { w: 2, h: 2 }, 5, 4);
  s = reduce(s, at(5, 4, { cancel: true }), params);
  s = reduce(s, at(4.5, 3.5, { remove: true }), params);
  assert.equal(s.coins, params.startCoins);
});

test("rock-blocks-and-stays", () => {
  const s0 = initialState(P, [[5, 4]]);
  const s = reduce(s0, at(5.5, 4.5, { pick: one }), P);
  assert.equal(s.ghost?.why, "overlap");
  const cancelled = reduce(s, at(5.5, 4.5, { cancel: true, remove: true }), P);
  assert.equal(cancelled.cells[4 * cancelled.width + 5], 1);
  assert.equal(cancelled.event, "none");
  assert.equal(cancelled.ghost, null);
});

test("a-pick-needs-a-whole-size", () => {
  assert.equal(reduce(initialState(P), at(3, 3, { pick: { w: 0, h: 2 } }), P).selected, null);
  assert.equal(reduce(initialState(P), at(3, 3, { pick: { w: 1.5, h: 2 } }), P).selected, null);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyInput(r: Rng, params: Params): Input {
  const reach = (n: number) => real(r, -2, n + 2) * params.cellSize;
  const input: Input = { cursorX: reach(params.gridWidth), cursorY: reach(params.gridHeight) };
  if (chance(r, 0.06)) input.pick = { w: int(r, 1, 4), h: int(r, 1, 4) };
  if (chance(r, 0.04)) input.cancel = true;
  if (chance(r, 0.06)) input.rotate = true;
  if (chance(r, 0.25)) input.place = true;
  if (chance(r, 0.08)) input.remove = true;
  return input;
}

function anyRocks(r: Rng, params: Params): [number, number][] {
  return Array.from({ length: int(r, 0, 6) }, () => [int(r, 0, params.gridWidth - 1), int(r, 0, params.gridHeight - 1)]);
}

test("property: buildings stay whole, inside the grid, and never share a cell", (t) => {
  forAll(t, 101, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params, anyRocks(r, params));
    for (let i = 0; i < 300; i++) {
      s = reduce(s, anyInput(r, params), params);
      assert.equal(s.cells.length, s.width * s.height);
      const counts = new Map<number, number>();
      for (const c of s.cells) if (c >= 2) counts.set(c, (counts.get(c) ?? 0) + 1);
      for (const [id, n] of counts) {
        assert.ok(s.paid[id] !== undefined, `building ${id} has a price`);
        assert.ok(n >= 1);
      }
      const byNumber = (a: number, b: number) => a - b;
      assert.deepEqual([...counts.keys()].sort(byNumber), Object.keys(s.paid).map(Number).sort(byNumber), "every building on the grid has a price, and no more");
    }
  });
});

test("property: money is never negative and a refused placement changes nothing", (t) => {
  forAll(t, 102, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params, anyRocks(r, params));
    for (let i = 0; i < 300; i++) {
      const before = s;
      s = reduce(s, anyInput(r, params), params);
      assert.ok(s.coins >= 0);
      if (s.event === "refused") {
        assert.deepEqual(s.cells, before.cells);
        assert.equal(s.coins, before.coins);
      }
    }
  });
});

test("property: the placement happens exactly when the preview said yes", (t) => {
  forAll(t, 103, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params, anyRocks(r, params));
    for (let i = 0; i < 300; i++) {
      const input = anyInput(r, params);
      const before = s;
      s = reduce(s, input, params);
      if (s.event === "placed") {
        assert.ok(input.place);
        const fp = s.selected as Footprint;
        const cells = s.cells.flatMap((c, k) => (c === before.nextId ? [k] : []));
        assert.equal(cells.length, fp.w * fp.h);
        assert.equal(before.coins - s.coins, Math.round(fp.w * fp.h * params.costPerCell));
        assert.equal(s.paid[before.nextId], before.coins - s.coins);
      }
      if (s.event === "refused") assert.ok(input.place);
    }
  });
});

test("property: the check agrees with what is on the grid", (t) => {
  forAll(t, 104, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params, anyRocks(r, params));
    for (let i = 0; i < 100; i++) s = reduce(s, anyInput(r, params), params);
    for (let k = 0; k < 40; k++) {
      const fp = { w: int(r, 1, 4), h: int(r, 1, 4) };
      const x = int(r, -2, s.width + 1);
      const y = int(r, -2, s.height + 1);
      const verdict = check({ ...s, coins: Number.MAX_SAFE_INTEGER }, x, y, fp, params);
      const inside = x >= 0 && y >= 0 && x + fp.w <= s.width && y + fp.h <= s.height;
      let free = true;
      if (inside) for (let row = y; row < y + fp.h; row++) for (let col = x; col < x + fp.w; col++) if (s.cells[row * s.width + col] !== 0) free = false;
      assert.equal(verdict.ok, inside && free);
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
      let s = initialState(params, anyRocks(r, params));
      for (let i = 0; i < 300; i++) {
        const before = phase(s);
        s = reduce(s, anyInput(r, params), params);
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
