import assert from "node:assert/strict";
import test from "node:test";
import { chance, forAll, int, real } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Params, type State, damageOfHit, initialState, step } from "./reference.ts";

const DT = 1 / 60;
const P = DEFAULT_PARAMS;
const press = { pressed: true };
const none = { pressed: false };

function run(s: State, ticks: number, input = none, params: Params = P): State {
  let next = s;
  for (let i = 0; i < ticks; i++) next = step(next, input, params, DT);
  return next;
}

const ticksOf = (seconds: number) => Math.ceil(seconds / DT);
/** Presses, then waits out the attack, ending in the link window. */
const toLink = (params: Params = P) => run(step(initialState(params), press, params, DT), ticksOf(params.attackTime), none, params);

test("press-starts-the-chain", () => {
  const s = step(initialState(P), press, P, DT);
  assert.equal(s.phase, "attack");
  assert.equal(s.chain, 1);
  assert.equal(s.hit, P.baseDamage);
});

test("press-in-the-window-links-the-next-hit", () => {
  const link = toLink();
  assert.equal(link.phase, "link");
  const s = step(link, press, P, DT);
  assert.equal(s.chain, 2);
  assert.equal(s.hit, damageOfHit(2, P));
});

test("missing-the-window-drops-the-chain", () => {
  const s = run(toLink(), ticksOf(P.linkWindow));
  assert.equal(s.phase, "idle");
  assert.equal(s.chain, 0);
});

test("press-during-an-attack-is-remembered", () => {
  let s = step(initialState(P), press, P, DT);
  s = step(s, press, P, DT);
  assert.equal(s.queued, true);
  s = run(s, ticksOf(P.attackTime));
  assert.equal(s.chain >= 2, true);
});

test("many-presses-during-an-attack-count-once", () => {
  let s = step(initialState(P), press, P, DT);
  let hits = 0;
  for (let i = 0; i < ticksOf(P.attackTime); i++) {
    s = step(s, press, P, DT);
    if (s.hit > 0) hits++;
  }
  assert.equal(s.chain, 2);
  assert.equal(hits, 1);
});

test("a-hit-lands-once-per-attack", () => {
  let s = initialState(P);
  let hits = 0;
  for (let i = 0; i < 400; i++) {
    s = step(s, press, P, DT);
    if (s.hit > 0) hits++;
    if (s.chain === P.maxChain) break;
  }
  assert.equal(hits, P.maxChain);
});

test("the-finisher-ends-the-chain", () => {
  let s = initialState(P);
  for (let i = 0; i < 400 && s.phase !== "recovery"; i++) s = step(s, press, P, DT);
  assert.equal(s.phase, "recovery");
  assert.equal(s.chain, P.maxChain);
});

test("presses-in-recovery-are-ignored", () => {
  let s = initialState(P);
  for (let i = 0; i < 400 && s.phase !== "recovery"; i++) s = step(s, press, P, DT);
  const ticks = ticksOf(P.finisherRecovery) - 1;
  for (let i = 0; i < ticks; i++) {
    s = step(s, press, P, DT);
    assert.equal(s.hit, 0);
    assert.equal(s.phase, "recovery");
  }
  s = step(s, none, P, DT);
  assert.equal(s.phase, "idle");
});

test("a-one-hit-chain-goes-straight-to-recovery", () => {
  const params = { ...P, maxChain: 1 };
  const s = run(step(initialState(params), press, params, DT), ticksOf(params.attackTime), none, params);
  assert.equal(s.phase, "recovery");
});

test("later-hits-do-more", () => {
  assert.equal(damageOfHit(1, P), 10);
  assert.ok(damageOfHit(3, P) > damageOfHit(2, P));
});

const anyParams = (r: () => number): Params => ({ maxChain: int(r, 1, 6), attackTime: real(r, 0.05, 0.5), linkWindow: real(r, 0.02, 0.5), finisherRecovery: real(r, 0.02, 0.8), baseDamage: int(r, 1, 20), damageStep: int(r, 0, 8) });

test("property: the chain rises one hit at a time, never past the limit", (t) => {
  forAll(t, 121, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 500; i++) {
      const before = s;
      s = step(s, { pressed: chance(r, 0.3) }, params, real(r, 1 / 240, 1 / 30));
      assert.ok(s.chain === 0 || s.chain === before.chain || s.chain === before.chain + 1, `${before.chain} to ${s.chain}`);
      assert.ok(s.chain >= 0 && s.chain <= params.maxChain);
    }
  });
});

test("property: hits landed always equal the chain", (t) => {
  forAll(t, 122, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < 500; i++) {
      const before = s;
      s = step(s, { pressed: chance(r, 0.3) }, params, real(r, 1 / 240, 1 / 30));
      assert.equal(s.landed, s.chain);
      assert.equal(s.hit > 0, s.chain > before.chain, "a hit without a step in the chain");
    }
  });
});

test("property: mashing the button still returns to idle", (t) => {
  forAll(t, 123, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let idleSeen = 0;
    const dt = 1 / 60;
    const limit = Math.ceil(((params.attackTime + params.linkWindow) * params.maxChain + params.finisherRecovery) / dt) + 10;
    for (let i = 0; i < limit * 3; i++) {
      s = step(s, press, params, dt);
      if (s.phase === "idle") idleSeen++;
    }
    assert.ok(idleSeen > 0);
  });
});

test("property: leaving the button alone always ends in idle", (t) => {
  forAll(t, 124, 500, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let i = 0; i < int(r, 0, 200); i++) s = step(s, { pressed: chance(r, 0.4) }, params, 1 / 60);
    for (let i = 0; i < 400; i++) s = step(s, none, params, 1 / 60);
    assert.equal(s.phase, "idle");
    assert.equal(s.chain, 0);
  });
});
