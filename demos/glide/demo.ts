/* Glide, playable: the beekeeper steps off a tall cliff and opens a big leaf to drift over a pond to
   the meadow with the hive. Whether a press opens the leaf, how the fall eases down to a slow drift
   and how long the leaf carries her are this blueprint's reference code. The cliff, the pond, the
   leaf and walking sideways are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, keycap, panel, rect, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 8; // pixels for one unit: a whole glide drops about 7.5 units, so the cliff is 10 high and still fits
const BASE = 114; // the row of height 0, the meadow
const WALK = 4; // units a second, on the ground and in the air: the demo's own
const CLIFF = [-2, 6, 10] as const;
const POND = [6, 16] as const;
const BED = -3;
const START = 2;
const HIVE = 21.5; // she walks into the hive here, and the next try starts on the cliff

const leaf = make(`
......gggg......
...gggllllggg...
.ggllllllllllgg.
gllllgllllgllllg
g...g......g...g
`)[0];

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  flights: number;
  splashes: number;
  splash: { x: number; left: number };
  /** For the poster: whether she holds the button from the cliff top this round. */
  rounds: number;
  held: boolean;
  again: boolean;
}

const floorAt = (x: number) => (x < CLIFF[1] ? CLIFF[2] : x < POND[1] ? BED : 0);
const begin = (): State => initialState(P, CLIFF[2]);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper steps off a tall cliff over a pond. Holding a big green leaf over her head, she drifts slowly down and across to a meadow with a hive, while a green bar at the top runs down. When the bar is empty the leaf is gone and she drops the last bit. In the next try she keeps the button down from the cliff top, no leaf opens, and she falls into the pond.",
      de: "Eine Imkerin als Pixel Art tritt von einer hohen Klippe über einem Teich. Mit einem großen grünen Blatt über dem Kopf schwebt sie langsam hinunter und hinüber zu einer Wiese mit einem Bienenstock, während oben ein grüner Balken abläuft. Ist der Balken leer, ist das Blatt weg, und sie fällt das letzte Stück. Beim nächsten Versuch hält sie den Knopf schon oben auf der Klippe gedrückt, kein Blatt geht auf, und sie fällt in den Teich.",
    },
    caption: {
      en: "A fresh press while falling opens the leaf, and the fall eases down to 3 units a second instead of stopping dead. She has 2.5 seconds of gliding until she next stands on the ground, and letting go does not fill it up again.",
      de: "Ein neuer Druck im Fallen öffnet das Blatt, und der Fall wird sanft auf 3 Einheiten pro Sekunde gebremst, statt schlagartig zu stoppen. Sie hat 2,5 Sekunden Gleiten, bis sie wieder auf dem Boden steht, und Loslassen füllt sie nicht wieder auf.",
    },
    try: {
      en: "Walk off the cliff, then press and hold: the leaf opens and you drift. Let go for a moment and press again: the bar at the top has not grown back. Hold the button already before the edge: nothing opens, because only a new press starts a glide.",
      de: "Geh über die Klippe, dann drück und halt: Das Blatt geht auf, und du schwebst. Lass kurz los und drück wieder: Der Balken oben ist nicht nachgewachsen. Halt den Knopf schon vor der Kante: Nichts geht auf, denn nur ein neuer Druck startet das Gleiten.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, steer", de: "gehen, lenken" },
    { buttons: ["a"], en: "glide while held", de: "gleiten, solange gehalten" },
  ],
  posterTicks: 426,

  start: () => ({ body: begin(), x: START, facing: 1, walk: 0, tick: 0, flights: 0, splashes: 0, splash: { x: 0, left: 0 }, rounds: 0, held: false, again: false }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    // the bank of the meadow is a wall from the pond: the demo's own
    let x = Math.max(0.4, w.x + move * WALK * TICK);
    if (floorAt(x) > before.y + 1e-6) x = w.x;
    const body = step(before, { pressed: input.pressed.a, held: input.held.a, floor: floorAt(x) }, P, TICK);
    const next: World = {
      ...w,
      body,
      x,
      facing: move !== 0 ? move : w.facing,
      walk: body.grounded ? stepPhase(w.walk, move * WALK * TICK * UNIT) : w.walk,
      tick,
      splash: before.y >= 0 && body.y < 0 && x < POND[1] ? { x, left: 30 } : { x: w.splash.x, left: Math.max(0, w.splash.left - 1) },
      held: input.held.a,
      again: false,
    };
    // in the pond: back up on the cliff
    if (body.y < -1.2) return { ...next, body: begin(), x: START, splashes: w.splashes + 1, rounds: w.rounds + 1, again: true };
    // across and home to the hive: back up on the cliff for another go
    if (x > HIVE) return { ...next, body: begin(), x: START, flights: w.flights + 1, rounds: w.rounds + 1, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    const px = (u: number) => Math.round(u * UNIT);
    const row = (h: number) => Math.round(BASE - h * UNIT);
    draw(s, sprite("tree"), px(24), row(0) - 18);
    draw(s, sprite("hive"), px(HIVE) - 7, row(0) - 10);
    draw(s, sprite("flower"), px(18.5), row(0) - 7);
    draw(s, sprite("bush"), px(27), row(0) - 5);
    block(s, px(POND[1]), row(0), W - px(POND[1]), H - row(0), "grass", px(POND[1]));
    const mode = phase(w.body);
    const feet = row(w.body.y);
    const x = px(w.x);
    keeper(s, x, feet, { phase: w.walk, facing: w.facing, pose: w.body.grounded ? "walk" : "air", arm: mode === "glide" ? Math.PI : undefined });
    if (mode === "glide") {
      rect(s, x, feet - 30, 1, 10, "t");
      draw(s, leaf, x - 8, feet - 33);
    }
    // the pond in front of her, so it can swallow her, and the cliff
    water(s, px(POND[0]), row(0) + 4, px(POND[1] - POND[0]), H - row(0) - 4, w.tick);
    block(s, px(CLIFF[0]), row(CLIFF[2]), px(CLIFF[1] - CLIFF[0]), H - row(CLIFF[2]), "stone");
    if (w.splash.left > 0) {
      const up = 30 - w.splash.left;
      for (const d of [-1, 1]) draw(s, sprite("drop"), px(w.splash.x) - 2 + d * (3 + up), row(0) - 2 - Math.round(up * 0.8 - up * up * 0.025));
    }

    // the glide time left, the button, flights made and splashes
    panel(s, W - 84, 3, 81, 14);
    draw(s, leaf, W - 81, 7);
    bar(s, W - 63, 7, 40, 6, w.body.glideLeft / P.glideTime, mode === "glide" ? "l" : "g");
    keycap(s, W - 18, 6, w.held);
    panel(s, W - 84, 19, 81, 13);
    draw(s, sprite("hive"), W - 81, 21);
    digits(s, w.flights, W - 64, 24, "k");
    draw(s, sprite("drop"), W - 42, 22);
    digits(s, w.splashes, W - 34, 24, "k");
  },

  state: (w) => phase(w.body),

  restarted: (w) => w.again,

  autoplay(tick, w) {
    const b = w.body;
    const t = tick % 600;
    if (b.grounded && w.x < START + 0.1 && t < 20) return [];
    // every other try she holds the button from the cliff top: no glide, and into the pond
    const stubborn = w.rounds % 2 === 1;
    if (b.grounded) return w.x < CLIFF[1] && stubborn && w.x > CLIFF[1] - 1.5 ? ["right", "a"] : ["right"];
    if (stubborn) return ["right", "a"];
    // a moment into the fall, a fresh press, then hold it until the leaf is spent
    if (phase(b) === "air") return b.vy < -4 && !w.held ? ["right", "a"] : ["right"];
    return phase(b) === "glide" ? ["right", "a"] : ["right"];
  },
};
