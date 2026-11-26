/* Ground pound, playable: the beekeeper drops from a high stone ledge and slams down. A slam from
   high up breaks the plank floor below and she tumbles on to the meadow; a slam from low down only
   sends a small shock wave. The pause in the air, the slam's speed, how far it fell and the stun
   after it are this blueprint's reference code. The ledge, the planks that break, the shock wave
   and the beetles it knocks over are the demo's own, sized by the drop the reference reports. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite, turned } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, dot, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 8; // pixels for one unit: a ledge 10 units up fits with the meadow under it
const BASE = 124; // the row of height 0, the meadow
const WALK = 4; // units a second: the demo's own
const LEDGE = [-2, 4, 10] as const;
const PLANKS = [3, 9, 3] as const;
const BREAKS = 5; // a slam that fell this far breaks the planks: the demo's own
const WAVE = 0.9; // the shock wave reaches this many units for each unit the slam fell: the demo's own
const CRACK = 12; // ticks the planks crack before they give way: the demo's own
const START = 1.5;
const HIVE = 13.5; // she walks into the hive here, and the next round starts on the ledge
const BEETLES = [10.8, 17, 21];

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  broken: boolean;
  /** Ticks until cracked planks give way, or 0. */
  crack: number;
  /** The last shock wave: where, how far it reaches, how far the slam fell, how old it is. */
  wave: { x: number; y: number; reach: number; drop: number; age: number };
  /** For each beetle: ticks it still lies on its back. */
  flipped: number[];
  knocked: number;
  rounds: number;
  again: boolean;
}

const floorAt = (w: Pick<World, "broken">, x: number) => {
  if (x < LEDGE[1]) return LEDGE[2];
  if (!w.broken && x >= PLANKS[0] && x < PLANKS[1]) return PLANKS[2];
  return 0;
};
const beetleX = (i: number, tick: number) => BEETLES[i] + Math.sin(tick / (50 + i * 13) + i * 2) * 0.8;
const begin = (): State => initialState(P, LEDGE[2]);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper steps off a high stone ledge, hangs still in the air for a moment, then slams straight down onto a plank floor. The planks break with a big shock wave, she sits dazed with stars round her head and then drops to the meadow. In the next round she slams from the low planks instead, and a much smaller wave knocks over only the nearest beetle.",
      de: "Eine Imkerin als Pixel Art tritt von einem hohen Felsvorsprung, schwebt einen Moment still in der Luft und kracht dann senkrecht auf einen Bretterboden. Die Bretter brechen mit einer großen Druckwelle, sie sitzt benommen mit Sternen um den Kopf und fällt dann auf die Wiese. In der nächsten Runde stampft sie von den niedrigen Brettern aus, und eine viel kleinere Welle wirft nur den nächsten Käfer um.",
    },
    caption: {
      en: "Press down at least 1 unit above the ground: she hangs for 0.15 seconds, then falls at 28 no matter how fast she fell before. The landing reports how far the slam fell, the number by the wave, and the wave grows with it. After it she is dazed for 0.3 seconds.",
      de: "Drück nach unten, wenn sie mindestens 1 Einheit über dem Boden ist: Sie hängt 0,15 Sekunden in der Luft und fällt dann mit 28, egal wie schnell sie vorher fiel. Die Landung meldet, wie tief der Stampfer fiel, die Zahl an der Welle, und die Welle wächst damit. Danach ist sie 0,3 Sekunden benommen.",
    },
    try: {
      en: "Walk off the ledge and press down right away: a long drop, a big number and the planks break. Walk off and land first, then step off the planks and press down: a small number and a small wave. Press down just above the ground: nothing happens, she simply lands.",
      de: "Geh über die Kante und drück gleich nach unten: ein tiefer Fall, eine große Zahl, und die Bretter brechen. Geh über die Kante und lande erst, dann tritt von den Brettern und drück nach unten: eine kleine Zahl und eine kleine Welle. Drück knapp über dem Boden nach unten: Nichts passiert, sie landet einfach.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["down"], en: "slam", de: "stampfen" },
  ],
  posterTicks: 489,

  start: () => ({ body: begin(), x: START, facing: 1, walk: 0, tick: 0, broken: false, crack: 0, wave: { x: 0, y: 0, reach: 0, drop: 0, age: 999 }, flipped: BEETLES.map(() => 0), knocked: 0, rounds: 0, again: false }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    const now = phase(before);
    // sideways only while walking or falling; a pound goes straight down, and a dazed beekeeper stands still
    const free = now === "ground" || now === "air";
    let x = Math.max(0.4, free ? w.x + move * WALK * TICK : w.x);
    // the side of the ledge is a wall from below
    if (floorAt(w, x) > before.y + 1e-6) x = w.x;
    const body = step(before, { pressed: input.pressed.down, floor: floorAt(w, x) }, P, TICK);
    let { wave, broken, knocked } = w;
    let crack = Math.max(0, w.crack - 1);
    if (w.crack === 1) broken = true;
    let flipped = w.flipped.map((left) => Math.max(0, left - 1));
    if (body.impact > 0) {
      // the drop the reference reports sizes the wave; a big one cracks the planks under her, and they give way
      wave = { x, y: body.y, reach: body.impact * WAVE, drop: body.impact, age: 0 };
      if (body.y === PLANKS[2] && body.impact >= BREAKS) crack = CRACK;
      flipped = flipped.map((left, i) => {
        if (body.y > 0.01 || left > 0 || Math.abs(beetleX(i, tick) - x) > wave.reach) return left;
        knocked++;
        return 120;
      });
    } else wave = { ...wave, age: wave.age + 1 };
    const next: World = { ...w, body, x, facing: move !== 0 ? move : w.facing, walk: body.grounded && free ? stepPhase(w.walk, (x - w.x) * UNIT) : w.walk, tick, broken, crack, wave, flipped, knocked, again: false };
    // into the hive: up on the ledge again, with new planks
    if (x > HIVE) return { ...next, body: begin(), x: START, broken: false, crack: 0, rounds: w.rounds + 1, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    const px = (u: number) => Math.round(u * UNIT);
    const row = (h: number) => Math.round(BASE - h * UNIT);
    draw(s, sprite("tree"), px(24), row(0) - 18);
    draw(s, sprite("hive"), px(HIVE) - 7, row(0) - 10);
    draw(s, sprite("bush"), px(27), row(0) - 5);
    draw(s, sprite("flower"), px(15.5), row(0) - 7);
    block(s, 0, row(0), W, H - row(0), "grass");
    // the planks on their posts, or what is left of them
    const pl = px(PLANKS[0]);
    const pw = px(PLANKS[1] - PLANKS[0]);
    for (const post of [pl + 2, pl + pw - 4]) rect(s, post, row(PLANKS[2]) + 3, 2, row(0) - row(PLANKS[2]) - 3, "h");
    if (!w.broken) {
      rect(s, pl, row(PLANKS[2]), pw, 3, "t");
      for (let k = pl + 7; k < pl + pw; k += 8) rect(s, k, row(PLANKS[2]), 1, 3, "h");
      // cracking: dark splits that open wider until the planks give way
      if (w.crack > 0) for (let k = 0; k < 4; k++) rect(s, px(w.wave.x) - 9 + k * 6, row(PLANKS[2]), 1 + Math.floor((CRACK - w.crack) / 5), 3, "k");
    } else {
      rect(s, pl, row(PLANKS[2]), 6, 3, "t");
      rect(s, pl + pw - 6, row(PLANKS[2]), 6, 3, "t");
      if (w.wave.age < 40) for (let k = 0; k < 6; k++) rect(s, pl + 8 + k * 9, row(PLANKS[2]) + 4 + Math.round(w.wave.age * w.wave.age * 0.04) + (k % 3) * 3, 5, 2, "t");
    }
    block(s, px(LEDGE[0]), row(LEDGE[2]), px(LEDGE[1] - LEDGE[0]), row(0) - row(LEDGE[2]), "stone");
    BEETLES.forEach((_, i) => {
      const bx = px(beetleX(i, w.tick)) - 6;
      if (w.flipped[i] > 0) draw(s, turned(sprite("beetle"), 2), bx, row(0) - 8);
      else draw(s, sprite("beetle", Math.floor(w.tick / 8)), bx, row(0) - 8, { flip: Math.cos(w.tick / (50 + i * 13) + i * 2) < 0 });
    });

    const mode = phase(w.body);
    const x = px(w.x);
    const feet = row(w.body.y);
    keeper(s, x, feet, { phase: w.walk, facing: w.facing, pose: mode === "ground" ? "walk" : mode === "air" ? "air" : "crouch" });
    if (mode === "pause") for (const [dx, dy] of [[-9, -20], [8, -20], [-11, -10], [10, -10]]) dot(s, x + dx, feet + dy, "w");
    if (mode === "slam") for (let k = 0; k < 4; k++) rect(s, x - 6 + k * 4, feet - 30 - (k % 2) * 6, 1, 8, "w");
    if (mode === "stunned") for (let k = 0; k < 3; k++) {
      const a = w.tick / 6 + (k * Math.PI * 2) / 3;
      const sx = Math.round(x + Math.cos(a) * 8);
      const sy = Math.round(feet - 22 + Math.sin(a) * 2);
      rect(s, sx - 1, sy, 3, 1, "o");
      rect(s, sx, sy - 1, 1, 3, "o");
    }
    // the shock wave, as wide as the drop allows, and the drop itself
    if (w.wave.age < 24) {
      const r = (w.wave.reach * UNIT * Math.min(1, (w.wave.age + 1) / 10));
      const wy = row(w.wave.y);
      for (const [share, ink] of [[1, "o"], [0.6, "y"]] as const) {
        for (let k = 0; k < 28; k++) {
          const a = Math.PI * (k / 27);
          if (k % 2 === 0) rect(s, px(w.wave.x) + Math.cos(a) * r * share, wy - 1 - Math.sin(a) * r * share * 0.5, 2, 1, ink);
        }
      }
      const text = w.wave.drop.toFixed(1);
      digits(s, text, px(w.wave.x) - Math.floor(digitsWidth(text) / 2), wy - 36, "k");
    }

    // beetles knocked over
    panel(s, W - 36, 3, 33, 13);
    draw(s, turned(sprite("beetle"), 2), W - 33, 5);
    digits(s, w.knocked, W - 17, 7, "k");
  },

  state: (w) => phase(w.body),

  restarted: (w) => w.again,

  autoplay(_tick, w) {
    const b = w.body;
    const mode = phase(b);
    const x = w.x;
    const high = w.rounds % 2 === 0; // one round slams from the ledge, the next from the planks
    if (mode === "pause" || mode === "slam" || mode === "stunned") return [];
    if (w.tick % 600 < 30 && w.rounds === 0) return [];
    if (high) {
      if (mode === "air" && b.y > LEDGE[2] - 1 && x > LEDGE[1] + 0.8) return ["down"];
      return b.grounded || x < LEDGE[1] + 0.8 ? ["right"] : [];
    }
    // walk off the ledge, land on the planks, walk off their end and slam from there
    if (mode === "air" && x > PLANKS[1] && b.y < PLANKS[2] - 0.2 && b.y > 1.5) return ["down"];
    return ["right"];
  },
};
