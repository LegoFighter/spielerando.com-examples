import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, type Params, STORY, type State, type Story, checkStory, initialState, phase, reduce, shown } from "./reference.ts";

const P = DEFAULT_PARAMS;
const choose = (choice: string): Action => ({ type: "choose", choice });
const back: Action = { type: "back" };

function run(actions: Action[], params: Params = P, story: Story = STORY, from: State = initialState(params, story)): State {
  return actions.reduce((s, a) => reduce(s, a, params, story), from);
}

const ids = (s: State, params: Params = P, story: Story = STORY) => shown(s, story, params).map((x) => (x.locked ? `${x.id}!` : x.id));

test("open-choice-moves-to-its-scene", () => {
  const start = initialState(P);
  assert.equal(start.scene, "crossroads");
  assert.equal(phase(start), "choosing");
  const s = reduce(start, choose("forest"), P);
  assert.equal(s.scene, "forest");
  assert.equal(s.outcome, "ok");
  assert.equal(s.trail.length, 1);
});

test("locked-choice-is-refused-and-changes-nothing", () => {
  const start = initialState(P);
  const s = reduce(start, choose("gate"), P);
  assert.equal(s.outcome, "refused");
  assert.deepEqual({ ...s, outcome: "ok" }, start);
});

test("flags-are-set-when-a-choice-is-taken", () => {
  const s = run([choose("forest"), choose("take-key")]);
  assert.deepEqual(s.flags, ["has-key"]);
  assert.equal(s.scene, "crossroads");
  // The gate has opened.
  assert.deepEqual(ids(s), ["forest", "town", "gate", "jump"]);
  assert.equal(run([choose("gate")], P, STORY, s).scene, "castle");
});

test("used-up-choice-disappears", () => {
  const s = run([choose("forest"), choose("take-key"), choose("forest")]);
  assert.deepEqual(ids(s), ["return"]);
  assert.equal(phase(s), "single");
  assert.equal(reduce(s, choose("take-key"), P).outcome, "refused");
});

test("locked-choices-show-after-open-ones", () => {
  assert.deepEqual(ids(initialState(P)), ["forest", "town", "jump", "gate!"]);
});

test("locked-choices-can-be-hidden", () => {
  const params = { ...P, showLockedChoices: 0 };
  assert.deepEqual(ids(initialState(params), params), ["forest", "town", "jump"]);
});

test("choice-limit-never-hides-an-open-choice-for-a-locked-one", () => {
  const story: Story = {
    start: "a",
    scenes: {
      a: { choices: [{ id: "locked", to: "b", needs: ["x"] }, { id: "one", to: "b" }, { id: "two", to: "b" }, { id: "three", to: "b" }] },
      b: { ending: true, choices: [] },
    },
  };
  const params = { ...P, maxChoices: 3 };
  assert.deepEqual(ids(initialState(params, story), params, story), ["one", "two", "three"]);
  // A fourth open choice beyond the limit cannot be taken, and the check says so.
  const tight = { ...P, maxChoices: 2 };
  assert.equal(reduce(initialState(tight, story), choose("three"), tight, story).outcome, "refused");
  assert.ok(checkStory(story, tight).some((p) => p.includes("more choices than the limit")));
});

test("blocked-by-a-flag", () => {
  const story: Story = {
    start: "a",
    scenes: {
      a: { choices: [{ id: "bribe", to: "a", sets: ["bribed"] }, { id: "fight", to: "b", unless: ["bribed"] }, { id: "leave", to: "b" }] },
      b: { ending: true, choices: [] },
    },
  };
  const s = run([choose("bribe")], P, story);
  assert.deepEqual(ids(s, P, story), ["bribe", "leave", "fight!"]);
  assert.equal(reduce(s, choose("fight"), P, story).outcome, "refused");
});

test("going-back-restores-flags", () => {
  const s = run([choose("forest"), choose("take-key")]);
  assert.deepEqual(s.flags, ["has-key"]);
  const undone = reduce(s, back, P);
  assert.equal(undone.scene, "forest");
  // Taking the key is undone together with the step: the key is gone and the choice is back.
  assert.deepEqual(undone.flags, []);
  assert.deepEqual(ids(undone), ["take-key", "return"]);
  assert.equal(undone.trail.length, 1);
  assert.equal(phase(undone), "choosing");
});

test("history-limit-forgets-the-oldest", () => {
  const params = { ...P, historyLimit: 2 };
  let s = run([choose("forest"), choose("return"), choose("forest"), choose("return")], params);
  assert.equal(s.trail.length, 2);
  s = run([back, back], params, STORY, s);
  assert.equal(s.outcome, "ok");
  assert.equal(reduce(s, back, params).outcome, "refused");
});

test("history-limit-zero-turns-back-off", () => {
  const params = { ...P, historyLimit: 0 };
  const s = run([choose("forest")], params);
  assert.equal(s.trail.length, 0);
  assert.equal(reduce(s, back, params).outcome, "refused");
});

test("link-to-nowhere-changes-nothing", () => {
  const story: Story = { start: "a", scenes: { a: { choices: [{ id: "bad", to: "nowhere", sets: ["lost"], once: true }, { id: "ok", to: "b" }] }, b: { ending: true, choices: [] } } };
  const start = initialState(P, story);
  const s = reduce(start, choose("bad"), P, story);
  assert.equal(s.outcome, "refused");
  assert.deepEqual(s.flags, []);
  assert.deepEqual(s.taken, []);
  assert.equal(s.scene, "a");
  assert.deepEqual(checkStory(story), ['choice "a/bad" leads to "nowhere", which does not exist']);
  assert.deepEqual(checkStory(STORY), ['scene "pit" is not an ending and offers no choice']);
});

test("a-scene-with-no-choice-can-be-left-by-going-back", () => {
  const s = run([choose("jump")]);
  assert.equal(s.scene, "pit");
  assert.equal(phase(s), "stuck");
  assert.equal(reduce(s, choose("forest"), P).outcome, "ignored");
  const out = reduce(s, back, P);
  assert.equal(out.scene, "crossroads");
  assert.equal(phase(out), "choosing");
});

test("ending-stays-ended", () => {
  const s = run([choose("forest"), choose("take-key"), choose("gate")]);
  assert.equal(phase(s), "ended");
  assert.equal(s.options, 0);
  assert.equal(reduce(s, choose("forest"), P).outcome, "refused");
  assert.equal(reduce(s, back, P).outcome, "refused");
  assert.equal(run([choose("town"), choose("talk"), choose("sail")]).scene, "harbor");
});

test("unknown-choice-is-ignored", () => {
  const start = initialState(P);
  assert.equal(reduce(start, choose("fly"), P).outcome, "ignored");
  assert.equal(reduce(run([choose("forest")]), choose("town"), P).outcome, "ignored");
});

test("the-same-flag-twice-is-one-flag", () => {
  const story: Story = { start: "a", scenes: { a: { choices: [{ id: "again", to: "a", sets: ["seen"] }, { id: "go", to: "b" }] }, b: { ending: true, choices: [] } } };
  const s = run([choose("again"), choose("again"), choose("again")], P, story);
  assert.deepEqual(s.flags, ["seen"]);
  assert.equal(s.trail.length, 3);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  return Object.fromEntries(LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, int(r, min, max)])])) as unknown as Params;
}

function anyAction(r: Rng, s: State): Action {
  if (chance(r, 0.12)) return back;
  const scene = STORY.scenes[s.scene];
  if (chance(r, 0.05) || scene.choices.length === 0) return choose("nothing");
  return choose(pick(r, scene.choices).id);
}

test("property: the reader only ever stands in a scene that exists, and options match what is shown", (t) => {
  forAll(t, 211, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) {
      s = reduce(s, anyAction(r, s), params);
      assert.ok(STORY.scenes[s.scene], `no scene ${s.scene}`);
      assert.equal(s.options, shown(s, STORY, params).filter((x) => !x.locked).length);
      assert.equal(s.ended, STORY.scenes[s.scene].ending === true);
      assert.ok(s.trail.length <= params.historyLimit);
      assert.equal(new Set(s.flags).size, s.flags.length);
    }
  });
});

test("property: going back after a step is exactly the state before it", (t) => {
  forAll(t, 212, 400, (r) => {
    const params = { ...anyParams(r), historyLimit: 100 };
    let s = initialState(params);
    for (let n = 0; n < 100; n++) {
      const before = s;
      const action = anyAction(r, s);
      s = reduce(s, action, params);
      if (action.type === "choose" && s.outcome === "ok" && !s.ended) {
        const undone = reduce(s, back, params);
        assert.deepEqual({ ...undone, outcome: "ok" }, { ...before, outcome: "ok" });
      }
    }
  });
});

/* The diagram in mechanic.json. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  let s = initialState(params);
  const seen = new Set<string>([phase(s)]);
  const feed = (action: Action) => {
    const was = phase(s);
    s = reduce(s, action, params);
    const now = phase(s);
    seen.add(now);
    if (now !== was) changes.add(`${was}>${now}`);
  };
  const walks: Action[][] = [
    [choose("town"), choose("talk"), choose("sail"), back], // choosing to single, single to ended
    [choose("town"), choose("peek"), choose("drop"), back, back, back], // single to stuck, stuck to single
    [choose("jump"), back], // choosing to stuck, stuck to choosing
    [choose("forest"), choose("take-key"), choose("forest"), choose("return"), back, choose("return"), choose("gate")], // single to choosing
  ];
  for (const walk of walks) {
    s = initialState(params);
    walk.forEach(feed);
  }
  for (let run = 0; run < 100; run++) {
    s = initialState(params);
    for (let n = 0; n < 60; n++) feed(anyAction(r, s));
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
    const { changes, seen } = observe(params, 500 + i);
    for (const move of changes) assert.ok(listed.has(move), `the code does a move the diagram does not list: ${move} (case ${i})`);
    for (const id of seen) assert.ok(ids.has(id), `the code reaches a state the diagram does not list: ${id}`);
    changes.forEach((c) => allChanges.add(c));
    seen.forEach((c) => allSeen.add(c));
  });
  for (const id of ids) assert.ok(allSeen.has(id), `the diagram lists a state the code never reaches: ${id}`);
  for (const move of listed) assert.ok(allChanges.has(move), `the diagram lists a move the code never makes: ${move}`);
});
