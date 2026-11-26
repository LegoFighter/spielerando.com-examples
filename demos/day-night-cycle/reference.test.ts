import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Entry, type Params, type State, initialState, lightAt, phase, phaseAt, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const tick = (dt: number): Action => ({ type: "tick", dt });
const sleep: Action = { type: "sleep" };
const pause: Action = { type: "pause" };
const resume: Action = { type: "resume" };
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);
const at = (hour: number) => initialState(P, hour);
/** Seconds that move the clock by this many hours at the default day length: 600 s / 24 h = 25 s per hour. */
const hours = (h: number) => tick(h * 25);
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);

test("the-clock-follows-real-time", () => {
  const s = run(at(8), tick(25));
  near(s.time, 9);
  assert.equal(s.day, 0);
});

test("midnight-wraps-the-clock-and-counts-a-day", () => {
  const s = run(at(23.5), hours(1));
  near(s.time, 0.5);
  assert.equal(s.day, 1);
});

test("the-parts-of-the-day-follow-the-hour", () => {
  assert.equal(phaseAt(3, P), "night");
  assert.equal(phaseAt(6, P), "dawn");
  assert.equal(phaseAt(7.4, P), "dawn");
  assert.equal(phaseAt(7.5, P), "day");
  assert.equal(phaseAt(12, P), "day");
  assert.equal(phaseAt(18.5, P), "dusk");
  assert.equal(phaseAt(20, P), "night");
  assert.equal(phaseAt(23.9, P), "night");
});

test("light-is-dark-at-night-and-full-at-noon", () => {
  assert.equal(lightAt(2, P), 0);
  assert.equal(lightAt(12, P), 1);
  assert.equal(lightAt(21, P), 0);
});

test("light-rises-smoothly-through-dawn", () => {
  let last = lightAt(6, P);
  assert.equal(last, 0);
  for (let h = 6.01; h <= 7.5; h += 0.01) {
    const now = lightAt(h, P);
    assert.ok(now >= last && now - last < 0.03, `jump at ${h}`);
    last = now;
  }
  near(lightAt(6.75, P), 0.5, 1e-9);
  near(lightAt(19.25, P), 0.5, 1e-9);
});

test("an-event-fires-once-when-the-clock-passes-its-hour", () => {
  let s = run(at(7.5), hours(0.4));
  assert.deepEqual(s.fired, []);
  s = run(s, hours(0.2));
  assert.deepEqual(s.fired, ["market-opens"]);
  s = run(s, hours(0.2));
  assert.deepEqual(s.fired, []);
});

test("a-big-step-fires-every-event-it-passes-in-order", () => {
  const s = run(at(7), hours(18));
  assert.deepEqual(s.fired, ["market-opens", "lamps-light", "watch-changes"]);
  near(s.time, 1);
  assert.equal(s.day, 1);
});

test("pausing-stops-the-clock-and-the-events", () => {
  let s = run(at(7.9), pause);
  s = run(s, hours(5));
  near(s.time, 7.9);
  assert.deepEqual(s.fired, []);
  assert.equal(s.outcome, "ignored");
  s = run(s, resume, hours(0.2));
  assert.deepEqual(s.fired, ["market-opens"]);
});

test("sleeping-at-night-jumps-to-sunrise-and-counts-the-midnight", () => {
  const s = run(at(22), sleep);
  assert.equal(s.time, 6);
  assert.equal(s.day, 1);
  assert.equal(phase(s), "dawn");
  assert.deepEqual(s.fired, ["watch-changes"]);
});

test("sleeping-after-midnight-does-not-count-another-day", () => {
  const s = run(at(3), sleep);
  assert.equal(s.time, 6);
  assert.equal(s.day, 0);
  assert.deepEqual(s.fired, []);
});

test("sleeping-by-day-is-refused", () => {
  const s = run(at(12), sleep);
  assert.equal(s.outcome, "refused");
  assert.equal(s.time, 12);
});

test("day-length-sets-the-speed", () => {
  const fast = { ...P, dayLength: 60 };
  near(reduce(initialState(fast, 8), tick(2.5), fast).time, 9);
  const slow = { ...P, dayLength: 3600 };
  near(reduce(initialState(slow, 8), tick(150), slow).time, 9);
});

test("edge-a-long-stall-moves-the-clock-by-one-day-at-most", () => {
  const s = run(at(8), tick(1e9));
  near(s.time, 8);
  assert.equal(s.day, 1);
  assert.deepEqual(s.fired, ["lamps-light", "watch-changes", "market-opens"]);
});

test("edge-the-twilights-shrink-when-the-day-is-short", () => {
  const short = { ...P, sunrise: 8, sunset: 10, twilight: 4 };
  assert.equal(phaseAt(8.5, short), "dawn");
  assert.equal(phaseAt(9.5, short), "dusk");
  assert.equal(lightAt(9, short), 1);
  assert.equal(lightAt(7, short), 0);
});

test("edge-landing-exactly-on-an-hour-fires-it", () => {
  const s = run(at(7.5), tick(12.5));
  near(s.time, 8);
  assert.deepEqual(s.fired, ["market-opens"]);
});

test("edge-an-event-on-the-starting-hour-waits-for-tomorrow", () => {
  let s = initialState(P, 8, [{ id: "market-opens", hour: 8 }]);
  s = run(s, hours(0.5));
  assert.deepEqual(s.fired, []);
  s = run(s, hours(23.5));
  assert.deepEqual(s.fired, ["market-opens"]);
});

test("edge-a-bad-step-does-not-move-the-clock", () => {
  const s = at(8);
  assert.equal(reduce(s, tick(-5), P).time, 8);
  assert.equal(reduce(s, tick(Number.NaN), P).time, 8);
  assert.equal(reduce(s, tick(Number.POSITIVE_INFINITY), P).time, 8);
});

test("edge-an-hour-outside-the-day-wraps-and-a-broken-one-is-dropped", () => {
  const odd: Entry[] = [{ id: "a", hour: 24 }, { id: "b", hour: -1 }, { id: "c", hour: Number.NaN }];
  const s = initialState(P, 8, odd);
  assert.deepEqual(s.schedule, [{ id: "a", hour: 0 }, { id: "b", hour: 23 }]);
});

test("edge-sleeping-with-the-clock-paused-is-refused", () => {
  const s = run(at(22), pause, sleep);
  assert.equal(s.outcome, "refused");
  assert.equal(s.time, 22);
});

test("edge-two-events-on-the-same-hour-both-fire", () => {
  const twin = initialState(P, 7, [{ id: "x", hour: 8 }, { id: "y", hour: 8 }]);
  assert.deepEqual(reduce(twin, hours(2), P).fired, ["x", "y"]);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

function anyAction(r: Rng, params: Params, maxHours: number): Action {
  const roll = r();
  if (roll < 0.8) return tick(((real(r, 0, maxHours) * params.dayLength) / 24));
  if (roll < 0.9) return sleep;
  return pick(r, [pause, resume]);
}

/** The clock as one number, so a wrap at midnight is not a drop. */
const absolute = (s: State) => s.day * 24 + s.time;

test("property: the hour, the light and the part of the day always agree", (t) => {
  forAll(t, 151, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, real(r, 0, 24));
    for (let n = 0; n < 200; n++) {
      s = reduce(s, anyAction(r, params, 5), params);
      assert.ok(s.time >= 0 && s.time < 24, `time ${s.time}`);
      assert.ok(s.light >= 0 && s.light <= 1);
      assert.equal(s.phase, phaseAt(s.time, params));
      assert.equal(s.light, lightAt(s.time, params));
      if (s.phase === "night") assert.equal(s.light, 0);
      if (s.phase === "day") assert.equal(s.light, 1);
    }
  });
});

test("property: the clock never runs backwards and never moves while paused", (t) => {
  forAll(t, 152, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, real(r, 0, 24));
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r, params, 30), params);
      assert.ok(absolute(s) >= absolute(before) - 1e-9);
      assert.ok(absolute(s) - absolute(before) <= 24 + 1e-9);
      if (before.paused) assert.equal(absolute(s), absolute(before));
    }
  });
});

test("property: every event fires exactly as often as the clock passes its hour", (t) => {
  forAll(t, 153, 300, (r) => {
    const params = anyParams(r);
    const schedule: Entry[] = [0, 1, 2, 3].map((i) => ({ id: `e${i}`, hour: real(r, 0, 24) }));
    let s = initialState(params, real(r, 0, 24), schedule);
    for (let n = 0; n < 150; n++) {
      const before = absolute(s);
      s = reduce(s, anyAction(r, params, 30), params);
      const after = absolute(s);
      for (const e of schedule) {
        const passed = Math.floor((after - e.hour) / 24) - Math.floor((before - e.hour) / 24);
        assert.equal(s.fired.filter((id) => id === e.id).length, passed, `${e.id}: ${before} to ${after}`);
      }
    }
  });
});

test("property: light moves in small steps when the clock does", (t) => {
  forAll(t, 154, 300, (r) => {
    const params = anyParams(r);
    for (let n = 0; n < 50; n++) {
      const hour = real(r, 0, 23.98);
      assert.ok(Math.abs(lightAt(hour + 0.01, params) - lightAt(hour, params)) <= 0.01 * 1.5 / 0.25 + 1e-9);
    }
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 40; episode++) {
    let s = initialState(params, real(r, 0, 24));
    seen.add(phase(s));
    for (let n = 0; n < 500; n++) {
      const before = phase(s);
      // Ordinary frames: no step is long enough to skip a whole dawn or dusk.
      s = reduce(s, anyAction(r, params, 0.2), params);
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
    const { changes, seen } = observe(params, 800 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
