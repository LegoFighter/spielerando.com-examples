import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, type Target, initialState, phase, step, wrap } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 1 / 60;
const at = (id: number, x: number, y: number, visible = true): Target => ({ id, x, y, visible });
const view = (targets: Target[], over: Partial<Input> = {}): Input => ({ lockHeld: false, switchDir: 0, aim: 0, player: { x: 0, y: 0 }, targets, ...over });
const press = (targets: Target[], over: Partial<Input> = {}) => view(targets, { lockHeld: true, ...over });
const locked = (id: number, over: Partial<State> = {}): State => ({ ...initialState(), targetId: id, ...over });

/** A press, then the button let go again, so the next press counts. */
function lockOn(targets: Target[], over: Partial<Input> = {}): State {
  return step(step(initialState(), press(targets, over), P, DT), view(targets, over), P, DT);
}

test("locks-on-the-best-target-in-front", () => {
  // Target 2 is nearer, but target 1 is straight ahead.
  const s = step(initialState(), press([at(2, 4, 4), at(1, 6, 0)]), P, DT);
  assert.equal(s.targetId, 1);
  assert.equal(phase(s), "locked");
});

test("ignores-targets-outside-the-cone", () => {
  assert.equal(step(initialState(), press([at(1, 0, 5), at(2, -5, 0), at(3, 20, 0)]), P, DT).targetId, null);
  assert.equal(step(initialState(), press([at(1, 5, 5)]), P, DT).targetId, 1, "45 degrees is inside a cone of 50");
});

test("aim-counts-across-the-left-edge", () => {
  // Looking almost straight left (about 174 degrees) at a target just below that line.
  const s = step(initialState(), press([at(1, -6, -0.3)], { aim: Math.PI - 0.1 }), P, DT);
  assert.equal(s.targetId, 1);
  near(wrap(3 * Math.PI), Math.PI);
  near(wrap(-3 * Math.PI), Math.PI);
  near(wrap(-Math.PI / 2 - 2 * Math.PI), -Math.PI / 2);
});

function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
}

test("holding-the-button-locks-once", () => {
  const targets = [at(1, 6, 0)];
  let s = initialState();
  for (let i = 0; i < 30; i++) s = step(s, press(targets), P, DT);
  assert.equal(s.targetId, 1, "holding the button let go again");
});

test("pressing-again-releases", () => {
  const targets = [at(1, 6, 0)];
  let s = lockOn(targets);
  assert.equal(s.targetId, 1);
  s = step(s, press(targets), P, DT);
  assert.equal(s.targetId, null);
  assert.equal(phase(s), "free");
});

test("flick-switches-to-the-next-target-in-that-direction", () => {
  const targets = [at(1, 6, 0), at(2, 6, 3), at(3, 6, -3)];
  let s = locked(1);
  s = step(s, view(targets, { switchDir: 1 }), P, DT);
  assert.equal(s.targetId, 2, "counterclockwise goes to the target above");
  s = step(s, view(targets), P, DT);
  s = step(s, view(targets, { switchDir: -1 }), P, DT);
  assert.equal(s.targetId, 1, "back the other way");
  s = step(s, view(targets), P, DT);
  s = step(s, view(targets, { switchDir: -1 }), P, DT);
  assert.equal(s.targetId, 3);
});

test("holding-the-stick-switches-once", () => {
  const targets = [at(1, 6, 0), at(2, 6, 3), at(3, 3, 6)];
  let s = locked(1);
  for (let i = 0; i < 40; i++) s = step(s, view(targets, { switchDir: 1 }), P, DT);
  assert.equal(s.targetId, 2);
  s = step(s, view(targets), P, DT);
  s = step(s, view(targets, { switchDir: 1 }), P, DT);
  assert.equal(s.targetId, 3);
});

test("target-out-of-sight-gets-a-grace-time", () => {
  const hidden = [at(1, 6, 0, false)];
  let s = locked(1);
  for (let i = 0; i < 84; i++) s = step(s, view(hidden), P, DT);
  assert.equal(s.targetId, 1);
  assert.equal(phase(s), "losing");
  s = step(s, view([at(1, 6, 0)]), P, DT);
  assert.equal(phase(s), "locked");
  assert.equal(s.lostFor, 0, "the grace time must start over");
});

test("grace-ran-out-releases", () => {
  const hidden = [at(1, 6, 0, false)];
  let s = locked(1);
  for (let i = 0; i < 91; i++) s = step(s, view(hidden), P, DT);
  assert.equal(s.targetId, null);
  assert.equal(phase(s), "free");
});

test("a-removed-target-passes-the-lock-on-or-lets-go", () => {
  const others = [at(2, 9, 0), at(3, 4, 4)];
  const next = step(locked(1), view(others), P, DT);
  assert.equal(next.targetId, 3, "the nearest one in reach");
  const none = step(locked(1), view([]), P, DT);
  assert.equal(none.targetId, null, "it must not keep a target that is gone");
});

test("keeps-the-lock-up-to-the-break-range", () => {
  assert.equal(step(initialState(), press([at(1, 14, 0)]), P, DT).targetId, null, "too far to lock onto");
  assert.equal(phase(step(locked(1), view([at(1, 14, 0)]), P, DT)), "locked");
  assert.equal(phase(step(locked(1), view([at(1, 17, 0)]), P, DT)), "losing");
});

test("edge: A press with nothing to lock onto", () => {
  const s = step(initialState(), press([]), P, DT);
  assert.equal(s.targetId, null);
  const later = step(s, press([at(1, 6, 0)]), P, DT);
  assert.equal(later.targetId, null, "the press is over; only a new press locks");
});

test("edge: Release in the same tick the target is lost", () => {
  const s = step(locked(1, { lockWasHeld: false }), press([at(1, 40, 0)]), P, DT);
  assert.equal(s.targetId, null);
});

test("edge: Two targets in the same line", () => {
  const targets = [at(1, 5, 0), at(2, 9, 0)];
  const s = step(locked(1), view(targets, { switchDir: 1 }), P, DT);
  assert.equal(s.targetId, 2, "a target behind the first can still be reached");
});

test("edge: The only target", () => {
  const s = step(locked(1), view([at(1, 6, 0)], { switchDir: 1 }), P, DT);
  assert.equal(s.targetId, 1);
});

test("edge: Strange values", () => {
  assert.equal(step(initialState(), press([at(1, 6, 0)], { aim: Number.NaN }), P, DT).targetId, null);
  assert.equal(step(initialState(), press([at(1, Number.NaN, 0), at(2, 6, 0)]), P, DT).targetId, 2);
  assert.equal(lockOn([at(1, 0, 0)]).targetId, 1, "a target on the player has no angle but can be locked");
  const frozen = step(locked(1), view([at(1, 40, 0)]), P, Number.NaN);
  assert.equal(frozen.lostFor, 0);
});

test("edge: A break range smaller than the lock range", () => {
  const params: Params = { ...P, breakRange: 4 };
  assert.equal(phase(step(locked(1), view([at(1, 10, 0)]), params, DT)), "locked");
});

function randomWorld(r: Rng, targets: Target[]): Target[] {
  let list = targets.map((t) => (chance(r, 0.04) ? { ...t, x: real(r, -20, 20), y: real(r, -20, 20) } : chance(r, 0.03) ? { ...t, visible: !t.visible } : t));
  if (chance(r, 0.02) && list.length > 0) list = list.filter((_, i) => i !== int(r, 0, list.length - 1));
  if (chance(r, 0.02) && list.length < 5) list = [...list, at(int(r, 0, 1000), real(r, -20, 20), real(r, -20, 20), chance(r, 0.8))];
  return list;
}

function randomInput(r: Rng, previous: Input, targets: Target[]): Input {
  return {
    lockHeld: chance(r, 0.15) ? !previous.lockHeld : previous.lockHeld,
    switchDir: chance(r, 0.2) ? pick(r, [-1, 0, 0, 1] as const) : previous.switchDir,
    aim: chance(r, 0.05) ? real(r, -Math.PI, Math.PI) : previous.aim,
    player: previous.player,
    targets,
  };
}

function randomParams(r: Rng): Params {
  return { lockRange: real(r, 3, 40), breakRange: real(r, 4, 60), coneHalfAngle: real(r, 10, 90), graceTime: real(r, 0.2, 5), angleWeight: real(r, 0, 4) };
}

test("property: the lock is never a target that is not there, and only changes for a reason", (t) => {
  forAll(t, 121, 300, (r) => {
    const params = randomParams(r);
    let targets: Target[] = [at(1, real(r, -20, 20), real(r, -20, 20)), at(2, real(r, -20, 20), real(r, -20, 20))];
    let input = view(targets, { aim: real(r, -Math.PI, Math.PI) });
    let s = initialState();
    for (let i = 0; i < 400; i++) {
      targets = randomWorld(r, targets);
      input = randomInput(r, input, targets);
      const before = s;
      s = step(before, input, params, pick(r, [DT, 0.25, 1]));
      if (s.targetId !== null) assert.ok(targets.some((x) => x.id === s.targetId), "the lock holds a target that is gone");
      assert.ok(s.lostFor >= 0 && s.lostFor < params.graceTime + 1e-9);
      if (!s.losing) assert.equal(s.lostFor, 0);
      if (before.targetId !== null && s.targetId !== null && s.targetId !== before.targetId) {
        const gone = !targets.some((x) => x.id === before.targetId);
        assert.ok(gone || (input.switchDir !== 0 && before.switchReady), "the lock moved without a reason");
      }
      if (before.targetId === null && s.targetId !== null) assert.ok(input.lockHeld && !before.lockWasHeld, "locked without a press");
    }
  });
});

test("model-matches-code", () => {
  const spec = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
  const states = new Set<string>(spec.model.states.map((s: { id: string }) => s.id));
  const listed = new Set<string>(spec.model.moves.map((m: { from: string; to: string }) => `${m.from}>${m.to}`));
  const start = spec.model.states.find((s: { start?: boolean }) => s.start).id;
  assert.equal(phase(initialState()), start);

  const sets: Params[] = [P];
  for (const p of spec.spec.parameters as { name: keyof Params; min: number; max: number }[]) {
    sets.push({ ...P, [p.name]: p.min }, { ...P, [p.name]: p.max });
  }
  const seenMoves = new Set<string>();
  const seenStates = new Set<string>([start]);
  sets.forEach((params, k) => {
    for (let run = 0; run < 40; run++) {
      const r = seeded(k * 1000 + run);
      let targets: Target[] = [at(1, real(r, -12, 12), real(r, -12, 12)), at(2, real(r, -12, 12), real(r, -12, 12)), at(3, real(r, -12, 12), real(r, -12, 12))];
      let input = view(targets, { aim: real(r, -Math.PI, Math.PI) });
      let s = initialState();
      for (let i = 0; i < 600; i++) {
        targets = randomWorld(r, targets);
        input = randomInput(r, input, targets);
        const before = phase(s);
        s = step(s, input, params, pick(r, [DT, DT, 0.25, 1]));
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
