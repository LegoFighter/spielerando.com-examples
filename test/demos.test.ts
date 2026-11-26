import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Button, type Demo, inputOf } from "../kit/demo.ts";
import { PALETTE } from "../kit/palette.ts";
import { H, W, newStage } from "../kit/stage.ts";

/* Every demo against its contract (kit/demo.ts): it fills the stage with palette colours, it is the
   same on every run, and every change of state it makes, played by its own script or by random
   presses, is a move of the diagram in its demo.json. Run it after you change a demo: npm test */

const DEMOS = fileURLToPath(new URL("../demos/", import.meta.url));
const slugs = readdirSync(DEMOS).filter((slug) => existsSync(path.join(DEMOS, slug, "demo.ts"))).sort();
const allowed = new Set(Object.values(PALETTE).map((hex) => parseInt(hex.slice(1), 16)));

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function play(demo: Demo<unknown>, ticks: number, script: (tick: number, world: unknown) => Button[]) {
  let world = demo.start();
  let before: Button[] = [];
  let state = demo.state ? demo.state(world) : null;
  const moves = new Set<string>();
  const stage = newStage();
  let print = 0;
  for (let tick = 0; tick < ticks; tick++) {
    const now = script(tick, world);
    world = demo.step(world, inputOf(now, before));
    before = now;
    if (demo.state) {
      const next = demo.state(world);
      if (next !== state && !demo.restarted?.(world)) moves.add(`${state} ${next}`);
      state = next;
    }
    if (tick % 30 === 0) {
      stage.data.fill(0);
      demo.draw(world, stage);
      for (let i = 0; i < stage.data.length; i += 4) {
        assert.equal(stage.data[i + 3], 255, `tick ${tick}: the pixel at ${(i / 4) % W}, ${Math.floor(i / 4 / W)} was never drawn`);
        assert.ok(allowed.has((stage.data[i] << 16) | (stage.data[i + 1] << 8) | stage.data[i + 2]), `tick ${tick}: a colour that is not in the palette`);
      }
      for (let i = 0; i < stage.data.length; i += 97) print = (Math.imul(print, 31) + stage.data[i]) | 0;
    }
  }
  return { moves, print, height: H };
}

for (const slug of slugs) {
  test(`demo ${slug}`, async () => {
    const demo = (await import(pathToFileURL(path.join(DEMOS, slug, "demo.ts")).href)).demo as Demo<unknown>;
    const about = JSON.parse(readFileSync(path.join(DEMOS, slug, "demo.json"), "utf8")) as { model: { moves: { from: string; to: string }[] } | null };
    const drawn = new Set((about.model?.moves ?? []).map((m) => `${m.from} ${m.to}`));
    const a = play(demo, demo.posterTicks, demo.autoplay);
    const b = play(demo, demo.posterTicks, demo.autoplay);
    assert.equal(a.print, b.print, "two runs of the demo's own script differ");
    const used = demo.controls.flatMap((c) => c.buttons);
    const next = random(7919);
    let held: Button[] = [];
    const wild = play(demo, 2400, () => {
      if (next() < 0.12) held = used.filter(() => next() < 0.35);
      return held;
    });
    if (about.model) for (const move of [...a.moves, ...wild.moves]) assert.ok(drawn.has(move), `it went ${move.replace(" ", " → ")}, which is not a move of the blueprint's diagram`);
  });
}
