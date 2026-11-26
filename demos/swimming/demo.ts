/* Swimming, playable: a pond between two grassy banks, with gems on its floor. Her speeds in the
   water, the rise back to the surface, the breath that runs down and the drowning that follows are
   this blueprint's reference code. The banks, the gems, her health and the bubbles are the demo's
   own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, dot, draw, panel, pips, rect, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 16; // pixels for one of the blueprint's units
const BASE = 136; // the row of height 0
const WATER = 5; // the surface
const MOUTH = 1; // how far her mouth is above her boots, units
const POND = { from: 3, to: 12, ground: 1.5 }; // the pond, and the height of its floor
const BANK = 5.125; // the banks' top: just above the water, low enough for a jump out to clear it
const ROCK = { from: 3, to: 4.6, ground: 3.2 }; // a rock in the pond by the left bank, well under the water
/** The ground along the scene: the banks, the rock and the pond's floor. */
const GROUND = [
  { from: 0, to: POND.from, ground: BANK },
  ROCK,
  { from: ROCK.to, to: POND.to, ground: POND.ground },
  { from: POND.to, to: 15, ground: BANK },
];
const HALF = 0.3; // half her width, units
/** Where the gems lie, as the height her mouth has when she reaches them: on the floor is 2.5. */
const GEMS = [
  { x: 6.6, y: 4 },
  { x: 8.8, y: 2.5 },
  { x: 11, y: 3.8 },
  { x: 10.2, y: 2.5 },
  { x: 3.9, y: ROCK.ground + 1 },
];
const START = 2.5;
const GEM = recolor(sprite("gem"), { b: "v", s: "q" }); // violet, to stand out from the water
const HEALTH = 100; // the demo's own: drowning takes from it

interface World {
  body: State;
  health: number;
  got: boolean[];
  facing: number;
  phase: number;
  tick: number;
  /** True on the tick she was put back on the bank, with full health, after drowning all the way. */
  fresh: boolean;
  /** Ticks she has floated at the surface since she last stood on the bank: the autoplay's own count. */
  bob: number;
}

/** The lowest her mouth can be here: the highest ground under her boots plus her height, as the reference wants it. */
const floorAt = (x: number) => Math.max(...GROUND.filter((g) => x + HALF > g.from && x - HALF < g.to).map((g) => g.ground)) + MOUTH;
const row = (y: number) => Math.round(BASE - y * UNIT);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper steps off a grassy bank into a pond, floats a moment and dives for gems lying on the bottom, a row of ten bubbles at the top going out one by one. As the last bubble goes, her health bar starts to drop. She swims up, floats with her head out of the water while the bubbles come back, and jumps out onto the bank.",
      de: "Eine Imkerin als Pixel Art tritt von einem grasbewachsenen Ufer in einen Teich, treibt einen Moment und taucht nach Edelsteinen, die auf dem Grund liegen, während oben eine Reihe von zehn Blasen eine nach der anderen erlischt. Mit der letzten Blase beginnt ihr Lebensbalken zu sinken. Sie schwimmt hoch, treibt mit dem Kopf über Wasser, während die Blasen zurückkommen, und springt ans Ufer.",
    },
    caption: {
      en: "Ten bubbles are her 10 seconds of breath, one goes each second under water. Empty, she loses 10 health a second until her mouth is out. At the surface the breath comes back four times as fast, and in the water she swims at 3 units a second where she walks at 5.",
      de: "Zehn Blasen sind ihre 10 Sekunden Atem, unter Wasser geht jede Sekunde eine. Sind sie leer, verliert sie 10 Leben pro Sekunde, bis ihr Mund draußen ist. An der Oberfläche kommt der Atem viermal so schnell zurück, und im Wasser schwimmt sie 3 Einheiten pro Sekunde, wo sie 5 geht.",
    },
    try: {
      en: "Dive and let go of every button: she drifts back up and stops right at the surface. Stay down until the bubbles are gone and watch the health bar. Then come up for just a moment and dive again: with only a few bubbles back, the next dive is short.",
      de: "Tauch ab und lass alle Tasten los: Sie treibt zurück nach oben und hält genau an der Oberfläche. Bleib unten, bis die Blasen weg sind, und sieh auf den Lebensbalken. Komm dann nur kurz hoch und tauch wieder: Mit nur ein paar Blasen ist der nächste Tauchgang kurz.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, swim", de: "gehen, schwimmen" },
    { buttons: ["up", "down"], en: "swim up, dive", de: "hoch, tauchen" },
    { buttons: ["a"], en: "jump out", de: "hinausspringen" },
  ],
  posterTicks: 714,

  start: () => ({ body: initialState(P, BANK + MOUTH, START), health: HEALTH, got: GEMS.map(() => false), facing: 1, phase: 0, tick: 0, fresh: false, bob: 0 }),

  step(w, input) {
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const swimY = (input.held.up ? 1 : 0) - (input.held.down ? 1 : 0);
    let body = step(w.body, { dir, swimY, jump: input.pressed.a, floor: floorAt(w.body.x), waterY: WATER }, P, TICK);
    // the sides of the banks and the rock are walls, and the stage has edges: the demo's own
    let x = Math.max(HALF, Math.min(W / UNIT - HALF, body.x));
    if (body.y < floorAt(x) - 1e-9) x = w.body.x;
    if (x !== body.x) body = { ...body, x };
    let health = Math.max(0, w.health - body.damage);
    const got = w.got.map((g, i) => g || (Math.abs(GEMS[i].x - body.x) < 0.5 && Math.abs(GEMS[i].y - body.y) < 0.9));
    let fresh = false;
    if (health <= 0) {
      // drowned: back on the bank she started from
      body = initialState(P, BANK + MOUTH, START);
      health = HEALTH;
      fresh = true;
    }
    // back by the hive with every gem: they lie on the bottom again
    const reset = got.every(Boolean) && phase(body) === "dry" && body.x <= START + 0.05 && body.vy === 0;
    const moved = phase(body) === "dry" && body.vy === 0 ? body.x - w.body.x : Math.hypot(body.x - w.body.x, body.y - w.body.y);
    return { body, health, got: reset ? GEMS.map(() => false) : got, facing: dir !== 0 ? dir : w.facing, phase: stepPhase(w.phase, moved * UNIT), tick: w.tick + 1, fresh, bob: phase(body) === "dry" ? 0 : w.bob + (phase(body) === "floating" ? 1 : 0) };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    const surface = row(WATER);
    // the pond: deep water behind, the banks either side, the floor with the gems
    water(s, POND.from * UNIT, surface, (POND.to - POND.from) * UNIT, H - surface, w.tick);
    block(s, POND.from * UNIT, row(POND.ground), (POND.to - POND.from) * UNIT, H - row(POND.ground), "sand", POND.from * UNIT);
    block(s, ROCK.from * UNIT, row(ROCK.ground), (ROCK.to - ROCK.from) * UNIT, H - row(ROCK.ground), "stone", ROCK.from * UNIT);
    block(s, 0, row(BANK), POND.from * UNIT, H - row(BANK), "grass");
    block(s, POND.to * UNIT, row(BANK), W - POND.to * UNIT, H - row(BANK), "grass", POND.to * UNIT);
    draw(s, sprite("hive"), 4, row(BANK) - 10);
    draw(s, sprite("bush"), 214, row(BANK) - 5);
    GEMS.forEach((g, i) => {
      if (!w.got[i]) draw(s, GEM, Math.round(g.x * UNIT) - 3, row(g.y - MOUTH) - 7);
    });

    const now = phase(w.body);
    const feet = row(w.body.y - MOUTH);
    const x = Math.round(w.body.x * UNIT);
    const swimming = now !== "dry";
    keeper(s, x, feet, { phase: w.phase, facing: w.facing, pose: swimming ? "climb" : w.body.vy !== 0 ? "air" : "walk" });
    // the water's top line in front of her: at the surface it cuts across her chin
    rect(s, POND.from * UNIT, surface, (POND.to - POND.from) * UNIT, 1, "s");
    // bubbles from her mouth while it is under
    if (now === "diving" || now === "drowning") {
      for (let i = 0; i < 3; i++) {
        const up = (w.tick * 0.7 + i * 9) % 26;
        const by = row(w.body.y) - 3 - up;
        if (by > surface) dot(s, x + 2 + ((i + Math.floor(up / 6)) % 2), by, "a");
      }
    }

    // breath as ten bubbles, one a second; health as a bar
    panel(s, 3, 3, 76, 12);
    pips(s, 6, 7, P.maxBreath, Math.ceil(w.body.breath - 1e-9), "s", "n", 3);
    panel(s, 82, 3, 58, 12);
    draw(s, sprite("heart", now === "drowning" ? Math.floor(w.tick / 6) % 2 : 0), 85, 6);
    bar(s, 94, 6, 43, 6, w.health / HEALTH, now === "drowning" ? "p" : "r");
    panel(s, W - 36, 3, 33, 12);
    draw(s, GEM, W - 33, 5);
    pips(s, W - 24, 7, GEMS.length, w.got.filter(Boolean).length, "v", "n", 2);
  },

  state: (w) => phase(w.body),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const b = w.body;
    const now = phase(b);
    const next = GEMS.findIndex((_, i) => !w.got[i]);
    if (now === "dry") {
      if (next < 0) return b.vy === 0 && b.x > START + 0.05 ? ["left"] : [];
      // a full breath before the next dive, then a step into the water
      return b.breath < P.maxBreath ? [] : ["right"];
    }
    // every gem found: stay on the bottom while the bubbles go out, then up, and out onto the left bank
    if (next < 0) {
      // drowning: a moment longer down there, so the health bar shows it, then up
      if (now === "diving" || (now === "drowning" && w.health > 97)) return ["down"];
      // at the surface a moment, while the bubbles come back, then out
      if (now === "floating") return b.breath < 1 ? [] : b.x > POND.from + HALF + 0.05 ? ["left"] : ["left", "a"];
      return ["up", "left"];
    }
    // in the water for the first time this round: float a moment before the dive
    if (w.bob < 15) return [];
    const g = GEMS[next];
    const out: ("left" | "right" | "up" | "down")[] = [];
    if (Math.abs(g.x - b.x) > 0.1) out.push(g.x > b.x ? "right" : "left");
    if (Math.abs(g.y - b.y) > 0.1) out.push(g.y > b.y ? "up" : "down");
    return out;
  },
};
