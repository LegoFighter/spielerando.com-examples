import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const input = (held: boolean, hit = 0, parryable = true): Input => ({ held, hit, parryable });

function close(actual: number, expected: number, message?: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `${actual} is not ${expected}`);
}

/** Runs frames from a list of inputs; frame 1 is the first. Returns the state after each frame. */
function run(frames: Input[], start: State = initialState(), params: Params = P): State[] {
  const out: State[] = [];
  let s = start;
  for (const f of frames) {
    s = step(s, f, params, DT);
    out.push(s);
  }
  return out;
}

/** A tap: the button is down for the first frame only. `hitAt` is the frame a blow arrives on. */
function tap(frames: number, hitAt: number, damage = 20, parryable = true): State[] {
  return run(Array.from({ length: frames }, (_, i) => input(i === 0, i + 1 === hitAt ? damage : 0, parryable)));
}

/** A hold: the button stays down for every frame. */
function hold(frames: number, hitAt: number, damage = 20): State[] {
  return run(Array.from({ length: frames }, (_, i) => input(true, i + 1 === hitAt ? damage : 0)));
}

test("parry-in-window-takes-nothing", () => {
  const s = tap(10, 5)[4];
  assert.equal(s.taken, 0);
  assert.equal(s.parried, true);
  assert.equal(s.stagger, 0.8);
  assert.equal(s.mode, "riposte");
  assert.equal(s.counter, 2);
});

test("hit-on-the-press-tick-counts", () => {
  const s = tap(3, 1)[0];
  assert.equal(s.parried, true);
  assert.equal(s.taken, 0);
});

test("window-ends-on-time", () => {
  assert.equal(tap(12, 9)[8].parried, true);
  const late = tap(12, 10)[9];
  assert.equal(late.parried, false);
  assert.equal(late.taken, 20);
  assert.equal(late.mode, "recovering");
});

test("held-button-guards-for-part", () => {
  const s = hold(14, 12)[11];
  assert.equal(s.parried, false);
  close(s.taken, 6);
  assert.equal(s.mode, "guarding");
});

test("missed-tap-costs-a-pause", () => {
  const states = run([input(true), ...Array.from({ length: 80 }, (_, i) => input(i === 11 ? true : false, i === 20 ? 20 : 0))]);
  // The tap, 9 frames of window, then the pause of 0.5 s = 30 frames.
  assert.equal(states[9].mode, "recovering");
  // A press at frame 13 during the pause does nothing, and a blow at frame 22 hits in full.
  assert.notEqual(states[12].mode, "parrying");
  assert.equal(states[21].taken, 20);
  assert.equal(states[21].parried, false);
  // Ready again 0.5 s after the window ended.
  const readyAt = states.findIndex((s, i) => i > 9 && s.mode === "ready");
  assert.equal(readyAt, 8 + 30);
});

test("held-from-before-opens-no-window", () => {
  const states = run([input(true, 20), input(true), input(true, 20)], initialState(true));
  assert.equal(states[0].taken, 20);
  assert.equal(states[0].mode, "ready");
  assert.equal(states[2].taken, 20);
  // Letting go and pressing again does open one.
  const again = run([input(false), input(true, 20)], initialState(true));
  assert.equal(again[1].parried, true);
});

test("counter-chance-boosts-the-next-blow", () => {
  const states = tap(60, 1);
  assert.equal(states[0].counter, 2);
  assert.equal(states[46].counter, 2);
  // 0.8 s = 48 frames, counted from the parry frame.
  assert.equal(states[47].counter, 1);
  assert.equal(states[47].mode, "ready");
});

test("unparryable-blow-is-guarded-not-parried", () => {
  const states = run([input(true, 20, false), input(false, 0), input(false, 20, true)]);
  close(states[0].taken, 6);
  assert.equal(states[0].parried, false);
  assert.equal(states[0].mode, "parrying");
  assert.equal(states[2].parried, true);
  assert.equal(states[2].taken, 0);
});

test("blow-without-damage-changes-nothing", () => {
  for (const hit of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const states = run([input(true, hit), input(false)]);
    assert.equal(states[0].parried, false, `blow ${hit}`);
    assert.equal(states[0].taken, 0);
    assert.equal(states[0].mode, "parrying");
  }
  // A real blow right after still parries.
  assert.equal(run([input(true, 0), input(false, 20)])[1].parried, true);
});

test("one-parry-answers-one-blow", () => {
  const states = run([input(true, 20), input(false, 20), input(false, 20)]);
  assert.equal(states[0].parried, true);
  assert.equal(states[1].taken, 20);
  assert.equal(states[1].parried, false);
  assert.equal(states[2].taken, 20);
});

test("letting-go-of-the-guard-costs-a-pause", () => {
  const states = run([...Array.from({ length: 12 }, () => input(true)), input(false), input(true), ...Array.from({ length: 20 }, () => input(true))]);
  assert.equal(states[11].mode, "guarding");
  assert.equal(states[12].mode, "recovering");
  assert.notEqual(states[13].mode, "parrying");
  // 0.2 s = 12 frames of pause; a blow in the middle of it hits in full, and then the player is ready.
  assert.equal(run([...Array.from({ length: 12 }, () => input(true)), input(false), input(false, 20)])[13].taken, 20);
  const readyAt = states.findIndex((s, i) => i > 12 && s.mode === "ready");
  assert.equal(readyAt, 12 + 12);
});

test("edge: a long frame ends the window at once, and a blow on the press frame still counts", () => {
  // A blow on the press frame is parried however long that frame is; the window then ends within it.
  let s = step(initialState(), input(false), P, 1);
  assert.equal(s.mode, "ready");
  s = step(initialState(), input(true), P, 1);
  assert.equal(s.mode, "guarding");
  s = step(initialState(), input(true, 20), P, 1);
  assert.equal(s.parried, true);
});

test("edge: a press during the counter chance changes nothing", () => {
  const states = run([input(true, 20), input(false), input(true), input(false), input(true, 20)]);
  assert.equal(states[2].mode, "riposte");
  assert.equal(states[4].taken, 20);
});

test("edge: no guard share lets nothing through", () => {
  const p = { ...P, guardShare: 0 };
  const states = run(Array.from({ length: 14 }, (_, i) => input(true, i === 11 ? 50 : 0)), initialState(), p);
  assert.equal(states[11].taken, 0);
  assert.equal(states[11].parried, false);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: () => number): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), real(r, min, max)])]);
  return Object.fromEntries(values);
}

/** A button that is held and let go in runs, with blows now and then, some that cannot be parried or do nothing. */
function anyInputs(r: () => number, count: number): Input[] {
  let down = chance(r, 0.3);
  return Array.from({ length: count }, () => {
    if (chance(r, 0.12)) down = !down;
    const hit = chance(r, 0.08) ? pick(r, [real(r, 1, 50), 0, -3, Number.NaN]) : 0;
    return input(down, hit, chance(r, 0.8));
  });
}

test("property: never more than the blow, never less than nothing", (t) => {
  forAll(t, 111, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(chance(r, 0.3));
    for (const f of anyInputs(r, 400)) {
      s = step(s, f, params, pick(r, [DT, real(r, 0.001, 0.4)]));
      const blow = Number.isFinite(f.hit) && f.hit > 0 ? f.hit : 0;
      assert.ok(s.taken >= 0 && s.taken <= blow + 1e-9, `took ${s.taken} of ${blow}`);
    }
  });
});

test("property: a parry needs a window from a new press, and one blow only", (t) => {
  forAll(t, 112, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(chance(r, 0.3));
    for (const f of anyInputs(r, 400)) {
      const before = s;
      s = step(s, f, params, DT);
      if (s.parried) {
        assert.ok(f.parryable && f.hit > 0 && s.taken === 0);
        const opened = before.mode === "parrying" || (before.mode === "ready" && f.held && !before.held);
        assert.ok(opened, "parried without a window");
        assert.equal(s.mode, "riposte");
        assert.equal(s.stagger, params.staggerTime);
      } else assert.equal(s.stagger, 0);
      if (before.mode === "riposte" && s.mode === "riposte") assert.equal(s.parried, false);
      if (before.mode !== "ready" && s.mode === "parrying") assert.equal(before.mode, "parrying");
    }
  });
});

test("property: every mode ends, and the defender is ready again soon after letting go", (t) => {
  forAll(t, 113, 300, (r) => {
    const params = anyParams(r);
    let s = initialState(chance(r, 0.5));
    for (const f of anyInputs(r, 100)) s = step(s, f, params, DT);
    const longest = Math.ceil((params.parryWindow + Math.max(params.whiffRecovery, params.lowerTime, params.riposteTime)) / DT) + 3;
    // Nothing is pressed any more; blows keep coming.
    for (let i = 0; i < longest && s.mode !== "ready"; i++) s = step(s, input(false, pick(r, [0, 10])), params, DT);
    assert.equal(s.mode, "ready", "never back to ready");
    assert.equal(s.counter, 1);
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState();
  visited.add(phase(s));
  for (const f of anyInputs(r, ticks)) {
    const before = phase(s);
    s = step(s, f, params, DT);
    const after = phase(s);
    visited.add(after);
    if (after !== before) moves.add(`${before}>${after}`);
  }
}

test("model-matches-code", () => {
  const variants: Params[] = [P];
  for (const p of LISTED) for (const v of [p.min, p.max]) variants.push({ ...P, [p.name]: v });
  const moves = new Set<string>();
  const visited = new Set<string>();
  variants.forEach((params, n) => {
    const here = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 4000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
