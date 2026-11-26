import assert from "node:assert/strict";
import test from "node:test";
import { forAll, int, real } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Branch, type Wind, growTree, initialState, leafPositions, leafTree, pose, step, windAt } from "./reference.ts";

const CLOSE = 1e-9;
const still: Wind = { sway: 0, gust: 0 };
const tree = () => leafTree(growTree(12), 12);

function restAndBent(branches: Branch[], wind: Wind) {
  return { rest: pose(branches, 100, 160, still, 0), bent: pose(branches, 100, 160, wind, 3) };
}

test("same-seed-same-tree", () => {
  assert.deepEqual(growTree(12), growTree(12));
  assert.deepEqual(tree(), tree());
  assert.notDeepEqual(growTree(12).branches, growTree(13).branches);
});

test("forks-get-thinner-and-shorter", () => {
  const { branches } = growTree(12);
  assert.ok(branches.length > 40);
  for (const b of branches.slice(1)) {
    const parent = branches[b.parent];
    assert.equal(b.depth, parent.depth + 1);
    assert.ok(b.width <= parent.width);
    assert.ok(b.length < parent.length);
  }
});

test("leaves-sit-on-outer-branches-only", () => {
  const t = tree();
  assert.ok(t.leaves.length > 100);
  for (const leaf of t.leaves) {
    assert.ok(t.branches[leaf.branch].depth >= DEFAULT_PARAMS.leafDepth);
    assert.equal(t.branches[leaf.branch].root, false);
  }
});

test("a-child-rides-on-its-parent", () => {
  const { branches } = growTree(12);
  const child = branches.findIndex((b) => b.parent === 0 && b.at === 1);
  // The trunk alone is made to bend: the crown must follow it.
  const stiff = branches.map((b, i) => (i === 0 ? { ...b, flex: 300 } : { ...b, flex: 0 }));
  const { rest, bent } = restAndBent(stiff, { sway: 1, gust: 0 });
  assert.ok(Math.abs(bent[0].tipX - rest[0].tipX) > 1);
  assert.ok(Math.abs(bent[child].x - bent[0].tipX) < CLOSE);
  assert.ok(Math.abs(bent[child].y - bent[0].tipY) < CLOSE);
  assert.ok(Math.abs(bent[child].tipX - rest[child].tipX) > 1, "the child's tip moved with its parent");
  assert.ok(Math.abs(bent[child].dir - rest[child].dir - (bent[0].dir - rest[0].dir)) < CLOSE, "the child turned with its parent");
});

test("a-twig-bend-moves-only-what-hangs-on-it", () => {
  const { branches } = growTree(12);
  const twig = branches.findIndex((b) => b.depth === 3);
  const only = branches.map((b, i) => (i === twig ? { ...b, flex: 200 } : { ...b, flex: 0 }));
  const { rest, bent } = restAndBent(only, { sway: 1, gust: 0 });
  const carried = new Set([twig]);
  branches.forEach((b, i) => {
    if (carried.has(b.parent)) carried.add(i);
  });
  branches.forEach((_, i) => {
    if (!carried.has(i)) assert.ok(Math.abs(bent[i].tipX - rest[i].tipX) < CLOSE, `branch ${i} moved`);
  });
  assert.ok(Math.abs(bent[twig].tipX - rest[twig].tipX) > 1);
});

test("the-wind-bends-twigs-more-than-the-trunk", () => {
  const { branches } = growTree(12);
  const rest = pose(branches, 100, 160, still, 0);
  let trunk = 0;
  let twigs = 0;
  for (let t = 0; t < 30; t += 0.5) {
    const posed = pose(branches, 100, 160, windAt(100, t, 1), t);
    trunk = Math.max(trunk, Math.abs(posed[0].tipX - rest[0].tipX));
    branches.forEach((b, i) => {
      if (b.depth >= 4) twigs = Math.max(twigs, Math.abs(posed[i].tipX - rest[i].tipX));
    });
  }
  assert.ok(twigs > trunk);
  assert.ok(trunk < 3);
});

test("roots-never-move", () => {
  const { branches } = growTree(12);
  const rest = pose(branches, 100, 160, still, 0);
  const bent = pose(branches, 100, 160, windAt(100, 4, 1), 4);
  branches.forEach((b, i) => {
    if (!b.root) return;
    assert.ok(Math.abs(bent[i].tipX - rest[i].tipX) < CLOSE);
    assert.ok(Math.abs(bent[i].tipY - rest[i].tipY) < CLOSE);
  });
});

test("wind-strength-changes-reach-not-pace", () => {
  // The sway crosses zero at the same moments in any wind.
  for (const t of [0, Math.PI / DEFAULT_PARAMS.swayRate, (2 * Math.PI) / DEFAULT_PARAMS.swayRate]) {
    for (const strength of [0, 0.3, 1]) assert.ok(Math.abs(windAt(0, t, strength).sway) < CLOSE);
  }
});

test("a-calm-tree-still-breathes", () => {
  const { branches } = growTree(12);
  const params = DEFAULT_PARAMS;
  const quarter = Math.PI / 2 / params.swayRate;
  const wind = windAt(0, quarter, 0);
  assert.ok(wind.sway > 0);
  assert.equal(wind.gust, 0);
  const rest = pose(branches, 0, 0, still, 0);
  const calm = pose(branches, 0, 0, wind, quarter);
  assert.ok(calm.some((p, i) => Math.abs(p.tipX - rest[i].tipX) > 0.01));
});

test("no-wind-and-no-breath-is-the-rest-pose", () => {
  const params = { ...DEFAULT_PARAMS, breath: 0 };
  const { branches } = growTree(12, params);
  const rest = pose(branches, 5, 9, still, 0, params);
  assert.deepEqual(pose(branches, 5, 9, windAt(5, 7.3, 0, params), 7.3, params), rest);
});

test("step advances time and keeps the tree", () => {
  const start = initialState(DEFAULT_PARAMS);
  const next = step(start, { wind: 0.5, x: 0, y: 0 }, DEFAULT_PARAMS, 0.1);
  assert.equal(next.tree, start.tree);
  assert.ok(Math.abs(next.t - 0.1) < CLOSE);
  assert.equal(next.posed.length, start.tree.branches.length);
});

test("property: a parent always comes before its child", (t) => {
  forAll(t, 51, 200, (r) => {
    const { branches } = growTree(int(r, 1, 1 << 30));
    assert.equal(branches[0].parent, -1);
    branches.slice(1).forEach((b, i) => assert.ok(b.parent >= 0 && b.parent <= i));
  });
});

test("property: posing never stretches a branch or loosens it from its parent", (t) => {
  forAll(t, 52, 200, (r) => {
    const { branches } = growTree(int(r, 1, 1 << 30));
    const time = real(r, 0, 100);
    const posed = pose(branches, real(r, -50, 50), real(r, -50, 50), windAt(real(r, -500, 500), time, real(r, 0, 1)), time);
    branches.forEach((b, i) => {
      const p = posed[i];
      assert.ok(Math.abs(Math.hypot(p.tipX - p.x, p.tipY - p.y) - b.length) < 1e-6);
      if (b.parent < 0 || b.root) return;
      const parent = posed[b.parent];
      assert.ok(Math.abs(parent.x + (parent.tipX - parent.x) * b.at - p.x) < 1e-6);
      assert.ok(Math.abs(parent.y + (parent.tipY - parent.y) * b.at - p.y) < 1e-6);
      // The direction is the parent's plus the rest angle, and at most a small bend on top.
      assert.ok(Math.abs(p.dir - parent.dir - b.angle) < 0.5, `branch ${i} does not follow its parent's direction`);
    });
  });
});

test("property: a leaf keeps its place on its branch in still air", (t) => {
  forAll(t, 53, 100, (r) => {
    const grown = leafTree(growTree(int(r, 1, 1 << 30)), int(r, 1, 1 << 30));
    const time = real(r, 0, 100);
    const wind = { sway: real(r, -0.7, 0.7), gust: 0 };
    const posed = pose(grown.branches, 0, 0, wind, time);
    const places = leafPositions(grown.leaves, posed, wind, time);
    grown.leaves.forEach((leaf, i) => {
      const p = posed[leaf.branch];
      const alongX = p.x + (p.tipX - p.x) * leaf.at;
      const alongY = p.y + (p.tipY - p.y) * leaf.at;
      assert.ok(Math.abs(Math.hypot(places[i].x - alongX, places[i].y - alongY) - Math.abs(leaf.side)) < 1e-6);
    });
  });
});

test("property: a stronger wind reaches at least as far at the same moment", (t) => {
  forAll(t, 54, 1000, (r) => {
    const time = real(r, 0, 200);
    const x = real(r, -500, 500);
    const a = real(r, 0, 1);
    const b = real(r, a, 1);
    const weak = windAt(x, time, a);
    const strong = windAt(x, time, b);
    assert.ok(Math.abs(strong.sway) >= Math.abs(weak.sway) - CLOSE);
    assert.ok(strong.gust >= weak.gust - CLOSE);
  });
});

test("property: strength is not in the pace of any wave", (t) => {
  forAll(t, 55, 1000, (r) => {
    // Sway scaled by its amplitude, and gust by strength, must not depend on strength at all.
    const time = real(r, 0, 200);
    const x = real(r, -500, 500);
    const { breath } = DEFAULT_PARAMS;
    const a = real(r, 0.05, 1);
    const b = real(r, 0.05, 1);
    const windA = windAt(x, time, a);
    const windB = windAt(x, time, b);
    assert.ok(Math.abs(windA.sway / (breath + breath * a) - windB.sway / (breath + breath * b)) < CLOSE);
    assert.ok(Math.abs(windA.gust / a - windB.gust / b) < CLOSE);
  });
});

test("property: every grown tree is a whole tree of a usable height", (t) => {
  forAll(t, 56, 300, (r) => {
    const grown = growTree(int(r, 1, 1 << 30));
    assert.ok(grown.branches.length > 10);
    assert.ok(grown.height > DEFAULT_PARAMS.trunkLength);
    assert.ok(grown.height < DEFAULT_PARAMS.trunkLength * 5);
    assert.ok(grown.branches.filter((b) => b.root).length === DEFAULT_PARAMS.roots);
  });
});
