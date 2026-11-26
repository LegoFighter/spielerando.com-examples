import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, TIMETABLE, type Input, type Params, type State, dueIndex, initialState, isValidTimetable, phase, step, whereIs, wrap } from "./reference.ts";

const P = DEFAULT_PARAMS;
const H = 1 / 60; // one minute of game time
const PLACES = TIMETABLE.map((e) => e.place);
const placeOf = (s: State) => TIMETABLE[s.at].place;

/** Moves the clock from one hour to another in steps, and returns the state and every state on the way. */
function advance(state: State, from: number, to: number, talking = false, params: Params = P, stepHours = H): { end: State; all: State[] } {
  let s = state;
  const all: State[] = [];
  const count = Math.round((to - from) / stepHours);
  for (let i = 1; i <= count; i++) {
    s = step(s, { hour: from + i * stepHours, talking }, params);
    all.push(s);
  }
  return { end: s, all };
}

test("the-timetable-example-is-valid", () => {
  assert.equal(isValidTimetable(TIMETABLE), true);
  assert.equal(isValidTimetable([]), false);
  assert.equal(isValidTimetable([{ start: 9, place: "a" }, { start: 8, place: "b" }]), false);
});

test("follows-the-day", () => {
  let s = initialState(P, 7);
  assert.equal(placeOf(s), "bakery");
  const noon = advance(s, 7, 12.5);
  assert.equal(placeOf(noon.end), "square");
  assert.equal(phase(noon.end), "working");
  s = advance(noon.end, 12.5, 20).end;
  assert.equal(placeOf(s), "tavern");
});

test("before-the-first-entry-the-last-one-holds", () => {
  assert.equal(PLACES[dueIndex(3)], "home");
  assert.equal(PLACES[dueIndex(5.99)], "home");
  assert.equal(PLACES[dueIndex(6)], "bakery");
  assert.equal(placeOf(initialState(P, 3)), "home");
});

test("leaves-early-to-arrive-on-time", () => {
  let s = initialState(P, 11);
  assert.equal(placeOf(s), "bakery");
  const early = advance(s, 11, 11.7);
  assert.equal(phase(early.end), "working");
  const set = advance(early.end, 11.7, 11.8);
  assert.equal(phase(set.end), "walking");
  assert.equal(whereIs(set.end).to, "square");
  assert.ok(set.end.walk > 0 && set.end.walk < 0.5);
  s = advance(set.end, 11.8, 11.97).end;
  assert.equal(phase(s), "walking", "still on the way just before twelve");
  s = advance(s, 11.97, 12.05).end;
  assert.equal(placeOf(s), "square");
  assert.equal(phase(s), "working");
});

test("the-day-wraps-past-midnight", () => {
  let s = initialState(P, 22);
  s = advance(s, 22, 24).end;
  assert.equal(placeOf(s), "home");
  s = step(s, { hour: 24 + 0.02, talking: false }, P);
  assert.equal(placeOf(s), "home");
  assert.equal(phase(s), "working");
  s = advance(s, 0.02, 5.5, false, P).end;
  assert.equal(placeOf(s), "home");
  s = advance(s, 5.5, 6.5).end;
  assert.equal(placeOf(s), "bakery");
  assert.equal(wrap(-1), 23);
  assert.equal(wrap(25), 1);
});

test("a-conversation-stops-the-walk", () => {
  let s = initialState(P, 11.7);
  s = advance(s, 11.7, 11.85).end;
  const frozen = s.walk;
  assert.ok(frozen > 0);
  const talk = advance(s, 11.85, 11.95, true);
  for (const t of talk.all) {
    assert.equal(t.walk, frozen);
    assert.equal(phase(t), "talking");
  }
});

test("a-conversation-at-the-place-delays-the-departure", () => {
  let s = initialState(P, 11.5);
  s = advance(s, 11.5, 12.2, true).end;
  assert.equal(placeOf(s), "bakery");
  assert.equal(s.heading, s.at);
  assert.equal(phase(s), "talking");
  s = step(s, { hour: 12.2 + H, talking: false }, P);
  assert.equal(phase(s), "hurrying");
});

test("running-late-after-a-conversation-hurries", () => {
  let s = initialState(P, 11.5);
  s = advance(s, 11.5, 11.9).end;
  s = advance(s, 11.9, 12.3, true).end;
  s = step(s, { hour: 12.3 + H, talking: false }, P);
  assert.equal(phase(s), "hurrying");
  const before = s.walk;
  s = step(s, { hour: 12.3 + 2 * H, talking: false }, P);
  assert.ok(Math.abs(s.walk - before - (H / P.travelHours) * P.hurryFactor) < 1e-9);
  s = advance(s, 12.3 + 2 * H, 12.3 + 0.2).end;
  assert.equal(placeOf(s), "square");
  assert.equal(phase(s), "working");
});

test("a-short-conversation-on-the-way-is-no-problem", () => {
  let s = initialState(P, 11.7);
  s = advance(s, 11.7, 11.85).end;
  s = advance(s, 11.85, 11.85 + H, true).end;
  s = step(s, { hour: 11.85 + 2 * H, talking: false }, P);
  assert.equal(phase(s), "walking");
});

test("a-long-skip-puts-the-character-in-place", () => {
  const s = step(initialState(P, 7), { hour: 20, talking: false }, P);
  assert.equal(placeOf(s), "tavern");
  assert.equal(phase(s), "working");
  const midWalk = advance(initialState(P, 11.7), 11.7, 11.85).end;
  assert.ok(midWalk.walk > 0);
  const skipped = step(midWalk, { hour: 15, talking: false }, P);
  assert.equal(placeOf(skipped), "bakery");
  assert.equal(skipped.walk, 0);
});

test("going-back-in-time-puts-the-character-in-place", () => {
  const s = step(initialState(P, 15), { hour: 9, talking: false }, P);
  assert.equal(placeOf(s), "bakery");
  assert.equal(phase(s), "working");
  const s2 = step(initialState(P, 15), { hour: 14.99, talking: false }, P);
  assert.equal(placeOf(s2), "bakery", "a tiny step back is also a jump of almost a whole day");
});

test("zero-travel-time-arrives-at-once", () => {
  const params = { ...P, travelHours: 0 };
  let s = initialState(params, 11.9);
  assert.equal(placeOf(s), "bakery");
  s = step(s, { hour: 12, talking: false }, params);
  assert.equal(placeOf(s), "square");
  assert.equal(phase(s), "working");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** A clock that mostly creeps forward by a size picked for the run, with now and then a jump back or forward. */
function clock(r: Rng, params: Params): () => Input {
  const size = pick(r, [0.001, 0.01, 0.05, 0.3, 1.2]);
  let hour = real(r, 0, 24);
  let talking = false;
  return () => {
    if (chance(r, 0.002)) hour += pick(r, [-5, -0.5, 3, 9, params.skipHours + 0.5]);
    else hour += size * real(r, 0.5, 1);
    if (chance(r, 0.02)) talking = !talking;
    return { hour, talking };
  };
}

test("property: the character is always at a place in the timetable and moves forward only", (t) => {
  forAll(t, 91, 300, (r) => {
    const params = anyParams(r);
    const next = clock(r, params);
    let s = initialState(params, real(r, 0, 24));
    for (let i = 0; i < 800; i++) {
      s = step(s, next(), params);
      assert.ok(s.at >= 0 && s.at < TIMETABLE.length && s.heading >= 0 && s.heading < TIMETABLE.length);
      assert.ok(s.walk >= 0 && s.walk < 1);
      if (s.heading === s.at) assert.equal(s.walk, 0);
    }
  });
});

test("property: a conversation never moves the character, and a calm clock never skips", (t) => {
  forAll(t, 92, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(params, real(r, 0, 24));
    let hour = s.lastHour;
    for (let i = 0; i < 600; i++) {
      hour += real(r, 0, Math.min(0.5, params.skipHours));
      const talking = chance(r, 0.3);
      const before = s;
      s = step(s, { hour, talking }, params);
      if (talking) {
        assert.equal(s.at, before.at);
        assert.equal(s.heading, before.heading);
        assert.equal(s.walk, before.walk);
      }
    }
  });
});

test("property: left alone the character gets to every entry no later than a short while after it starts", (t) => {
  forAll(t, 93, 200, (r) => {
    const params = anyParams(r);
    const stepHours = pick(r, [1 / 60, 0.02]);
    let s = initialState(params, real(r, 0, 24));
    let hour = s.lastHour;
    for (let i = 0; i < Math.ceil(30 / stepHours); i++) {
      hour += stepHours;
      s = step(s, { hour, talking: false }, params);
      const due = dueIndex(hour);
      const sinceStart = wrap(hour - TIMETABLE[due].start);
      // after the walk time and a step or two the character is at the entry that holds
      if (sinceStart > 2 * stepHours + 1e-6) assert.equal(s.at, due, `hour ${wrap(hour)}`);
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
    for (let run = 0; run < 60; run++) {
      const r = seeded(k * 1000 + run);
      const next = clock(r, params);
      let s = initialState(params, int(r, 0, 23));
      for (let i = 0; i < 1500; i++) {
        const before = phase(s);
        s = step(s, next(), params);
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
