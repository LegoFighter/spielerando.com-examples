import assert from "node:assert/strict";
import test from "node:test";
import { forAll, int, pick, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Item, SLOTS, type SlotName, type State, allItems, initialState, reduce, totalPower } from "./reference.ts";

const P = DEFAULT_PARAMS;
const helm = (id: string, power = 2): Item => ({ id, kind: "head", power });
const sword = (id: string, power = 5): Item => ({ id, kind: "weapon", power });
const greatsword = (id: string, power = 9): Item => ({ id, kind: "weapon", twoHanded: true, power });
const shield = (id: string, power = 3): Item => ({ id, kind: "shield", power });
const ring = (id: string, power = 1): Item => ({ id, kind: "ring", power });

/** A character with the given bag contents from the front and the given things worn. */
function make(bag: Item[], worn: Partial<Record<SlotName, Item>> = {}, bagSlots = P.bagSlots): State {
  const s = initialState({ ...P, bagSlots });
  bag.forEach((item, i) => (s.bag[i] = item));
  for (const [name, item] of Object.entries(worn)) s.equipped[name as SlotName] = item;
  return s;
}
const ids = (s: State) => allItems(s).map((x) => x.id).sort();

test("equip-swaps-old-item-to-bag", () => {
  const s = reduce(make([helm("iron", 4)], { head: helm("cap", 1) }), { type: "equip", from: 0 }, P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.equipped.head?.id, "iron");
  assert.equal(s.bag[0]?.id, "cap", "the old helmet takes the place the new one left");
});

test("wrong-kind-refused", () => {
  const before = make([helm("iron")]);
  const s = reduce(before, { type: "equip", from: 0, slot: "body" }, P);
  assert.equal(s.outcome, "wrong-slot");
  assert.deepEqual(s.bag, before.bag);
  assert.deepEqual(s.equipped, before.equipped);
});

test("two-handed-clears-the-off-hand", () => {
  const s = reduce(make([greatsword("big")], { mainHand: sword("s"), offHand: shield("sh") }), { type: "equip", from: 0 }, P);
  assert.equal(s.outcome, "ok");
  assert.equal(s.equipped.mainHand?.id, "big");
  assert.equal(s.equipped.offHand, null);
  assert.deepEqual(s.bag.slice(0, 2).map((x) => x?.id), ["s", "sh"]);
});

test("shield-displaces-two-handed", () => {
  const s = reduce(make([shield("sh")], { mainHand: greatsword("big") }), { type: "equip", from: 0 }, P);
  assert.equal(s.equipped.offHand?.id, "sh");
  assert.equal(s.equipped.mainHand, null);
  assert.equal(s.bag[0]?.id, "big");
});

test("full-bag-blocks-swap-that-needs-room", () => {
  const full = make([greatsword("big"), helm("h1"), helm("h2")], { mainHand: sword("s"), offHand: shield("sh") }, 3);
  const s = reduce(full, { type: "equip", from: 0 }, P);
  assert.equal(s.outcome, "bag-full");
  assert.deepEqual(s.bag, full.bag);
  assert.deepEqual(s.equipped, full.equipped);
  assert.deepEqual(ids(s), ids(full), "nothing was lost");
  const plain = reduce(make([helm("iron"), helm("h1"), helm("h2")], { head: helm("cap") }, 3), { type: "equip", from: 0 }, P);
  assert.equal(plain.outcome, "ok", "a plain one-for-one swap needs no spare room");
});

test("unequip-needs-a-free-bag-slot", () => {
  const full = make([helm("a"), helm("b")], { body: { id: "mail", kind: "body", power: 6 } }, 2);
  const s = reduce(full, { type: "unequip", slot: "body" }, P);
  assert.equal(s.outcome, "bag-full");
  assert.equal(s.equipped.body?.id, "mail");
  const ok = reduce(make([], { body: { id: "mail", kind: "body", power: 6 } }), { type: "unequip", slot: "body" }, P);
  assert.equal(ok.equipped.body, null);
  assert.equal(ok.bag[0]?.id, "mail");
});

test("ring-goes-to-free-ring-slot", () => {
  let s = make([ring("r1"), ring("r2"), ring("r3")]);
  s = reduce(s, { type: "equip", from: 0 }, P);
  assert.equal(s.equipped.ringLeft?.id, "r1");
  s = reduce(s, { type: "equip", from: 1 }, P);
  assert.equal(s.equipped.ringRight?.id, "r2");
  s = reduce(s, { type: "equip", from: 2 }, P);
  assert.equal(s.equipped.ringLeft?.id, "r3", "both full: the left ring is replaced");
  assert.equal(s.equipped.ringRight?.id, "r2");
  assert.equal(s.bag[2]?.id, "r1");
});

test("total-power-adds-equipped", () => {
  const s = make([sword("spare", 50)], { head: helm("h", 2), mainHand: sword("s", 5), offHand: shield("sh", 3) });
  assert.equal(totalPower(s), 10, "the spare in the bag does not count");
  assert.equal(totalPower(reduce(s, { type: "unequip", slot: "offHand" }, P)), 7);
});

test("empty-or-bad-index-ignored", () => {
  const before = make([helm("a")]);
  for (const from of [1, -1, 99, 0.5, Number.NaN]) assert.equal(reduce(before, { type: "equip", from }, P).outcome, "ignored", `from ${from}`);
  assert.equal(reduce(before, { type: "unequip", slot: "head" }, P).outcome, "ignored");
  assert.equal(reduce(before, { type: "unequip", slot: "tail" as SlotName }, P).outcome, "ignored");
});

test("edge: choosing a slot of the right kind works, a slot of the wrong kind never moves anything", () => {
  const s = reduce(make([ring("r1")]), { type: "equip", from: 0, slot: "ringRight" }, P);
  assert.equal(s.equipped.ringRight?.id, "r1");
  assert.equal(s.equipped.ringLeft, null);
});

test("edge: a one-handed weapon next to a shield keeps the shield", () => {
  const s = reduce(make([sword("new")], { mainHand: sword("old"), offHand: shield("sh") }), { type: "equip", from: 0 }, P);
  assert.equal(s.equipped.offHand?.id, "sh");
  assert.equal(s.bag[0]?.id, "old");
});

test("edge: an item of an unknown kind is ignored, not crashed on", () => {
  const odd = make([{ id: "x", kind: "cloak" as Item["kind"], power: 1 }]);
  assert.equal(reduce(odd, { type: "equip", from: 0 }, P).outcome, "ignored");
});

function anyAction(r: Rng, p: { bagSlots: number }): Action {
  if (r() < 0.7) return { type: "equip", from: int(r, -1, p.bagSlots), slot: pick<SlotName | undefined>(r, [undefined, undefined, ...SLOTS]) };
  return { type: "unequip", slot: pick(r, SLOTS) };
}

test("property: items are never lost, copied or put in the wrong place", (t) => {
  forAll(t, 81, 400, (r) => {
    const p = { bagSlots: pick(r, [1, 2, 3, 10, 100]) };
    let s = initialState(p);
    const pool = [helm("h1"), helm("h2"), sword("w1"), sword("w2"), greatsword("g1"), greatsword("g2"), shield("s1"), shield("s2"), ring("r1"), ring("r2"), ring("r3"), { id: "b1", kind: "body", power: 6 } as Item];
    pool.slice(0, p.bagSlots).forEach((item, i) => (s.bag[i] = item));
    const before = ids(s);
    for (let i = 0; i < 200; i++) {
      const a = anyAction(r, p);
      const next = reduce(s, a, p);
      assert.deepEqual(ids(next), before);
      assert.equal(next.bag.length, p.bagSlots);
      assert.equal(next.equipped.head === null || next.equipped.head.kind === "head", true);
      assert.ok(next.equipped.mainHand === null || next.equipped.mainHand.kind === "weapon");
      assert.ok(next.equipped.offHand === null || next.equipped.offHand.kind === "shield");
      assert.ok(!(next.equipped.mainHand?.twoHanded && next.equipped.offHand), "a two-handed weapon never shares the hands");
      for (const n of ["ringLeft", "ringRight"] as const) assert.ok(next.equipped[n] === null || next.equipped[n]?.kind === "ring");
      if (next.outcome !== "ok") {
        assert.deepEqual(next.bag, s.bag);
        assert.deepEqual(next.equipped, s.equipped);
      }
      s = next;
    }
  });
});
