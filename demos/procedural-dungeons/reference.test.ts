import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type Room, type State, distances, generate, initialState, isGood, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const center = (r: Room): [number, number] => [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)];
const impossible: Params = { ...P, minExitDistance: 100, maxAttempts: 3 };

/** Everything a good dungeon must be, whatever the settings. */
function assertSound(s: State, params: Params) {
  assert.equal(s.phase, "ready");
  const width = Math.max(5, Math.floor(params.width));
  const height = Math.max(5, Math.floor(params.height));
  assert.equal(s.grid.length, height);
  assert.ok(s.grid.every((row) => row.length === width));
  // The outer ring is wall.
  assert.ok(s.grid[0].split("").every((c) => c === "#") && s.grid[height - 1].split("").every((c) => c === "#"));
  assert.ok(s.grid.every((row) => row[0] === "#" && row[width - 1] === "#"));
  for (const r of s.rooms) assert.ok(r.x >= 1 && r.y >= 1 && r.x + r.w <= width - 1 && r.y + r.h <= height - 1, `room outside: ${JSON.stringify(r)}`);
  s.rooms.forEach((a, i) => s.rooms.forEach((b, j) => {
    if (i < j) assert.ok(!(a.x - 1 < b.x + b.w && b.x - 1 < a.x + a.w && a.y - 1 < b.y + b.h && b.y - 1 < a.y + a.h), "rooms touch");
  }));
  const dist = distances(s.grid, center(s.rooms[s.start]));
  s.grid.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === ".") assert.ok(dist[y][x] >= 0, `cell ${x},${y} cannot be reached`);
  }));
  assert.ok(s.rooms.length >= 2);
  assert.notEqual(s.start, s.exit);
}

test("the-same-seed-gives-the-same-dungeon", () => {
  assert.deepEqual(generate(7, P), generate(7, P));
  assert.deepEqual(generate(123456, P).grid, generate(123456, P).grid);
});

test("different-seeds-give-different-dungeons", () => {
  const grids = new Set<string>();
  for (let seed = 1; seed <= 20; seed++) grids.add(generate(seed, P).grid.join("/"));
  assert.ok(grids.size >= 18, `only ${grids.size} different dungeons`);
});

test("every-floor-cell-can-be-reached", () => {
  for (let seed = 1; seed <= 30; seed++) assertSound(generate(seed, P), P);
});

test("rooms-stay-inside-the-edges-and-never-touch", () => {
  for (let seed = 100; seed < 130; seed++) {
    const s = generate(seed, P);
    assertSound(s, P);
    assert.ok(s.rooms.length <= P.roomCount);
  }
});

test("the-exit-is-far-from-the-start", () => {
  let checked = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = generate(seed, P);
    if (s.fallback) continue;
    const dist = distances(s.grid, center(s.rooms[s.start]));
    const [ex, ey] = center(s.rooms[s.exit]);
    assert.ok(dist[ey][ex] >= P.minExitDistance, `exit only ${dist[ey][ex]} away`);
    checked++;
  }
  assert.ok(checked >= 20, "too many dungeons fell back to the plain one");
});

test("the-job-always-ends-even-when-the-demands-cannot-be-met", () => {
  const s = generate(5, impossible);
  assert.equal(s.phase, "ready");
  assert.equal(s.fallback, true);
  assert.equal(s.attempt, 3);
  assertSound(s, impossible);
});

test("a-failed-try-goes-on-with-the-same-random-sequence", () => {
  let s = initialState(impossible, 9);
  let first: Room[] = [];
  while (s.attempt === 1) {
    if (s.phase === "checking") first = s.rooms;
    s = step(s, impossible);
  }
  assert.equal(s.attempt, 2);
  assert.equal(s.phase, "placing");
  assert.notEqual(s.rng, s.seed);
  assert.deepEqual(s.rooms, []);
  while (s.phase !== "checking") s = step(s, impossible);
  assert.notDeepEqual(s.rooms, first);
});

test("the-plain-dungeon-is-always-a-good-one", () => {
  const a = generate(1, impossible);
  const b = generate(2, impossible);
  assert.deepEqual(a.grid, b.grid);
  assert.ok(isGood(a.rooms, a.links, { ...impossible, minExitDistance: 5 }));
  assertSound(a, impossible);
});

test("no-more-rooms-than-wished", () => {
  for (const wish of [3, 5, 12]) {
    const params = { ...P, roomCount: wish };
    for (let seed = 1; seed <= 10; seed++) assert.ok(generate(seed, params).rooms.length <= wish);
  }
});

test("a-half-made-dungeon-can-be-saved-and-continued", () => {
  let s = initialState(P, 42);
  for (let i = 0; i < 200 && s.phase !== "ready"; i++) s = step(s, P);
  const saved: State = JSON.parse(JSON.stringify(s));
  let again = saved;
  while (s.phase !== "ready") s = step(s, P);
  while (again.phase !== "ready") again = step(again, P);
  assert.deepEqual(again, s);
  assert.deepEqual(s, generate(42, P));
});

test("edge-seed-zero-a-negative-seed-and-a-broken-seed-all-work", () => {
  for (const seed of [0, -5, 2 ** 40, 3.7, Number.NaN]) assertSound(generate(seed, P), P);
  assert.deepEqual(generate(Number.NaN, P).grid, generate(0, P).grid);
});

test("edge-rooms-as-big-as-the-smallest-map-allows", () => {
  const tight = { ...P, width: 20, height: 14, maxRoomSize: 12 };
  for (let seed = 1; seed <= 10; seed++) assertSound(generate(seed, tight), tight);
});

test("edge-more-rooms-wished-than-the-map-can-hold", () => {
  const crowded = { ...P, width: 20, height: 14, roomCount: 20 };
  for (let seed = 1; seed <= 5; seed++) {
    const s = generate(seed, crowded);
    assertSound(s, crowded);
    assert.ok(s.rooms.length < 20);
  }
});

test("edge-a-ready-dungeon-does-not-change-when-stepped-again", () => {
  const s = generate(3, P);
  assert.equal(step(s, P), s);
});

test("edge-one-attempt-allowed-and-it-fails", () => {
  const once = { ...P, minExitDistance: 100, maxAttempts: 1 };
  const s = generate(11, once);
  assert.equal(s.fallback, true);
  assert.equal(s.attempt, 1);
});

test("edge-stepping-never-changes-the-state-it-was-given", () => {
  let s = initialState(P, 8);
  for (let i = 0; i < 400 && s.phase !== "ready"; i++) {
    const snapshot = JSON.stringify(s);
    const next = step(s, P);
    assert.equal(JSON.stringify(s), snapshot);
    s = next;
  }
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, Math.round(real(r, min, max)), Math.round(real(r, min, max))])]);
  return Object.fromEntries(values);
}

test("property: the job always ends with a sound dungeon, whatever the settings", (t) => {
  forAll(t, 181, 150, (r) => {
    const params = anyParams(r);
    const s = generate(int(r, 0, 4_000_000_000), params, 200_000);
    assertSound(s, params);
    assert.ok(s.attempt <= Math.max(1, params.maxAttempts));
    assert.ok(s.rooms.length <= Math.max(2, params.roomCount) || s.fallback);
  });
});

test("property: a dungeon is the plain one only when every try failed", (t) => {
  forAll(t, 182, 150, (r) => {
    const params = anyParams(r);
    const s = generate(int(r, 0, 100000), params, 200_000);
    if (s.fallback) assert.equal(s.attempt, Math.max(1, params.maxAttempts));
    else assert.ok(isGood(s.rooms, s.links, params));
  });
});

test("property: the same seed and settings always make the same dungeon", (t) => {
  forAll(t, 183, 60, (r) => {
    const params = anyParams(r);
    const seed = int(r, 0, 1_000_000);
    assert.deepEqual(generate(seed, params, 200_000), generate(seed, params, 200_000));
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 25; episode++) {
    let s = initialState(params, int(r, 0, 1_000_000));
    seen.add(phase(s));
    for (let n = 0; n < 200_000 && s.phase !== "ready"; n++) {
      const before = phase(s);
      s = step(s, params);
      const after = phase(s);
      seen.add(after);
      if (after !== before) changes.add(`${before}>${after}`);
    }
    assert.equal(s.phase, "ready");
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
    const { changes, seen } = observe(params, 1100 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
