import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, type State, initialState, reduce, softLocks } from "./reference.ts";

const P = DEFAULT_PARAMS;
const pickup = (key: string): Action => ({ type: "pickup", key });
const unlock = (door: string): Action => ({ type: "unlock", door });
const discard = (key: string): Action => ({ type: "discard", key });

function run(state: State, actions: Action[], params: Params = P): State {
  return actions.reduce((s, a) => reduce(s, a, params), state);
}

test("picking-up-a-key-adds-it", () => {
  const s = reduce(initialState(P), pickup("brass-key"), P);
  assert.equal(s.outcome, "ok");
  assert.deepEqual(s.keys, ["brass-key"]);
});

test("a-key-is-picked-up-once", () => {
  const s = run(initialState(P), [pickup("brass-key"), pickup("brass-key")]);
  assert.equal(s.outcome, "ignored");
  assert.equal(s.reason, "already-had");
  assert.deepEqual(s.keys, ["brass-key"]);
});

test("the-pocket-limit-refuses-and-leaves-the-key-in-the-world", () => {
  const params = { ...P, pocketSize: 2 };
  const s = run(initialState(params), [pickup("a"), pickup("b"), pickup("c")], params);
  assert.equal(s.outcome, "refused");
  assert.equal(s.reason, "pocket-full");
  assert.deepEqual(s.keys, ["a", "b"]);
  // Nothing was marked as taken, so the key can be picked up once there is room.
  assert.equal(s.used.length, 0);
});

test("unlocking-needs-the-right-key", () => {
  const wrong = run(initialState(P), [pickup("vault-key"), unlock("gate")]);
  assert.equal(wrong.outcome, "refused");
  assert.equal(wrong.reason, "missing-key");
  assert.deepEqual(wrong.opened, []);
  assert.deepEqual(wrong.keys, ["vault-key"]);
  assert.equal(reduce(initialState(P), unlock("nowhere"), P).reason, "no-such-door");
});

test("using-a-one-use-key-spends-it", () => {
  const s = run(initialState(P), [pickup("brass-key"), unlock("gate")]);
  assert.equal(s.outcome, "ok");
  assert.deepEqual(s.opened, ["gate"]);
  assert.deepEqual(s.keys, []);
  assert.deepEqual(s.used, ["brass-key"]);
});

test("a-reusable-key-stays", () => {
  const s = run(initialState(P), [pickup("vault-key"), unlock("vault")]);
  assert.deepEqual(s.opened, ["vault"]);
  assert.deepEqual(s.keys, ["vault-key"]);
  assert.deepEqual(s.used, []);
});

test("a-failed-try-spends-nothing", () => {
  const start = run(initialState(P), [pickup("brass-key")]);
  const s = reduce(start, unlock("vault"), P);
  assert.equal(s.outcome, "refused");
  assert.deepEqual(s.keys, ["brass-key"]);
  assert.deepEqual(s.used, []);
});

test("an-opened-door-stays-open", () => {
  const s = run(initialState(P), [pickup("brass-key"), unlock("gate"), unlock("gate")]);
  assert.equal(s.outcome, "ignored");
  assert.equal(s.reason, "already-open");
  assert.deepEqual(s.opened, ["gate"]);
  assert.deepEqual(s.used, ["brass-key"]);
});

test("a-key-cannot-be-dropped-or-sold", () => {
  const start = run(initialState(P), [pickup("brass-key")]);
  const s = reduce(start, discard("brass-key"), P);
  assert.equal(s.outcome, "refused");
  assert.equal(s.reason, "cannot-discard");
  assert.deepEqual(s.keys, ["brass-key"]);
  assert.equal(reduce(start, discard("rope"), P).outcome, "ignored");
});

test("a-spent-key-cannot-come-back", () => {
  const s = run(initialState(P), [pickup("brass-key"), unlock("gate"), pickup("brass-key")]);
  assert.equal(s.outcome, "ignored");
  assert.deepEqual(s.keys, []);
});

test("two-doors-sharing-a-spent-key-are-found", () => {
  const start: State = { ...initialState(P), locks: { gate: { needs: "brass-key", consumes: true }, shed: { needs: "brass-key", consumes: true } } };
  assert.deepEqual(softLocks(start), []);
  const s = run(start, [pickup("brass-key"), unlock("gate")]);
  assert.deepEqual(softLocks(s), ["shed"]);
  // The same key that is reusable leaves nothing stuck.
  const fine = run({ ...start, locks: { gate: { needs: "brass-key", consumes: false }, shed: { needs: "brass-key", consumes: false } } }, [pickup("brass-key"), unlock("gate")]);
  assert.deepEqual(softLocks(fine), []);
});

test("a-door-with-a-strange-name-is-not-a-door", () => {
  assert.equal(reduce(initialState(P), unlock("constructor"), P).reason, "no-such-door");
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max), int(r, min, 6)])]);
  return Object.fromEntries(values);
}

const KEYS = ["brass-key", "vault-key", "cellar-key", "spare-key"];
const DOORS = ["gate", "vault", "cellar", "nowhere"];

function anyAction(r: Rng): Action {
  return pick<Action>(r, [pickup(pick(r, KEYS)), unlock(pick(r, DOORS)), discard(pick(r, KEYS)), pickup(pick(r, KEYS)), unlock(pick(r, DOORS))]);
}

test("property: keys are only ever lost by a door that uses them up", (t) => {
  forAll(t, 221, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, params);
      for (const key of before.keys) {
        if (s.keys.includes(key)) continue;
        assert.equal(action.type, "unlock");
        assert.equal(s.outcome, "ok");
        assert.ok(s.used.includes(key));
        assert.ok(s.opened.length === before.opened.length + 1);
      }
    }
  });
});

test("property: no key twice, none both held and used, the pocket within its limit, and doors stay open", (t) => {
  forAll(t, 222, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      s = reduce(s, anyAction(r), params);
      assert.equal(new Set(s.keys).size, s.keys.length);
      assert.equal(new Set(s.used).size, s.used.length);
      assert.ok(s.keys.every((k) => !s.used.includes(k)));
      assert.ok(s.keys.length <= params.pocketSize);
      assert.ok(before.opened.every((d) => s.opened.includes(d)));
      if (s.outcome !== "ok") {
        assert.deepEqual(s.keys, before.keys);
        assert.deepEqual(s.opened, before.opened);
        assert.deepEqual(s.used, before.used);
      }
    }
  });
});

test("property: a door opens only for a player who holds its key", (t) => {
  forAll(t, 223, 400, (r) => {
    let s = initialState(P);
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, P);
      if (s.opened.length > before.opened.length) {
        assert.equal(action.type, "unlock");
        const door = (action as { door: string }).door;
        assert.ok(before.keys.includes(before.locks[door].needs));
      }
    }
  });
});
