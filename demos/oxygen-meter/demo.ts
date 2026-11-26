/* Oxygen meter, playable: honey jars lie on the bed of a lake where a cart tipped over, and the
   beekeeper dives for them. How fast her breath runs out under water, the short grace after a dip,
   the warning, when drowning hurts and how fast the air comes back are this blueprint's reference
   code (step, phase). The lake, the swimming, the jars, the hearts the drowning hits take and the
   start over after they are gone are the demo's own: the blueprint only reports the hits. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, disc, dither, dot, draw, panel, rect, ring, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const SURFACE = 46;
const BED = 126;
const SHELF_END = 64; // left of this the lake is shallow: she wades with her head in the air
const SHELF = 66; // the shallow bottom
const HEAD = 20; // from her feet to the top of her head
const SWIM = 0.4; // pixels a tick under water
const RISE = 0.25; // she floats up when no button is held
const JARS = [112, 150, 188, 222];
const HEALTH = 50;
const FAINT_TICKS = 120;
const BREATH = 13.3; // seconds of an earlier dive the poster begins after: it leaves 36 in the meter

interface World {
  air: State;
  x: number;
  /** Where her feet are. */
  y: number;
  facing: number;
  tick: number;
  jars: boolean[];
  found: number;
  health: number;
  hit: number;
  /** The tick of the last drowning hit, or -1. */
  lastHit: number;
  fainted: number;
  fresh: boolean;
}

function begin(): World {
  // she has just come up from a long dive: the reference drains the meter for it, then surfaces her
  const under = step(initialState(P), { submerged: true }, P, BREATH);
  const air = step(under, { submerged: false }, P, 0);
  return { air, x: 90, y: SURFACE + HEAD - 2, facing: 1, tick: 0, jars: JARS.map(() => true), found: 0, health: HEALTH, hit: 0, lastHit: -1, fainted: 0, fresh: false };
}

const floor = (x: number) => (x < SHELF_END ? SHELF : BED);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper dives into a lake for honey jars lying on its sandy bed. Ten bubbles at the top are her breath: under water they pop one after another, turn orange at the last quarter, and when none are left she loses a heart each second. She swims up, and the bubbles come back quickly in the air.",
      de: "Eine Imkerin als Pixel Art taucht in einem See nach Honiggläsern, die auf dem sandigen Grund liegen. Zehn Blasen oben sind ihr Atem: Unter Wasser platzt eine nach der anderen, im letzten Viertel werden sie orange, und ist keine mehr übrig, verliert sie jede Sekunde ein Herz. Sie schwimmt hoch, und an der Luft kommen die Blasen schnell zurück.",
    },
    caption: {
      en: "Under water the breath drains 5 a second after half a second of grace; at a quarter left the warning starts. At zero a hit of 10 lands every full second. In the air it comes back at 50 a second, and only her head counts, not her feet.",
      de: "Unter Wasser sinkt der Atem nach einer halben Sekunde Schonfrist um 5 pro Sekunde; bei einem Viertel beginnt die Warnung. Bei null trifft jede volle Sekunde ein Schlag von 10. An der Luft kommt er mit 50 pro Sekunde zurück, und es zählt nur ihr Kopf, nicht ihre Füße.",
    },
    try: {
      en: "Wade into the shallows on the left: your feet are wet, the bubbles stay. Bob your head under for a moment and up again: still nothing, that is the grace. Stay down past the orange bubbles and count: one heart a second, and the first only a full second after the last bubble.",
      de: "Wate links ins flache Wasser: Die Füße sind nass, die Blasen bleiben. Tauch den Kopf kurz unter und wieder auf: immer noch nichts, das ist die Schonfrist. Bleib unten, bis die Blasen orange sind, und zähl: ein Herz pro Sekunde, das erste erst eine volle Sekunde nach der letzten Blase.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "swim, wade", de: "schwimmen, waten" },
    { buttons: ["down"], en: "dive", de: "tauchen" },
    { buttons: ["up"], en: "swim up", de: "hochschwimmen" },
  ],
  posterTicks: 720,

  start: begin,

  step(w, input) {
    const tick = w.tick + 1;
    if (w.fainted > 0) {
      if (w.fainted >= FAINT_TICKS) return { ...begin(), tick, fresh: true };
      return { ...w, tick, fainted: w.fainted + 1, fresh: false };
    }
    const dx = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * (w.y - HEAD > SURFACE ? SWIM : 1);
    const x = Math.max(6, Math.min(W - 8, w.x + dx));
    const dy = input.held.down || input.held.up ? (input.held.down ? SWIM * 1.6 : 0) - (input.held.up ? 1 : 0) : -RISE;
    // she floats with her head just out of the water, and cannot go below the bottom
    const y = Math.max(SURFACE + HEAD - 2, Math.min(floor(x), w.y + dy));
    // only her head counts: the top of her hat below the surface
    const submerged = y - HEAD > SURFACE;
    const air = step(w.air, { submerged }, P, TICK);
    let { found, health, hit, lastHit } = w;
    const jars = w.jars.map((there, i) => {
      if (there && Math.abs(JARS[i] - x) < 6 && y >= BED - 2) {
        found++;
        return false;
      }
      return there;
    });
    // the jars come back for the next dive once she stands on the shore again
    const ashore = x < SHELF_END && !submerged;
    if (air.damage > 0) {
      health = Math.max(0, health - air.damage);
      hit = 30;
      lastHit = tick;
    } else hit = Math.max(0, hit - 1);
    return { air, x, y, facing: dx !== 0 ? Math.sign(dx) : w.facing, tick, jars: ashore ? JARS.map(() => true) : jars, found, health, hit, lastHit, fainted: health <= 0 ? 1 : 0, fresh: false };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 60);
    // the lake: shallow on the left, deep on the right, darker further down
    water(s, 0, SURFACE, W, H - SURFACE, w.tick);
    dither(s, 0, 86, W, BED - 86, "u", true);
    block(s, 0, SHELF, SHELF_END, H - SHELF, "sand");
    rect(s, SHELF_END, SHELF + 2, 4, BED - SHELF, "d");
    block(s, SHELF_END, BED, W - SHELF_END, H - BED, "sand");
    draw(s, sprite("bush"), 4, SURFACE - 5);
    // weed on the bed
    for (const wx of [80, 132, 170, 206]) for (let i = 0; i < 9; i++) dot(s, wx + Math.round(Math.sin((w.tick + i * 9 + wx) / 20) * 1.5), BED - 1 - i, "g");
    JARS.forEach((jx, i) => {
      if (w.jars[i]) draw(s, sprite("jar"), jx - 4, BED - 9);
    });

    const now = phase(w.air);
    const colors = w.fainted > 0 ? { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } as const : w.hit > 0 && Math.floor(w.tick / 4) % 2 === 0 ? { c: "p", s: "p" } as const : undefined;
    const swimming = w.y < floor(w.x);
    keeper(s, w.x, Math.round(w.y), { pose: w.fainted > 0 ? "crouch" : swimming ? "air" : "stand", facing: w.facing, colors });
    // floating: below the waterline she is seen through the water, with ripples to each side
    if (Math.round(w.y) - HEAD - 3 <= SURFACE && Math.round(w.y) > SURFACE) {
      dither(s, Math.round(w.x) - 9, SURFACE + 5, 18, Math.round(w.y) - SURFACE - 4, "b");
      const r = 7 + (Math.floor(w.tick / 10) % 3);
      rect(s, Math.round(w.x) - r - 3, SURFACE - 1, 3, 1, "w");
      rect(s, Math.round(w.x) + r + 1, SURFACE - 1, 3, 1, "w");
    }
    // bubbles from her mouth while her breath drains, bigger ones while she drowns
    if (now !== "air") {
      const draining = w.air.underFor > P.diveGrace;
      for (let i = 0; i < 3; i++) {
        const age = (w.tick + i * 13) % 40;
        const bx = Math.round(w.x) + w.facing * 3 + Math.round(Math.sin((w.tick + i * 20) / 6));
        const by = Math.round(w.y) - HEAD + 4 - age;
        if (by < SURFACE + 1 || !draining) continue;
        if (now === "drown") ring(s, bx, by, 2, "w");
        else dot(s, bx, by, "w");
      }
    }

    // her breath: ten bubbles, a quarter of them orange when the warning is on
    panel(s, 3, 3, 116, 14);
    const tenths = w.air.oxygen / (P.maxOxygen / 10);
    for (let i = 0; i < 10; i++) {
      const cx = 10 + i * 11;
      const fill = Math.max(0, Math.min(1, tenths - i));
      const ink = now === "drown" ? "r" : w.air.low ? "o" : "b";
      if (fill <= 0) {
        ring(s, cx, 10, 3, "e");
        continue;
      }
      disc(s, cx, 10, fill > 0.5 ? 3 : 2, w.air.low && Math.floor(w.tick / 10) % 2 === 0 ? "w" : ink);
      dot(s, cx - 1, 9, "w");
    }
    // hearts, as the demo keeps them, and the jars brought up
    panel(s, W - 76, 3, 73, 14);
    for (let i = 0; i < 5; i++) draw(s, sprite("heart", w.health >= (i + 1) * (HEALTH / 5) ? 0 : 1), W - 73 + i * 9, 7);
    draw(s, sprite("jar"), W - 26, 5);
    digits(s, w.found, W - 15, 8, "k");
  },

  state: (w) => phase(w.air),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    // down to the jars and along the bed, staying down past the warning until the first hit; then up to breathe
    const t = tick % 720;
    if (w.fainted > 0) return [];
    const hurt = w.lastHit > tick - t;
    if (!hurt && t < 600) {
      const target = JARS.findIndex((_, i) => w.jars[i]);
      const keys: ("down" | "left" | "right")[] = ["down"];
      if (target >= 0 && Math.abs(JARS[target] - w.x) > 1) keys.push(JARS[target] > w.x ? "right" : "left");
      return keys;
    }
    return w.y - HEAD > SURFACE - 4 ? ["up"] : [];
  },
};
