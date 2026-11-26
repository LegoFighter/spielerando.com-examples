/* Mana pool, playable: a garden at dusk whose buds stay shut until the beekeeper charms them open for
   her bees. Whether a spell goes through, what it takes from the pool and how fast the pool refills,
   faster while she stands still, are this blueprint's reference code (step, phase). The buds, the
   two spells and their prices, the bees and the wilting are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dot, draw, line, panel, rect, ring, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const BUDS = [44, 70, 96, 122, 148, 174];
const SMALL = 30; // one bud
const BIG = 100; // the whole garden at once: only a full pool pays for it
const OPEN_TICKS = 540; // a bloom lasts this long, then the bud shuts again
const FLASH = 24;

const BUD = make(`
....l....
...lgl...
...ggg...
..lgggl..
...ggg...
....g....
....g....
....g....
..l.g....
...lg.l..
....gl...
`)[0];
const FLOWER = make(`
..v...v..
.vqv.vqv.
..vvyvv..
.vvyyyvv.
..vvyvv..
.vqv.vqv.
..v.g.v..
....g....
..l.g....
...lg.l..
....gl...
`)[0];
const ORB = recolor(sprite("potion"), { r: "v", p: "q" });

interface World {
  pool: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  tick: number;
  /** Ticks left that each bud stays open; 0 is shut. */
  open: number[];
  /** A spell's glow: where, how big, and how long it still shows; a fizzle is a spell the pool could not pay. */
  flash: { x: number; big: boolean; left: number; fizzle: boolean };
}

const nearestBud = (x: number) => BUDS.reduce((best, bx, i) => (Math.abs(bx - x) < Math.abs(BUDS[best] - x) ? i : best), 0);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks through a garden at dusk where six green buds stay shut. She points at a bud, a violet glow opens it into a flower, and the violet pool at the top drops by 30. With too little left, her spell only fizzles; standing still, the pool fills faster, and once it is full a big spell opens every bud at once and empties it.",
      de: "Eine Imkerin als Pixel Art geht in der Dämmerung durch einen Garten, in dem sechs grüne Knospen geschlossen bleiben. Sie zeigt auf eine Knospe, ein violetter Schimmer öffnet sie zur Blüte, und der violette Vorrat oben sinkt um 30. Ist zu wenig übrig, verpufft der Zauber nur; im Stehen füllt sich der Vorrat schneller, und ist er voll, öffnet ein großer Zauber alle Knospen auf einmal und leert ihn.",
    },
    caption: {
      en: "A bud costs 30, the whole garden 100, and a spell takes its full price or does not happen. The pool refills 4 a second while she walks and 2.5 times as fast while she stands still, never in the moment of a spell.",
      de: "Eine Knospe kostet 30, der ganze Garten 100, und ein Zauber nimmt den vollen Preis oder findet nicht statt. Der Vorrat füllt sich im Gehen um 4 pro Sekunde und im Stehen 2,5-mal so schnell, nie im Moment eines Zaubers.",
    },
    try: {
      en: "Open three buds in a row and try a fourth with less than 30: it fizzles and the pool keeps what it had. Walk, then stand still, and watch the pool fill faster. Try the whole garden at 99: nothing; at 100 every bud opens and the pool is empty.",
      de: "Öffne drei Knospen hintereinander und versuch eine vierte mit weniger als 30: Es verpufft, und der Vorrat behält, was er hatte. Geh, bleib dann stehen und sieh, wie er sich schneller füllt. Versuch den ganzen Garten bei 99: nichts; bei 100 öffnet sich jede Knospe, und der Vorrat ist leer.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "open a bud, 30", de: "Knospe öffnen, 30" },
    { buttons: ["b"], en: "open the garden, 100", de: "Garten öffnen, 100" },
  ],
  posterTicks: 720,

  start: () => ({ pool: initialState(P), x: 24, facing: 1, walk: 0, moving: false, tick: 0, open: BUDS.map(() => 0), flash: { x: 0, big: false, left: 0, fizzle: false } }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(12, Math.min(W - 40, w.x + move));
    const bud = nearestBud(x);
    const reach = Math.abs(BUDS[bud] - x) < 14;
    // one spell a tick: the big one wins if both are pressed
    const cost = input.pressed.b ? BIG : input.pressed.a && reach ? SMALL : 0;
    const pool = step(w.pool, { cost, resting: move === 0 }, P, TICK);
    let open = w.open.map((left) => Math.max(0, left - 1));
    let flash = { ...w.flash, left: Math.max(0, w.flash.left - 1) };
    if (cost > 0) {
      const went = pool.spent > 0;
      if (went && cost === BIG) open = open.map(() => OPEN_TICKS);
      else if (went) open = open.map((left, i) => (i === bud ? OPEN_TICKS : left));
      flash = { x: cost === BIG ? x : BUDS[bud], big: cost === BIG, left: FLASH, fizzle: !went };
    }
    return { pool, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move), moving: move !== 0, tick, open, flash };
  },

  draw(w, s) {
    sky(s, "dusk");
    // the garden fence and the hive the bees come from
    for (let x = 4; x < W; x += 18) rect(s, x, GROUND - 22, 3, 22, "h");
    rect(s, 0, GROUND - 18, W, 2, "t");
    rect(s, 0, GROUND - 9, W, 2, "t");
    draw(s, sprite("hive"), W - 26, GROUND - 10);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    BUDS.forEach((bx, i) => {
      if (w.open[i] > 0) {
        draw(s, FLOWER, bx - 4, GROUND - 11);
        // a bee visits each open flower
        const a = (w.tick + i * 37) / 16;
        draw(s, sprite("bee", Math.floor(w.tick / 3) + i), bx - 3 + Math.cos(a) * 5, GROUND - 18 + Math.sin(a * 2), { flip: Math.cos(a) < 0 });
      } else draw(s, BUD, bx - 4, GROUND - 11);
    });

    const casting = w.flash.left > FLASH - 10 && !w.flash.fizzle;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.moving ? "walk" : "stand", arm: w.flash.left > FLASH - 12 ? 1.9 : undefined });
    if (w.flash.left > 0) {
      const k = 1 - w.flash.left / FLASH;
      if (w.flash.fizzle) {
        // the pool could not pay: a few grey sparks and nothing else
        for (let i = 0; i < 4; i++) dot(s, w.flash.x - 4 + i * 3, GROUND - 12 - k * 8 - (i % 2) * 2, "m");
      } else if (w.flash.big) {
        ring(s, w.flash.x, GROUND - 6, 8 + k * 150, "v");
        ring(s, w.flash.x, GROUND - 6, 6 + k * 150, "q");
      }
      else {
        ring(s, w.flash.x, GROUND - 5, 3 + k * 10, "v");
        line(s, Math.round(w.x) + w.facing * 4, GROUND - 14, w.flash.x, GROUND - 6, casting ? "q" : "v");
      }
    }

    // the pool, its prices, and the faster refill while she stands
    panel(s, 3, 3, 120, 27);
    draw(s, ORB, 6, 6);
    const now = phase(w.pool, P);
    bar(s, 16, 7, 70, 7, w.pool.mana / P.maxMana, "v", "z");
    digits(s, Math.floor(w.pool.mana), 90, 8, now === "empty" ? "r" : "k");
    if (!w.moving && now !== "full") digits(s, "x2.5", 104, 8, "g");
    // the two spells, lit while the pool can pay for them
    for (const [i, price] of [[0, SMALL], [1, BIG]] as const) {
      const x0 = 16 + i * 40;
      const can = w.pool.mana >= price;
      draw(s, can ? FLOWER : BUD, x0 - 2, 14);
      digits(s, price, x0 + 9, 18, can ? "v" : "m");
    }
    if (w.flash.left > 0 && w.flash.fizzle) digits(s, "x", 104 - digitsWidth("x"), 18, "r");
  },

  state: (w) => phase(w.pool, P),

  autoplay(tick, w) {
    // three buds, a fourth that fizzles, a long rest, the whole garden at 99 (nothing) and at 100
    const goTo = (target: number) => (Math.abs(w.x - target) > 0.5 ? [w.x < target ? "right" : "left"] : []);
    if (tick < 14) return [];
    for (let i = 0; i < 4; i++) {
      if (tick < 50 + i * 32) {
        const way = goTo(BUDS[i]) as ("left" | "right")[];
        return way.length > 0 ? way : ["a"];
      }
    }
    if (w.pool.mana >= 99 && w.pool.mana < 99.5 && w.flash.left === 0) return ["b"];
    if (w.pool.mana >= P.maxMana) return ["b"];
    return [];
  },
};
