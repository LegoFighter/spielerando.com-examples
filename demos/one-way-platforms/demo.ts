/* One-way platforms, playable: three planks hang in a dark cave, one above the other, each with a
   torch to light. She jumps up through a plank from below and stands on it, and drops down through
   it with down plus jump. Whether a plank catches her, lets her pass or lets her drop is this
   blueprint's reference code. Walking, which plank is under her and the torches are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, block, digits, dot, draw, keycap, line, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 14; // pixels for one of the blueprint's units of height: a jump rises 2.25, just over one plank
const GROUND = 124; // the row of height 0, the cave floor
const WALK = 1.2; // pixels a tick, on a plank, on the floor and in the air: the demo's own
const BOOTS = 4; // half the width of her boots, pixels: she is over a plank while they overlap it
/** The planks: from, to in pixels, and the height of the top in units. Each is 1.8 above the one below. */
const PLANKS = [
  { from: 36, to: 124, top: 1.8, torch: 44 },
  { from: 104, to: 200, top: 3.6, torch: 192 },
  { from: 24, to: 112, top: 5.4, torch: 32 },
];
/** Where she jumps from to reach each plank: from the floor, from the first plank, from the second. */
const SPOTS = [64, 114, 108];
const START = 64;
const LOOP = 504; // the autoplay's round: three torches lit, down to the floor, dark again

interface World {
  body: State;
  x: number;
  facing: number;
  phase: number;
  tick: number;
  /** The plank she is dropping through, or -1: it stays the one that counts until the drop is over. */
  dropFrom: number;
  /** Which torches burn. */
  lit: boolean[];
  /** Rounds in which all three burned at once. */
  rounds: number;
  /** Ticks until the torches go out again after a round, or 0. */
  dusk: number;
  /** Ticks down has been held while standing on a plank: the autoplay's own count. */
  downFor: number;
  keys: { down: boolean; a: boolean };
}

const over = (x: number, p: (typeof PLANKS)[number]) => x + BOOTS > p.from && x - BOOTS < p.to;
/** The plank that counts this tick: the one she drops through, else the highest one under her boots. */
function plankAt(x: number, y: number, dropFrom: number): number {
  if (dropFrom >= 0 && over(x, PLANKS[dropFrom])) return dropFrom;
  let best = -1;
  PLANKS.forEach((p, i) => {
    if (over(x, p) && p.top <= y + 1e-9 && (best < 0 || p.top > PLANKS[best].top)) best = i;
  });
  return best;
}
const level = (w: World) => (w.body.grounded && w.body.onPlatform ? PLANKS.findIndex((p) => p.top === w.body.y) : -1);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper in a dark cave jumps up through three wooden planks hanging one above the other, lands on each one and lights the torch on it. With all three burning she stands on the top plank holding down, then drops down through it, lands on the plank below and drops through that one to the floor.",
      de: "Eine Imkerin als Pixel Art springt in einer dunklen Höhle durch drei übereinander hängende Holzplanken nach oben, landet auf jeder und zündet die Fackel darauf an. Als alle drei brennen, steht sie auf der obersten Planke und hält Runter gedrückt, lässt sich dann hindurchfallen, landet auf der Planke darunter und fällt durch diese auf den Boden.",
    },
    caption: {
      en: "A plank only catches her when her boots were on or above its top and she is coming down: on the way up she passes through. Down plus jump drops her through, and the plank ignores her until her boots are 0.3 units below it.",
      de: "Eine Planke fängt sie nur, wenn ihre Stiefel auf oder über ihr waren und sie nach unten fällt: Auf dem Weg nach oben geht sie hindurch. Runter plus Springen lässt sie durchfallen, und die Planke beachtet sie erst wieder, wenn ihre Stiefel 0,3 Einheiten darunter sind.",
    },
    try: {
      en: "Stand under a plank and jump: you pass through it and land on top. Hold down on a plank: nothing happens. Now press jump while you hold down: you drop through and land on whatever is below, not on the plank you just left.",
      de: "Stell dich unter eine Planke und spring: Du gehst hindurch und landest oben. Halt auf einer Planke Runter gedrückt: Nichts passiert. Drück jetzt Springen, während du Runter hältst: Du fällst hindurch und landest auf dem, was darunter ist, nicht auf der Planke, die du gerade verlassen hast.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump", de: "springen" },
    { buttons: ["down"], en: "with jump: drop through", de: "mit Springen: durchfallen" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, 0), x: START, facing: 1, phase: 0, tick: 0, dropFrom: -1, lit: [false, false, false], rounds: 0, dusk: 0, downFor: 0, keys: { down: false, a: false } }),

  step(w, input) {
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(8, Math.min(W - 8, w.x + dir * WALK));
    const counts = plankAt(x, w.body.y, w.dropFrom);
    const body = step(w.body, { pressed: input.pressed.a, down: input.held.down, ground: 0, platform: counts >= 0 ? PLANKS[counts].top : null }, P, TICK);
    const dropFrom = !body.dropping ? -1 : w.body.dropping ? w.dropFrom : counts;
    const lit = w.lit.slice();
    PLANKS.forEach((p, i) => {
      if (body.grounded && body.onPlatform && body.y === p.top && Math.abs(x - p.torch) < 10) lit[i] = true;
    });
    let { rounds, dusk } = w;
    // all three burning and she is back on the floor: a round, and after a moment the torches go out
    if (dusk === 0 && lit.every(Boolean) && body.grounded && !body.onPlatform) {
      rounds++;
      dusk = 40;
    } else if (dusk > 0) {
      dusk--;
      if (dusk === 0) lit.fill(false);
    }
    const standing = body.grounded && body.onPlatform;
    return {
      body,
      x,
      facing: dir !== 0 ? dir : w.facing,
      phase: body.grounded ? stepPhase(w.phase, x - w.x) : w.phase,
      tick: w.tick + 1,
      dropFrom,
      lit,
      rounds,
      dusk,
      downFor: standing && input.held.down ? w.downFor + 1 : 0,
      keys: { down: input.held.down, a: input.held.a },
    };
  },

  draw(w, s) {
    sky(s, "cave");
    const sy = (y: number) => GROUND - Math.round(y * UNIT);
    // the glow of the burning torches, behind everything
    PLANKS.forEach((p, i) => {
      if (!w.lit[i]) return;
      const cx = p.torch;
      const cy = sy(p.top) - 7;
      for (let y = cy - 18; y <= cy + 18; y++) for (let x = cx - 18; x <= cx + 18; x++) if ((x + y) % 2 === 0 && (x - cx) ** 2 + (y - cy) ** 2 <= 18 * 18) dot(s, x, y, "n");
    });
    block(s, 0, GROUND, W, H - GROUND, "stone");
    PLANKS.forEach((p, i) => {
      const top = sy(p.top);
      // two ropes up into the dark, and the plank: thin, so it is plain there is nothing to bump into from below
      line(s, p.from + 4, top, p.from + 4, 0, "h");
      line(s, p.to - 5, top, p.to - 5, 0, "h");
      block(s, p.from, top, p.to - p.from, 3, "wood", p.from);
      const torch = sprite("torch", Math.floor(w.tick / 10) + i);
      draw(s, w.lit[i] ? torch : recolor(torch, { o: "n", y: "m" }), p.torch - 2, top - 10);
    });

    const feet = sy(w.body.y);
    const now = phase(w.body);
    const pose = now === "air" || now === "dropping" ? "air" : w.keys.down ? "crouch" : "walk";
    keeper(s, w.x, feet, { phase: w.phase, facing: w.facing, pose });
    // dropping through: the plank she left, lit under her boots until it counts again
    if (w.dropFrom >= 0) {
      const p = PLANKS[w.dropFrom];
      rect(s, Math.max(p.from, Math.round(w.x) - 7), sy(p.top), 14, 1, "y");
    }

    panel(s, 3, 3, 58, 13);
    pips(s, 7, 7, 3, w.lit.filter(Boolean).length, "o", "n");
    draw(s, sprite("star"), 30, 6);
    digits(s, w.rounds, 40, 7, "k");
    keycap(s, W - 23, 4, w.keys.down);
    draw(s, recolor(turned(sprite("arrow"), 2), { k: "w" }), W - 21, 5);
    keycap(s, W - 12, 4, w.keys.a);
    rect(s, W - 9, 7, 3, 3, w.keys.a ? "w" : "m");
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    const now = phase(w.body);
    if (now !== "ground" && now !== "platform") return [];
    const here = level(w);
    const want = w.lit.findIndex((l) => !l);
    const go = (x: number) => (Math.abs(w.x - x) <= 1 ? null : w.x < x ? "right" : "left");
    if (want >= 0 && w.dusk === 0) {
      // on the plank with the next unlit torch: walk to it
      if (here === want) {
        const way = go(PLANKS[want].torch);
        return way ? [way] : [];
      }
      // below it: to the spot under the next plank up, and jump (on the floor, after a short look at the dark first)
      if (here < 0 && w.tick % LOOP < 15) return [];
      const way = go(SPOTS[here + 1]);
      return way ? [way] : w.keys.a ? [] : ["a"];
    }
    // all three burn: hold down for a moment (nothing happens), then down plus jump, plank by plank
    if (here >= 0) {
      if (here === 0) {
        const way = go(80);
        if (way) return [way];
      }
      return w.downFor < (here === 2 ? 40 : 12) ? ["down"] : ["down", "a"];
    }
    const home = go(START);
    return home ? [home] : [];
  },
};
