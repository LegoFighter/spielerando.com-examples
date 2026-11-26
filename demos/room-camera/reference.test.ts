import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, axisRoom, initialState, phase, roomCentre, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const at = (targetX: number, targetY: number): Input => ({ targetX, targetY });

function hold(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  let next = s;
  for (let i = 0; i < ticks; i++) next = step(next, input, params, dt);
  return next;
}

/** Runs until the mode is settled again. Returns the state and the ticks it took. */
function untilSettled(s: State, input: Input, params: Params = P): { s: State; ticks: number } {
  let next = s;
  let ticks = 0;
  do {
    next = step(next, input, params, DT);
    ticks++;
  } while (next.mode !== "settled" && ticks < 1000);
  return { s: next, ticks };
}

test("inside-a-room-the-camera-stays", () => {
  let s = initialState(P, 5, 4);
  assert.equal(s.x, 8);
  assert.equal(s.y, 4.5);
  for (let tick = 0; tick < 180; tick++) {
    s = step(s, at(1 + (tick % 14), 1 + (tick % 7)), P, DT);
    assert.equal(s.mode, "settled");
    assert.equal(s.x, 8);
    assert.equal(s.y, 4.5);
  }
});

test("crossing-into-the-next-room-starts-a-slide", () => {
  const s = step(initialState(P, 5, 4), at(16.5, 4), P, DT);
  assert.equal(s.mode, "sliding");
  assert.equal(s.col, 1);
  assert.equal(s.row, 0);
  assert.equal(s.x, 8);
});

test("a-slide-takes-the-set-time", () => {
  let s = step(initialState(P, 5, 4), at(16.5, 4), P, DT);
  s = hold(s, at(16.5, 4), 15);
  assert.equal(s.mode, "sliding");
  assert.ok(Math.abs(s.x - 16) < 0.2, `halfway the camera is at ${s.x}`);
  const done = untilSettled(s, at(16.5, 4));
  assert.ok(done.ticks >= 14 && done.ticks <= 16, `took ${done.ticks} more ticks`);
});

test("the-camera-ends-exactly-on-the-room", () => {
  const start = step(initialState(P, 5, 4), at(16.5, 4), P, DT);
  const { s } = untilSettled(start, at(16.5, 4));
  assert.equal(s.x, 24);
  assert.equal(s.y, 4.5);
});

test("hovering-on-the-border-does-not-flicker", () => {
  let s = initialState(P, 5, 4);
  for (let tick = 0; tick < 180; tick++) {
    s = step(s, at(tick % 2 ? 15.7 : 16.3, 4), P, DT);
    assert.equal(s.mode, "settled");
    assert.equal(s.col, 0);
  }
  const { s: inNext } = untilSettled(step(s, at(16.5, 4), P, DT), at(16.5, 4));
  assert.equal(inNext.col, 1);
  let back = inNext;
  for (let tick = 0; tick < 180; tick++) {
    back = step(back, at(tick % 2 ? 15.7 : 16.3, 4), P, DT);
    assert.equal(back.mode, "settled");
    assert.equal(back.col, 1);
  }
});

test("negative-coordinates-have-rooms-too", () => {
  const s = initialState(P, -1, 2);
  assert.equal(s.col, -1);
  assert.equal(s.row, 0);
  assert.equal(s.x, -8);
  assert.equal(axisRoom(-0.5, 16, 0, 0.4), -1);
  const slid = untilSettled(step(s, at(0.5, 2), P, DT), at(0.5, 2)).s;
  assert.equal(slid.col, 0);
  assert.equal(slid.x, 8);
  assert.equal(initialState(P, -0.001, -0.001).col, -1);
});

test("a-far-jump-cuts-instead-of-sliding", () => {
  let s = step(initialState(P, 5, 4), at(100, 4), P, DT);
  assert.equal(s.mode, "cutting");
  const seen = new Set<string>();
  let peak = 0;
  for (let tick = 0; tick < 40 && s.mode === "cutting"; tick++) {
    s = step(s, at(100, 4), P, DT);
    seen.add(s.mode);
    peak = Math.max(peak, s.cover);
    assert.ok(s.x === 8 || s.x === roomCentre(6, 0, P).x, "the camera moved in between");
  }
  assert.ok(!seen.has("sliding"));
  assert.ok(peak > 0.9, `the screen only got ${peak} black`);
  assert.equal(s.mode, "settled");
  assert.equal(s.col, 6);
  assert.equal(s.x, 104);
  assert.equal(s.cover, 0);
});

test("the-diagonal-corner-slides-once", () => {
  const start = initialState(P, 15, 8);
  let s = step(start, at(17, 10), P, DT);
  assert.equal(s.mode, "sliding");
  assert.equal(s.col, 1);
  assert.equal(s.row, 1);
  let slides = 0;
  for (let tick = 0; tick < 120; tick++) {
    const before = s.mode;
    s = step(s, at(17, 10), P, DT);
    if (before === "settled" && s.mode === "sliding") slides++;
  }
  assert.equal(slides, 0);
  assert.equal(s.x, 24);
  assert.equal(s.y, 13.5);
});

test("a-long-time-step-does-not-overshoot", () => {
  let s = step(initialState(P, 5, 4), at(16.5, 4), P, DT);
  s = step(s, at(16.5, 4), P, 2);
  assert.equal(s.mode, "settled");
  assert.equal(s.x, 24);
});

test("running-through-rooms-slides-from-room-to-room", () => {
  let s = initialState(P, 1, 4);
  let x = 1;
  let slides = 0;
  for (let tick = 0; tick < 60 * 4; tick++) {
    x += 20 * DT;
    const before = s.mode;
    s = step(s, at(x, 4), P, DT);
    assert.notEqual(s.mode, "cutting");
    if (before !== "sliding" && s.mode === "sliding") slides++;
  }
  assert.ok(slides >= 3, `${slides} slides`);
  s = hold(s, at(x, 4), 120);
  assert.equal(s.mode, "settled");
  assert.equal(s.col, Math.floor(x / P.roomWidth));
});

test("edge: a cut that starts during a slide still ends in the right room", () => {
  let s = step(initialState(P, 5, 4), at(16.5, 4), P, DT);
  s = hold(s, at(16.5, 4), 5);
  s = step(s, at(-60, 20), P, DT);
  assert.equal(s.mode, "cutting");
  s = hold(s, at(-60, 20), 40);
  assert.equal(s.mode, "settled");
  assert.equal(s.col, -4);
  assert.equal(s.row, 2);
  assert.equal(s.x, roomCentre(-4, 2, P).x);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** A target that wanders about, runs on for a while, and now and then appears somewhere else. */
function wanderer(r: Rng, params: Params): () => Input {
  let x = real(r, -20, 20);
  let y = real(r, -10, 10);
  let vx = 0;
  let vy = 0;
  let left = 0;
  return () => {
    if (left-- <= 0) {
      left = 5 + Math.floor(r() * 120);
      vx = pick(r, [0, 0, 6, -6, 20, -20, real(r, -30, 30)]);
      vy = pick(r, [0, 0, 4, -4, real(r, -15, 15)]);
    }
    x += vx * DT;
    y += vy * DT;
    if (chance(r, 0.012)) {
      x += pick(r, [-1, 1]) * params.roomWidth * pick(r, [1, 2, 3, 5]);
      y += pick(r, [-1, 0, 1]) * params.roomHeight * pick(r, [1, 3]);
    }
    return at(x, y);
  };
}

test("property: a settled camera sits on a room, the screen goes from clear to black and back, and slides stay between their ends", (t) => {
  forAll(t, 111, 300, (r) => {
    const params = anyParams(r);
    const next = wanderer(r, params);
    let s = initialState(params, 0, 0);
    for (let tick = 0; tick < 500; tick++) {
      s = step(s, next(), params, real(r, 1 / 240, 1 / 15));
      assert.ok(s.cover >= 0 && s.cover <= 1);
      assert.ok(Number.isFinite(s.x + s.y));
      if (s.mode === "settled") {
        const centre = roomCentre(s.col, s.row, params);
        assert.equal(s.x, centre.x);
        assert.equal(s.y, centre.y);
      }
      if (s.mode === "sliding") {
        const goal = roomCentre(s.col, s.row, params);
        assert.ok(s.x >= Math.min(s.fromX, goal.x) - 1e-9 && s.x <= Math.max(s.fromX, goal.x) + 1e-9);
        assert.ok(s.y >= Math.min(s.fromY, goal.y) - 1e-9 && s.y <= Math.max(s.fromY, goal.y) + 1e-9);
      }
    }
  });
});

test("property: the camera changes room only when the target is a margin outside the old one", (t) => {
  forAll(t, 112, 300, (r) => {
    const params = anyParams(r);
    const next = wanderer(r, params);
    let s = initialState(params, 0, 0);
    for (let tick = 0; tick < 500; tick++) {
      const input = next();
      const before = s;
      s = step(s, input, params, DT);
      if (before.mode === "settled" && s.mode === "sliding") {
        const outsideX = input.targetX < before.col * params.roomWidth - params.margin || input.targetX >= (before.col + 1) * params.roomWidth + params.margin;
        const outsideY = input.targetY < before.row * params.roomHeight - params.margin || input.targetY >= (before.row + 1) * params.roomHeight + params.margin;
        assert.ok(outsideX || outsideY);
      }
    }
  });
});

test("model-matches-code", () => {
  const { model } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const listed = new Set<string>(model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const states = new Set<string>(model.states.map((s: { id: string }) => s.id));
  const start = model.states.find((s: { start?: boolean }) => s.start).id;
  const sets: Params[] = [P, ...LISTED.flatMap(({ name, min, max }) => [{ ...P, [name]: min }, { ...P, [name]: max }])];
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>();
  for (const [index, params] of sets.entries()) {
    for (let runNumber = 0; runNumber < 12; runNumber++) {
      const r = seeded(9000 + index * 100 + runNumber);
      const next = wanderer(r, params);
      let s = initialState(params, 0, 0);
      let before = phase(s);
      assert.equal(before, start);
      seenStates.add(before);
      for (let tick = 0; tick < 800; tick++) {
        s = step(s, next(), params, DT);
        const after = phase(s);
        assert.ok(states.has(after), `the code reached "${after}", which the model does not list`);
        seenStates.add(after);
        if (after !== before) {
          const key = `${before}>${after}`;
          assert.ok(listed.has(key), `the code moved ${key}, which the model does not list`);
          seenMoves.add(key);
        }
        before = after;
      }
    }
  }
  for (const id of states) assert.ok(seenStates.has(id), `the code never reached "${id}"`);
  for (const key of listed) assert.ok(seenMoves.has(key), `the code never made the move ${key}`);
});
