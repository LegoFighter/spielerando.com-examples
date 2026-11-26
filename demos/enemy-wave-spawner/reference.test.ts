import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { chance, forAll, int, pick, real, seeded } from "../../proofs/property.ts";
import { DEFAULT_PARAMS, type Input, type Params, type State, initialState, phase, step, waveSize } from "./reference.ts";

const DT = 0.1;
const P = DEFAULT_PARAMS;
const none: Input = { killed: 0 };
const kill = (n: number): Input => ({ killed: n });

function run(s: State, input: Input, ticks: number, params: Params = P, dt = DT): State {
  for (let i = 0; i < ticks; i++) s = step(s, input, params, dt);
  return s;
}

/** Runs until `done` is true, killing nothing, and returns the state and the ticks it took. */
function until(s: State, done: (s: State) => boolean, params: Params = P, dt = DT, input: Input = none): [State, number] {
  let ticks = 0;
  while (!done(s) && ticks < 100000) {
    s = step(s, input, params, dt);
    ticks++;
  }
  return [s, ticks];
}

const at = (over: Partial<State>): State => ({ ...initialState(P), ...over });

test("first-wave-after-countdown", () => {
  const [s, ticks] = until(initialState(P), (x) => x.mode !== "rest");
  assert.equal(ticks, 80, "eight seconds at 0.1 per tick");
  assert.equal(s.wave, 1);
  assert.equal(phase(s), "spawning");
  assert.equal(s.alive, 0);
});

test("wave-has-the-right-size", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((w) => waveSize(w, P)), [4, 6, 8, 10, 12]);
  let s = initialState(P);
  let arrived = 0;
  while (s.mode !== "fight") {
    s = step(s, none, P, DT);
    arrived += s.spawned;
  }
  assert.equal(arrived, 4);
  assert.equal(s.alive, 4);
});

test("spawns-are-spaced", () => {
  let s = at({ mode: "spawn", wave: 1, toSpawn: 4, nextSpawnIn: DT });
  const times: number[] = [];
  for (let tick = 0; tick < 40 && s.toSpawn > 0; tick++) {
    s = step(s, none, P, DT);
    for (let i = 0; i < s.spawned; i++) times.push(Math.round(tick * DT * 10) / 10);
  }
  assert.deepEqual(times, [0, 0.6, 1.2, 1.8]);
});

test("same-pace-at-any-frame-rate", () => {
  const params = { ...P, firstWaveSize: 50, maxAlive: 100 };
  const counts = [1 / 60, 0.1, 0.25, 0.5].map((dt) => {
    let s = at({ mode: "spawn", wave: 1, toSpawn: 50, nextSpawnIn: dt });
    let arrived = 0;
    for (let t = 0; t < 6 - 1e-9; t += dt) {
      s = step(s, none, params, dt);
      arrived += s.spawned;
    }
    return arrived;
  });
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `counts ${counts}`);
  assert.ok(counts.every((c) => c >= 10 && c <= 11), `counts ${counts}`);
});

test("cap-holds-spawning", () => {
  const params = { ...P, maxAlive: 3 };
  let s = at({ mode: "spawn", wave: 1, toSpawn: 6 });
  s = run(s, none, 300, params);
  assert.equal(s.alive, 3);
  assert.equal(s.toSpawn, 3);
  assert.equal(phase(s), "spawning");
  s = step(s, kill(2), params, DT);
  assert.equal(s.spawned, 1, "one at a time, not a rush");
  assert.equal(s.alive, 2);
  s = step(s, none, params, DT);
  assert.equal(s.spawned, 0);
  s = run(s, none, 60, params);
  assert.equal(s.alive, 3);
});

test("cleared-wave-starts-break", () => {
  let s = at({ mode: "fight", wave: 2, alive: 3 });
  s = step(s, kill(3), P, DT);
  assert.equal(phase(s), "resting");
  assert.equal(s.restLeft, 8);
  const [next, ticks] = until(s, (x) => x.mode === "spawn");
  assert.equal(ticks, 80);
  assert.equal(next.wave, 3);
});

test("timeout-starts-next-wave", () => {
  let s = at({ mode: "fight", wave: 1, alive: 1, waveTime: 0 });
  s = run(s, none, 899);
  assert.equal(phase(s), "fighting");
  s = step(s, none, P, DT);
  assert.equal(phase(s), "resting");
  const [next] = until(s, (x) => x.mode === "spawn");
  assert.equal(next.wave, 2);
  assert.equal(next.alive, 1, "the straggler is still counted");
});

test("last-wave-needs-clear", () => {
  let s = at({ mode: "fight", wave: 5, alive: 2, waveTime: 500 });
  s = run(s, none, 100);
  assert.equal(phase(s), "fighting");
  s = step(s, kill(2), P, DT);
  assert.equal(phase(s), "won");
});

test("wave-is-not-over-while-enemies-still-arrive", () => {
  let s = at({ mode: "spawn", wave: 1, toSpawn: 4 });
  s = step(s, none, P, DT);
  s = step(s, kill(1), P, DT);
  assert.equal(s.alive, 0);
  assert.equal(phase(s), "spawning");
  const [done] = until(s, (x) => x.mode !== "spawn");
  assert.equal(phase(done), "fighting");
  assert.equal(done.alive, 3);
});

test("killing-more-than-alive-is-capped", () => {
  const s = step(at({ mode: "fight", wave: 1, alive: 2 }), kill(10), P, DT);
  assert.equal(s.alive, 0);
  assert.equal(s.killed, 2);
});

test("won-stays-won", () => {
  const s = run(at({ mode: "won", wave: 5 }), kill(3), 1000);
  assert.equal(phase(s), "won");
  assert.equal(s.alive, 0);
  assert.equal(s.spawned, 0);
});

test("no-break-still-takes-a-tick", () => {
  const params = { ...P, restTime: 0 };
  let s = at({ mode: "fight", wave: 1, alive: 1 });
  s = step(s, kill(1), params, DT);
  assert.equal(phase(s), "resting");
  s = step(s, none, params, DT);
  assert.equal(phase(s), "spawning");
  assert.equal(s.wave, 2);
});

const LISTED: { name: keyof Params; min: number; max: number }[] = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8")).spec.parameters;

function anyParams(r: ReturnType<typeof seeded>): Params {
  const values = LISTED.map(({ name, min, max }) => [name, pick(r, [min, max, real(r, min, max)])] as const);
  const params = Object.fromEntries(values) as unknown as Params;
  // Whole numbers where the game counts things.
  for (const key of ["totalWaves", "firstWaveSize", "maxAlive"] as const) params[key] = Math.round(params[key]);
  return params;
}

test("property: no more enemies alive than the limit, and every wave arrives in full", (t) => {
  forAll(t, 91, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let arrived = 0;
    let expected = 0;
    let lastWave = 0;
    for (let tick = 0; tick < 4000; tick++) {
      const before = s;
      s = step(s, kill(chance(r, 0.3) ? int(r, 0, 3) : 0), params, real(r, 0.01, 0.5));
      arrived += s.spawned;
      assert.ok(s.alive >= 0 && s.alive <= params.maxAlive, `alive ${s.alive}`);
      assert.ok(s.toSpawn >= 0);
      assert.ok(s.wave >= before.wave && s.wave <= before.wave + 1 && s.wave <= params.totalWaves);
      if (s.wave > lastWave) {
        lastWave = s.wave;
        expected += waveSize(s.wave, params);
      }
      assert.equal(arrived + s.toSpawn, expected, "enemies went missing or appeared twice");
      if (s.mode === "won") {
        assert.equal(s.alive, 0);
        assert.equal(s.wave, params.totalWaves);
        assert.equal(s.toSpawn, 0);
      }
    }
  });
});

test("property: enemies arrive no faster than the interval allows", (t) => {
  forAll(t, 92, 200, (r) => {
    const params = anyParams(r);
    let s = initialState(params);
    let clock = 0;
    let waveStart = 0;
    let arrived = 0;
    let wave = 0;
    for (let tick = 0; tick < 3000; tick++) {
      const dt = real(r, 0.01, 0.5);
      s = step(s, kill(chance(r, 0.5) ? 1 : 0), params, dt);
      clock += dt;
      if (s.wave !== wave) {
        wave = s.wave;
        waveStart = clock - dt;
        arrived = 0;
      }
      arrived += s.spawned;
      const allowed = Math.floor((clock - waveStart) / params.spawnInterval + 1e-6) + 1;
      assert.ok(arrived <= allowed, `${arrived} enemies after ${clock - waveStart} seconds`);
    }
  });
});

/* The model in mechanic.json against the code, both ways. */
const mechanic = JSON.parse(readFileSync(new URL("./mechanic.json", import.meta.url), "utf8"));
const model = mechanic.model as { states: { id: string }[]; moves: { from: string; to: string }[] };
const listed = new Set(model.moves.map((m) => `${m.from}>${m.to}`));

function drive(params: Params, seed: number, ticks: number, moves: Set<string>, visited: Set<string>): void {
  const r = seeded(seed);
  let s = initialState(params);
  visited.add(phase(s));
  for (let i = 0; i < ticks; i++) {
    const before = phase(s);
    s = step(s, kill(chance(r, 0.15) ? int(r, 1, 2) : 0), params, DT);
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
    for (let seed = 1; seed <= 20; seed++) drive(params, n * 100 + seed, 20000, here, visited);
    for (const move of here) assert.ok(listed.has(move), `the code does ${move}, which the model does not list (variant ${n})`);
    for (const move of here) moves.add(move);
    if (n === 0) for (const move of listed) assert.ok(here.has(move), `at the default values the model's ${move} never happens`);
  });
  for (const move of listed) assert.ok(moves.has(move), `the model's ${move} never happens`);
  for (const state of model.states) assert.ok(visited.has(state.id), `state ${state.id} is never reached`);
  for (const id of visited) assert.ok(model.states.some((s) => s.id === id), `the code reaches ${id}, which the model does not list`);
});
