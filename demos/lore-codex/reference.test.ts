import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, seeded } from "../../proofs/property.ts";
import { type Action, type Catalog, type Params, DEFAULT_PARAMS, badge, initialState, nameShown, phase, progress, reduce, restore } from "./reference.ts";

const CATALOG: Catalog = { "glass-moths": 1, "tide-bells": 3, "salt-road": 5 };
const P = DEFAULT_PARAMS;
const find = (entry: string, fragment: number): Action => ({ kind: "find", entry, fragment });
const read = (entry: string): Action => ({ kind: "read", entry });
const run = (actions: Action[], catalog: Catalog = CATALOG, params: Params = P) => actions.reduce((s, a) => reduce(s, a, catalog, params), initialState(params));

test("first-piece-opens-the-entry", () => {
  const before = initialState(P);
  assert.equal(phase(before, CATALOG, "tide-bells"), "hidden");
  const s = run([find("tide-bells", 1)]);
  assert.equal(s.result, "found");
  assert.equal(phase(s, CATALOG, "tide-bells"), "new");
  assert.deepEqual(progress(s, CATALOG, "tide-bells"), { found: 1, unread: 1, total: 3 });
});

test("same-piece-twice-is-not-new", () => {
  const s = run([find("tide-bells", 0), read("tide-bells"), find("tide-bells", 0)]);
  assert.equal(s.result, "already-found");
  assert.equal(phase(s, CATALOG, "tide-bells"), "read");
  assert.equal(progress(s, CATALOG, "tide-bells").unread, 0);
});

test("reading-clears-the-new-marker", () => {
  const s = run([find("salt-road", 4), find("salt-road", 2), read("salt-road")]);
  assert.equal(s.result, "read");
  assert.equal(phase(s, CATALOG, "salt-road"), "read");
  assert.deepEqual(s.entries["salt-road"].found, [2, 4]);
});

test("a-later-piece-brings-the-marker-back", () => {
  const s = run([find("salt-road", 0), read("salt-road"), find("salt-road", 3)]);
  assert.equal(phase(s, CATALOG, "salt-road"), "new");
  assert.deepEqual(progress(s, CATALOG, "salt-road"), { found: 2, unread: 1, total: 5 });
});

test("all-pieces-found-and-read-completes-the-entry", () => {
  let s = run([find("tide-bells", 2), find("tide-bells", 0), find("tide-bells", 1)]);
  assert.equal(phase(s, CATALOG, "tide-bells"), "new");
  s = reduce(s, read("tide-bells"), CATALOG, P);
  assert.equal(phase(s, CATALOG, "tide-bells"), "done");
  assert.equal(phase(run([find("glass-moths", 0), read("glass-moths")]), CATALOG, "glass-moths"), "done");
});

test("a-piece-the-entry-does-not-have-is-ignored", () => {
  for (const fragment of [3, -1, 1.5, Number.NaN]) {
    const s = run([find("tide-bells", fragment)]);
    assert.equal(s.result, "unknown");
    assert.deepEqual(s.entries, {});
  }
});

test("an-entry-the-game-does-not-have-is-ignored", () => {
  assert.equal(run([find("sea-glass", 0)]).result, "unknown");
  assert.equal(run([read("sea-glass")]).result, "unknown");
  assert.equal(run([find("toString", 0)]).result, "unknown");
  assert.deepEqual(run([find("sea-glass", 0)]).entries, {});
});

test("reading-with-nothing-new-changes-nothing", () => {
  const s = run([read("tide-bells")]);
  assert.equal(s.result, "nothing-to-read");
  assert.deepEqual(s.entries, {});
  assert.equal(run([find("tide-bells", 0), read("tide-bells"), read("tide-bells")]).result, "nothing-to-read");
});

test("the-badge-stops-at-its-cap", () => {
  const many: Catalog = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`entry-${i}`, 2]));
  let s = initialState(P);
  for (let i = 0; i < 12; i++) s = reduce(s, find(`entry-${i}`, 0), many, P);
  assert.deepEqual(badge(s, many, P), { count: 9, more: true });
  for (let i = 0; i < 3; i++) s = reduce(s, read(`entry-${i}`), many, P);
  assert.deepEqual(badge(s, many, P), { count: 9, more: false });
  assert.deepEqual(badge(initialState(P), many, P), { count: 0, more: false });
});

test("the-name-shows-after-enough-pieces", () => {
  const params = { ...P, nameAfter: 2 };
  let s = initialState(params);
  s = reduce(s, find("salt-road", 0), CATALOG, params);
  assert.equal(nameShown(s, CATALOG, "salt-road", params), false);
  s = reduce(s, find("salt-road", 4), CATALOG, params);
  assert.equal(nameShown(s, CATALOG, "salt-road", params), true);
});

test("a-short-entry-shows-its-name-with-all-its-pieces", () => {
  const params = { ...P, nameAfter: 4 };
  assert.equal(nameShown(initialState(params), CATALOG, "glass-moths", params), false);
  const s = reduce(initialState(params), find("glass-moths", 0), CATALOG, params);
  assert.equal(nameShown(s, CATALOG, "glass-moths", params), true);
});

test("a-longer-entry-after-an-update-is-not-complete", () => {
  const s = run([find("tide-bells", 0), find("tide-bells", 1), find("tide-bells", 2), read("tide-bells")]);
  assert.equal(phase(s, CATALOG, "tide-bells"), "done");
  const updated: Catalog = { ...CATALOG, "tide-bells": 4 };
  assert.equal(phase(s, updated, "tide-bells"), "read");
  assert.equal(badge(s, updated, P).count, 0);
});

test("an-old-save-is-brought-in-line-with-the-game", () => {
  const saved = {
    entries: {
      "tide-bells": { found: [2, 0, 0, 7, 1], read: [0, 9, 2] },
      "lost-island": { found: [0], read: [0] },
      "salt-road": { found: [], read: [3] },
    },
  };
  const s = restore(saved, CATALOG);
  assert.deepEqual(s.entries, { "tide-bells": { found: [0, 1, 2], read: [0, 2] } });
  assert.equal(phase(s, CATALOG, "tide-bells"), "new");
  const shrunk = restore({ entries: { "tide-bells": { found: [0, 1, 2], read: [0, 1, 2] } } }, { ...CATALOG, "tide-bells": 2 });
  assert.equal(phase(shrunk, { ...CATALOG, "tide-bells": 2 }, "tide-bells"), "done");
});

const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const LISTED: { name: keyof Params; min: number; max: number }[] = spec.spec.parameters;

function anyAction(r: ReturnType<typeof seeded>): Action {
  const entry = pick(r, [...Object.keys(CATALOG), "sea-glass"]);
  return pick<Action>(r, [find(entry, int(r, -1, 6)), find(entry, int(r, 0, 5)), read(entry), read(entry)]);
}

test("property: the saved copy stays inside the catalog and reading only covers what was found", (t) => {
  forAll(t, 81, 300, (r) => {
    let s = initialState(P);
    for (let i = 0; i < 80; i++) {
      s = reduce(s, anyAction(r), CATALOG, P);
      for (const [entry, own] of Object.entries(s.entries)) {
        assert.ok(entry in CATALOG);
        assert.deepEqual(own.found, [...new Set(own.found)].sort((a, b) => a - b));
        for (const n of own.found) assert.ok(n >= 0 && n < CATALOG[entry]);
        for (const n of own.read) assert.ok(own.found.includes(n));
      }
    }
  });
});

test("property: a piece found twice never makes a read entry new again", (t) => {
  forAll(t, 82, 300, (r) => {
    let s = initialState(P);
    for (let i = 0; i < 80; i++) {
      const action = anyAction(r);
      const before = s;
      s = reduce(s, action, CATALOG, P);
      if (s.result === "already-found" || s.result === "unknown" || s.result === "nothing-to-read") assert.deepEqual(s.entries, before.entries);
    }
  });
});

test("model-matches-code", () => {
  const states = new Set<string>(spec.model.states.map((x: { id: string }) => x.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((x: { start?: boolean }) => x.start).id;
  assert.equal(phase(initialState(P), CATALOG, "tide-bells"), start);

  const sets: Params[] = [P];
  for (const p of LISTED) sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let round = 0; round < 40; round++) {
      const r = seeded(k * 1000 + round);
      let s = initialState(params);
      for (let i = 0; i < 80; i++) {
        const before = Object.keys(CATALOG).map((e) => phase(s, CATALOG, e));
        s = reduce(s, anyAction(r), CATALOG, params);
        Object.keys(CATALOG).forEach((e, j) => {
          const after = phase(s, CATALOG, e);
          seenStates.add(after);
          seenMoves.add(`${before[j]}>${after}`);
        });
      }
    }
  });
  for (const move of seenMoves) assert.ok(listed.has(move), `the code does ${move}, the model does not list it`);
  for (const move of listed) assert.ok(seenMoves.has(move), `the model lists ${move}, the code never does it`);
  for (const id of states) assert.ok(seenStates.has(id), `state ${id} never happens`);
  for (const id of seenStates) assert.ok(states.has(id), `state ${id} is not in the model`);
});
