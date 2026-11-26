import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_TILES, type Params, type Point, type State, canSee, explored, fogOf, initialState, minimap, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const move = (dx: number, dy: number): Action => ({ type: "move", dx, dy });
const change = (x: number, y: number, tile: string): Action => ({ type: "change", x, y, tile });
const scroll: Action = { type: "scroll" };
const restart: Action = { type: "restart" };
const run = (s: State, params: Params, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, params), s);
const near2 = { ...P, sightRadius: 2 };

test("the-player-sees-around-them-at-the-start", () => {
  const s = initialState(P);
  assert.equal(fogOf(s, 1, 1), "visible");
  assert.equal(fogOf(s, 4, 1), "visible");
  assert.equal(fogOf(s, 1, 5), "visible");
  assert.equal(fogOf(s, 10, 5), "unseen");
});

test("the-sight-radius-limits-the-view", () => {
  assert.equal(fogOf(initialState(near2), 3, 1), "visible");
  assert.equal(fogOf(initialState(near2), 4, 1), "unseen");
  assert.equal(fogOf(initialState({ ...P, sightRadius: 1 }), 3, 1), "unseen");
});

test("a-wall-blocks-the-view-but-its-face-is-seen", () => {
  const s = initialState(P);
  assert.equal(fogOf(s, 5, 1), "visible");
  assert.equal(fogOf(s, 6, 1), "unseen");
});

test("a-closed-door-blocks-the-view", () => {
  const s = initialState(P, EXAMPLE_TILES, [4, 3]);
  assert.equal(fogOf(s, 5, 3), "visible");
  assert.equal(fogOf(s, 6, 3), "unseen");
});

test("cells-left-behind-are-remembered", () => {
  const s = run(initialState(near2), near2, move(0, 1), move(0, 1), move(0, 1));
  assert.equal(fogOf(s, 1, 1), "remembered");
  assert.equal(fogOf(s, 1, 4), "visible");
});

test("a-seen-cell-never-goes-back-to-unseen", () => {
  let s = initialState(near2);
  const seen: Point[] = [];
  for (const m of [move(0, 1), move(0, 1), move(1, 0), move(1, 0), move(0, -1), move(-1, 0)]) {
    s = reduce(s, m, near2);
    EXAMPLE_TILES.forEach((row, y) => [...row].forEach((_, x) => {
      if (fogOf(s, x, y) !== "unseen") seen.push([x, y]);
    }));
  }
  for (const [x, y] of seen) assert.notEqual(fogOf(s, x, y), "unseen");
});

test("sight-is-the-same-both-ways", () => {
  const tiles = EXAMPLE_TILES;
  for (const a of [[1, 1], [4, 3], [6, 5], [8, 4]] as Point[]) {
    for (let y = 0; y < tiles.length; y++) for (let x = 0; x < tiles[0].length; x++) assert.equal(canSee(tiles, a, [x, y]), canSee(tiles, [x, y], a));
  }
});

test("a-remembered-cell-shows-what-was-last-seen", () => {
  const row = { ...P, sightRadius: 2 };
  let s = initialState(row, ["....."], [0, 0], [4, 0]);
  s = run(s, row, move(1, 0), move(1, 0));
  assert.equal(s.memory[0][4], ".");
  s = run(s, row, move(-1, 0), move(-1, 0), change(4, 0, "+"));
  assert.equal(fogOf(s, 4, 0), "remembered");
  assert.equal(s.memory[0][4], ".");
  assert.equal(minimap(s, { ...P, mapRadius: 4 })[4][8].tile, ".");
});

test("seeing-a-changed-cell-updates-the-memory", () => {
  let s = initialState({ ...P, sightRadius: 2 }, ["....."], [0, 0], [4, 0]);
  const row = { ...P, sightRadius: 2 };
  s = run(s, row, move(1, 0), move(1, 0), move(-1, 0), move(-1, 0), change(4, 0, "+"), move(1, 0), move(1, 0));
  assert.equal(s.memory[0][4], "+");
  assert.equal(fogOf(s, 4, 0), "visible");
});

test("a-scroll-uncovers-cells-without-putting-them-in-sight", () => {
  const s = reduce(initialState(P), scroll, P);
  assert.equal(fogOf(s, 10, 5), "remembered");
  assert.equal(s.memory[5][10], ".");
  assert.equal(fogOf(s, 6, 1), "remembered");
  assert.equal(fogOf(s, 1, 1), "visible");
});

test("the-minimap-follows-the-player-and-marks-the-edge-of-the-world", () => {
  const view = minimap(initialState(P), { ...P, mapRadius: 2 });
  assert.equal(view.length, 5);
  assert.equal(view[2][2].player, true);
  assert.equal(view[0][0].fog, "outside");
  assert.equal(view[2][2].tile, ".");
  assert.equal(view[1][2].fog, "visible");
  assert.equal(view[1][2].tile, "#");
  assert.equal(view[1][1].fog, "unseen");
});

test("edge-light-does-not-slip-through-a-diagonal-gap", () => {
  const tiles = [".#.", "#..", "..."];
  assert.equal(canSee(tiles, [0, 0], [1, 1]), false);
  assert.equal(canSee([".#.", "...", "..."], [0, 0], [1, 1]), true);
});

test("edge-walking-into-a-wall-or-a-closed-door-is-refused", () => {
  const s = initialState(P, EXAMPLE_TILES, [4, 3]);
  const next = reduce(s, move(1, 0), P);
  assert.equal(next.outcome, "refused");
  assert.deepEqual(next.player, [4, 3]);
  assert.equal(reduce(initialState(P), move(-1, 0), P).outcome, "refused");
});

test("edge-opening-a-door-reveals-what-is-behind-it-at-once", () => {
  const s = run(initialState(P, EXAMPLE_TILES, [4, 3]), P, change(5, 3, "."));
  assert.equal(fogOf(s, 6, 3), "visible");
  assert.equal(s.memory[3][5], ".");
});

test("edge-the-players-own-cell-cannot-become-a-wall", () => {
  const s = reduce(initialState(P), change(1, 1, "#"), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.tiles[1][1], ".");
});

test("a-new-run-wipes-the-memory-and-starts-over", () => {
  let s = run(initialState(near2), near2, move(0, 1), move(0, 1), move(0, 1), scroll);
  s = reduce(s, restart, near2);
  assert.deepEqual(s.player, [1, 1]);
  assert.equal(fogOf(s, 10, 5), "unseen");
  assert.equal(fogOf(s, 1, 4), "unseen");
  assert.equal(fogOf(s, 1, 1), "visible");
});

test("edge-the-start-cell-cannot-become-a-wall-while-the-player-is-elsewhere", () => {
  const s = run(initialState(P), P, move(1, 0), change(1, 1, "#"));
  assert.equal(s.outcome, "refused");
  assert.equal(s.tiles[1][1], ".");
});

test("edge-a-scroll-with-a-radius-of-zero-does-nothing", () => {
  const off = { ...P, scoutRadius: 0 };
  const s = reduce(initialState(off), scroll, off);
  assert.equal(s.outcome, "ignored");
  assert.equal(fogOf(s, 10, 5), "unseen");
});

test("edge-a-bad-move-or-change-is-ignored", () => {
  const s = initialState(P);
  assert.equal(reduce(s, move(1, 1), P).outcome, "ignored");
  assert.equal(reduce(s, move(0, 0), P).outcome, "ignored");
  assert.equal(reduce(s, move(0.5, 0.5), P).outcome, "ignored");
  assert.equal(reduce(s, change(99, 99, "#"), P).outcome, "ignored");
  assert.equal(reduce(s, change(2, 2, "x"), P).outcome, "ignored");
  assert.equal(reduce(s, change(2, 2, "."), P).outcome, "ignored");
});

test("edge-the-minimap-at-a-corner-stays-the-same-size", () => {
  const view = minimap(initialState(P), P);
  assert.equal(view.length, 17);
  assert.ok(view.every((row) => row.length === 17));
  assert.equal(explored(initialState(P)) > 0, true);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, s: State): Action {
  const roll = r();
  if (roll < 0.65) return pick<Action>(r, [move(1, 0), move(-1, 0), move(0, 1), move(0, -1)]);
  if (roll < 0.76) return restart;
  if (roll < 0.9) {
    const y = int(r, 0, s.tiles.length - 1);
    return change(int(r, 0, s.tiles[0].length - 1), y, pick(r, [".", "+", "#"]));
  }
  return scroll;
}

test("property: fog only lifts, it never comes back", (t) => {
  forAll(t, 171, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      const before = s;
      const action = anyAction(r, s);
      s = reduce(s, action, params);
      if (action.type === "restart") continue;
      s.tiles.forEach((row, y) => [...row].forEach((_, x) => {
        if (fogOf(before, x, y) !== "unseen") assert.notEqual(fogOf(s, x, y), "unseen");
      }));
    }
  });
});

test("property: what is in sight is remembered exactly, and the player is never inside a wall", (t) => {
  forAll(t, 172, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      s = reduce(s, anyAction(r, s), params);
      s.tiles.forEach((row, y) => [...row].forEach((c, x) => {
        if (fogOf(s, x, y) === "visible") assert.equal(s.memory[y][x], c);
      }));
      assert.ok(!"#+".includes(s.tiles[s.player[1]][s.player[0]]));
      assert.equal(fogOf(s, s.player[0], s.player[1]), "visible");
    }
  });
});

test("property: nothing is seen beyond the sight radius or through a wall", (t) => {
  forAll(t, 173, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 100; n++) {
      s = reduce(s, anyAction(r, s), params);
      s.tiles.forEach((row, y) => [...row].forEach((_, x) => {
        if (s.visible[y][x]) {
          assert.ok((x - s.player[0]) ** 2 + (y - s.player[1]) ** 2 <= params.sightRadius ** 2 + 1e-9);
          assert.ok(canSee(s.tiles, s.player, [x, y]));
        }
      }));
    }
  });
});

test("property: the minimap is always the same size and shows only what is known", (t) => {
  forAll(t, 174, 100, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 60; n++) {
      s = reduce(s, anyAction(r, s), params);
      const view = minimap(s, params);
      const side = 2 * Math.floor(params.mapRadius) + 1;
      assert.equal(view.length, side);
      for (const row of view) {
        assert.equal(row.length, side);
        for (const cell of row) if (cell.fog === "unseen" || cell.fog === "outside") assert.equal(cell.tile, " ");
      }
      assert.ok(explored(s) >= 0 && explored(s) <= 1);
    }
  });
});

/* The diagram in mechanic.json: one cell of the map. Staying in the same state is not a move. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 120; episode++) {
    const watch: Point = [int(r, 1, 10), int(r, 1, 5)];
    let s = initialState(params, EXAMPLE_TILES, [1, 1], watch);
    seen.add(phase(s));
    for (let n = 0; n < 80; n++) {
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
    const { changes, seen } = observe(params, 1000 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
