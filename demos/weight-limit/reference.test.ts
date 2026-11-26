import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, hardLimit, initialState, phase, reduce, speedPercent, tierOf } from "./reference.ts";

const P = DEFAULT_PARAMS;
const pickup = (item: string, count: number, unit: number): Action => ({ type: "pickup", item, count, unit });
const drop = (item: string, count: number): Action => ({ type: "drop", item, count });
const carrying = (...steps: Action[]) => steps.reduce((s, a) => reduce(s, a, P), initialState(P));
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test("full-speed-up-to-the-comfortable-load", () => {
  near(speedPercent(0, P), 100);
  near(speedPercent(100, P), 100);
  assert.equal(tierOf(100, P), "light", "exactly at the comfortable load is still light");
  assert.equal(tierOf(101, P), "burdened");
});

test("speed-falls-evenly-above-it", () => {
  near(speedPercent(125, P), 65);
  near(speedPercent(110, P), 86);
  near(speedPercent(149, P), 31.4);
  near(speedPercent(150, P), 30);
});

test("minimum-speed-never-below-floor", () => {
  const buffed = carrying(pickup("ore", 28, 5));
  assert.equal(buffed.load, 140);
  const weakened = { ...P, capacity: 40 };
  near(speedPercent(buffed.load, weakened), 30);
  assert.equal(tierOf(buffed.load, weakened), "full");
  assert.equal(reduce(buffed, pickup("ore", 1, 5), weakened).outcome, "refused", "over the new limit nothing more is taken");
  assert.equal(reduce(buffed, drop("ore", 10), weakened).outcome, "ok", "but putting things down still works");
  near(speedPercent(1e9, P), 30);
});

test("pickup-takes-what-fits", () => {
  const s = carrying(pickup("ore", 24, 5), pickup("gem", 10, 7));
  assert.equal(s.load, 120 + 28, "four of ten gems fit: (150 - 120) / 7 rounded down");
  assert.equal(s.outcome, "partial");
  assert.equal(s.moved, 4);
  assert.equal(s.rejected, 6);
  assert.equal(s.items.gem.count, 4);
  assert.equal(s.tier, "burdened");
});

test("hard-limit-refuses-more", () => {
  const full = carrying(pickup("ore", 30, 5));
  assert.equal(full.load, 150);
  assert.equal(full.tier, "full");
  const s = reduce(full, pickup("gem", 1, 1), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.load, 150);
  assert.equal(s.rejected, 1);
  assert.equal(s.items.gem, undefined);
});

test("weightless-items-always-fit", () => {
  const s = reduce(carrying(pickup("ore", 30, 5)), pickup("note", 500, 0), P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.load, 150);
  assert.equal(s.items.note.count, 500);
});

test("drop-lowers-load", () => {
  const s = carrying(pickup("ore", 30, 5), drop("ore", 12));
  assert.equal(s.load, 90);
  assert.equal(s.tier, "light");
  assert.equal(s.items.ore.count, 18);
  assert.equal(carrying(pickup("ore", 3, 5), drop("ore", 3)).items.ore, undefined, "an empty entry is removed");
});

test("drop-more-than-held-refused", () => {
  const before = carrying(pickup("ore", 4, 5));
  const s = reduce(before, drop("ore", 5), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.load, 20);
  assert.equal(reduce(before, drop("gem", 1), P).outcome, "refused");
});

test("whole-numbers-only", () => {
  const before = carrying(pickup("ore", 4, 5));
  for (const a of [pickup("ore", 1.5, 5), pickup("ore", 1, 0.1), pickup("ore", 1, -2), pickup("ore", 0, 5), pickup("ore", 1, Number.NaN), drop("ore", 0.5), pickup("", 1, 1)]) {
    const s = reduce(before, a, P);
    assert.equal(s.outcome, "ignored", JSON.stringify(a));
    assert.equal(s.load, 20);
  }
});

test("edge: the same item with a different weight is ignored", () => {
  assert.equal(reduce(carrying(pickup("ore", 4, 5)), pickup("ore", 1, 6), P).outcome, "ignored");
});

test("edge: a limit equal to the capacity has no slow band", () => {
  const flat = { ...P, hardLimitPercent: 100 };
  assert.equal(tierOf(100, flat), "full");
  assert.equal(tierOf(99, flat), "light");
  near(speedPercent(100, flat), 100);
  near(speedPercent(101, flat), 30);
});

test("edge: tenths do not drift because weights are whole", () => {
  let s = initialState(P);
  for (let i = 0; i < 30; i++) s = reduce(s, pickup("feather", 1, 1), P);
  assert.equal(s.load, 30);
  assert.equal(hardLimit({ ...P, capacity: 7, hardLimitPercent: 150 }), 10, "10.5 rounds down to a whole limit");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, Math.min(max, min + 300))])])) as unknown as Params;
}

const UNITS: Record<string, number> = { feather: 0, herb: 1, ore: 5, gem: 7, anvil: 60 };
function anyAction(r: Rng, p: Params): Action {
  const item = pick(r, Object.keys(UNITS));
  const big = Math.max(2, Math.floor(p.capacity / 3));
  if (r() < 0.55) return pickup(item, int(r, 0, big), UNITS[item]);
  return drop(item, int(r, 0, big));
}

test("property: the load is always what is carried, within the hard limit, and speed never rises with weight", (t) => {
  forAll(t, 111, 400, (r) => {
    const p = anyParams(r);
    let s = initialState(p);
    for (let i = 0; i < 200; i++) {
      const next = reduce(s, anyAction(r, p), p);
      const sum = Object.values(next.items).reduce((x, c) => x + c.count * c.unit, 0);
      assert.equal(next.load, sum);
      assert.ok(next.load >= 0 && next.load <= hardLimit(p), `load ${next.load}`);
      assert.equal(next.tier, tierOf(next.load, p));
      for (const c of Object.values(next.items)) assert.ok(c.count >= 1);
      const sp = speedPercent(next.load, p);
      assert.ok(sp >= p.minSpeedPercent - 1e-9 && sp <= 100);
      if (next.load > s.load) assert.ok(speedPercent(next.load, p) <= speedPercent(s.load, p) + 1e-9);
      s = next;
    }
  });
});

/* The diagram in mechanic.json. Moves that stay in the same state are not moves, so only changes are compared. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const limit = hardLimit(params);
  const script: Action[] = [
    pickup("ore", 1, params.capacity + 1), // light to burdened, or straight to full when there is no slow band
    drop("ore", 1), // back to light
    pickup("ore", 1, limit), // light to full in one go
    drop("ore", 1),
    pickup("ore", 1, params.capacity),
    pickup("gem", 1, 1), // up to burdened
    pickup("gem", 1, Math.max(1, limit)), // burdened to full
    drop("gem", 1), // full to burdened
    drop("ore", 1), // burdened to light
  ];
  let s = initialState(params);
  const changes = new Set<string>();
  const seen = new Set([phase(s)]);
  const feed = (action: Action) => {
    const before = phase(s);
    s = reduce(s, action, params);
    const after = phase(s);
    seen.add(after);
    if (after !== before) changes.add(`${before}>${after}`);
  };
  script.forEach(feed);
  for (let n = 0; n < 3000; n++) feed(anyAction(r, params));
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
    const { changes, seen } = observe(params, 300 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
