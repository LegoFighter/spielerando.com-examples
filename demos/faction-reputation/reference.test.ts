import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { forAll, pick, real, seeded, type Rng } from "../../proofs/property.ts";
import { type Action, DEFAULT_PARAMS, EXAMPLE_DEFS, type Params, RANGE, type State, initialState, phase, reduce, settle } from "./reference.ts";

const P = DEFAULT_PARAMS;
const deed = (faction: string, amount: number): Action => ({ type: "deed", faction, amount });
const days = (dt: number): Action => ({ type: "tick", dt });
const run = (s: State, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, P), s);
/** A game where the guild already stands at this value. */
const at = (guild: number, params: Params = P): State => {
  const s = initialState(params);
  return { ...s, standing: { ...s.standing, guild }, tier: { ...s.tier, guild: EXAMPLE_DEFS.tiers[settle(EXAMPLE_DEFS.tiers, 0, guild, 0)].id } };
};

test("a-deed-moves-the-standing", () => {
  const s = run(initialState(P), deed("guild", 20));
  assert.equal(s.standing.guild, 20);
  assert.equal(s.tier.guild, "neutral");
  assert.equal(s.outcome, "ok");
});

test("tier-rises-at-its-threshold", () => {
  assert.equal(run(at(24), deed("guild", 1)).tier.guild, "friendly");
  assert.equal(run(at(24), deed("guild", 0.5)).tier.guild, "neutral");
});

test("tier-holds-inside-the-margin-and-drops-below-it", () => {
  const friendly = at(30);
  assert.equal(friendly.tier.guild, "friendly");
  const dip = run(friendly, deed("guild", -8));
  assert.equal(dip.standing.guild, 22);
  assert.equal(dip.tier.guild, "friendly");
  assert.equal(run(dip, deed("guild", -2)).tier.guild, "friendly");
  const out = run(dip, deed("guild", -3));
  assert.equal(out.standing.guild, 19);
  assert.equal(out.tier.guild, "neutral");
});

test("a-deed-reaches-the-tied-factions-by-half", () => {
  const s = run(initialState(P), deed("guild", 30));
  assert.equal(s.standing.guild, 30);
  assert.equal(s.standing.smugglers, -15);
  assert.equal(s.standing.crown, 7.5);
});

test("tied-factions-are-not-passed-on-again", () => {
  const s = run(initialState(P), deed("guild", 30));
  // The crown gained 7.5 and is sworn against the smugglers, but only the deed itself spreads.
  assert.equal(s.standing.smugglers, -15);
});

test("a-deed-is-capped", () => {
  assert.equal(run(initialState(P), deed("guild", 500)).standing.guild, 30);
  assert.equal(run(initialState(P), deed("guild", -500)).standing.guild, -30);
});

test("standing-stays-between-minus-100-and-100", () => {
  let s = initialState(P);
  for (let n = 0; n < 6; n++) s = run(s, deed("guild", 30));
  assert.equal(s.standing.guild, RANGE);
  assert.equal(s.tier.guild, "allied");
  for (let n = 0; n < 12; n++) s = run(s, deed("guild", -30));
  assert.equal(s.standing.guild, -RANGE);
  assert.equal(s.tier.guild, "hostile");
});

test("time-pulls-a-standing-toward-zero-and-stops-there", () => {
  assert.equal(run(at(-20), days(2)).standing.guild, -18);
  assert.equal(run(at(20), days(2)).standing.guild, 18);
  assert.equal(run(at(0.5), days(1)).standing.guild, 0);
  assert.equal(run(at(-0.5), days(1)).standing.guild, 0);
});

test("a-long-time-can-let-a-tier-fade", () => {
  const s = run(at(25), days(6));
  assert.equal(s.standing.guild, 19);
  assert.equal(s.tier.guild, "neutral");
  assert.equal(run(at(100), days(500)).tier.guild, "neutral");
});

test("no-fading-when-the-rate-is-zero", () => {
  const still = { ...P, decayPerDay: 0 };
  const s = reduce(at(40, still), days(1000), still);
  assert.equal(s.standing.guild, 40);
  assert.equal(s.outcome, "ignored");
});

test("unknown-faction-or-broken-number-is-ignored", () => {
  for (const bad of [deed("ghosts", 10), deed("guild", Number.NaN), deed("guild", Number.POSITIVE_INFINITY), deed("guild", 0)]) {
    const s = run(initialState(P), bad);
    assert.equal(s.outcome, "ignored");
    assert.deepEqual(s.standing, initialState(P).standing);
  }
});

test("edge-a-player-on-the-border-flickers", () => {
  // Without a margin the tier would flip on every small deed around 25.
  let s = at(26);
  const seen = new Set<string>();
  for (const amount of [-2, 2, -2, 2, -2, 2]) {
    s = run(s, deed("guild", amount));
    seen.add(s.tier.guild);
  }
  assert.deepEqual([...seen], ["friendly"]);
});

test("edge-friends-and-enemies-pass-deeds-on-forever", () => {
  const loop = { ...EXAMPLE_DEFS, ties: [{ a: "guild", b: "crown", value: 1 }] };
  let s = initialState(P, loop);
  s = run(s, deed("guild", 10));
  assert.equal(s.standing.guild, 10);
  assert.equal(s.standing.crown, 5);
});

test("edge-the-favoured-faction-is-already-at-the-top", () => {
  const s = run(at(RANGE), deed("guild", 20));
  assert.equal(s.standing.guild, RANGE);
  assert.equal(s.standing.smugglers, -10);
});

test("edge-time-flips-a-grudge-into-a-liking", () => {
  const s = run(at(-0.4), days(3));
  assert.equal(s.standing.guild, 0);
});

test("edge-one-huge-deed-skips-a-whole-tier", () => {
  const s = run(at(-45), deed("guild", 90));
  assert.equal(s.standing.guild, -15);
  assert.equal(s.tier.guild, "wary");
  assert.equal(at(-45).tier.guild, "hostile");
});

test("edge-the-tie-is-listed-one-way-only", () => {
  const s = run(initialState(P), deed("smugglers", 10));
  assert.equal(s.standing.guild, -5);
});

test("edge-a-tie-stronger-than-one", () => {
  const wild = { ...EXAMPLE_DEFS, ties: [{ a: "guild", b: "crown", value: 9 }] };
  const s = run(initialState(P, wild), deed("guild", 10));
  assert.equal(s.standing.crown, 5);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: Rng): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max), Math.round(real(r, min, max))])]);
  return Object.fromEntries(values);
}

const FACTIONS = Object.keys(EXAMPLE_DEFS.factions);
function anyAction(r: Rng): Action {
  const amount = pick(r, [1, 5, -5, 10, -10, 30, -30, real(r, -45, 45), 200, Number.NaN]);
  return pick<Action>(r, [deed(pick(r, FACTIONS), amount), deed(pick(r, FACTIONS), amount), deed(pick(r, FACTIONS), amount), days(pick(r, [0.5, 1, 5, 30, 200, real(r, 0, 10), -2, Number.NaN]))]);
}

test("property: standings stay in range and tiers fit their standing", (t) => {
  forAll(t, 151, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    const tiers = EXAMPLE_DEFS.tiers;
    for (let n = 0; n < 250; n++) {
      s = reduce(s, anyAction(r), params);
      for (const id of FACTIONS) {
        const x = s.standing[id];
        assert.ok(Number.isFinite(x) && Math.abs(x) <= RANGE, `${id} at ${x}`);
        const i = tiers.findIndex((tier) => tier.id === s.tier[id]);
        if (i > 0) assert.ok(x >= tiers[i].from - params.margin - 1e-9, `${id} at ${x} is too low for ${tiers[i].id}`);
        if (i < tiers.length - 1) assert.ok(x < tiers[i + 1].from, `${id} at ${x} is too high for ${tiers[i].id}`);
      }
    }
  });
});

test("property: a deed moves its faction by at most the cap and the others by at most their share", (t) => {
  forAll(t, 152, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 200; n++) {
      const before = s;
      const action = anyAction(r);
      s = reduce(s, action, params);
      if (action.type !== "deed") continue;
      for (const id of FACTIONS) {
        const moved = Math.abs(s.standing[id] - before.standing[id]);
        const limit = id === action.faction ? params.maxStep : (params.maxStep * params.spillover) / 100;
        assert.ok(moved <= limit + 1e-9, `${id} moved ${moved}`);
      }
    }
  });
});

test("property: time only pulls toward zero and never past it", (t) => {
  forAll(t, 153, 400, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    for (let n = 0; n < 150; n++) s = reduce(s, deed(pick(r, FACTIONS), pick(r, [-30, 30, 12, -7])), params);
    for (let n = 0; n < 40; n++) {
      const before = s;
      s = reduce(s, days(pick(r, [0.5, 3, 40, -1, Number.NaN])), params);
      for (const id of FACTIONS) {
        assert.ok(Math.abs(s.standing[id]) <= Math.abs(before.standing[id]) + 1e-9);
        assert.ok(s.standing[id] * before.standing[id] >= 0);
      }
    }
  });
});

/* The diagram in mechanic.json. Staying in the same state is not a move, so only changes count. */
const MODEL: { states: { id: string; start?: boolean }[]; moves: { from: string; to: string }[] } = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).model;

function observe(params: Params, seed: number): { changes: Set<string>; seen: Set<string> } {
  const r = seeded(seed);
  const changes = new Set<string>();
  const seen = new Set<string>();
  for (let episode = 0; episode < 100; episode++) {
    let s = initialState(params);
    seen.add(phase(s));
    for (let n = 0; n < 80; n++) {
      const before = phase(s);
      // The guild is followed, and often pushed one way for a while so that the outer tiers are reached.
      const push = episode % 3 === 0 ? deed("guild", 30) : episode % 3 === 1 ? deed("guild", -30) : anyAction(r);
      s = reduce(s, r() < 0.7 ? push : anyAction(r), params);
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
