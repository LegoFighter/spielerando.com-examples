/* Item stacking, playable: things drop from the orchard trees, and the beekeeper catches them in the
   basket on her head. The basket has eight places along the top, each with a bar for how full its
   stack is: coins pile up to 40, apples to 16, a sword takes a place alone. Where a catch goes, what
   does not fit and what tidying does are this blueprint's reference code. The trees, the falling and
   the walking are the demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, type Pixels, bar, block, digits, digitsWidth, disc, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Slot, type State, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 114;
/** The height at which the basket on her head catches. */
const CATCH_Y = GROUND - 32;
const TOP_Y = 38;
const SPEED = 1.5;
/** How long a day is: then the basket is carried home and a new day starts with the morning's basket. */
const DAY = 1800;

/** Each thing brings its own limit; apples bring none, so they get the blueprint's default. */
const LIMITS: Record<string, number | undefined> = { coin: 40, apple: undefined, sword: 1, potion: 5 };
/** What falls, in turn, how many at once, and where. */
const FALLS: [string, number, number][] = [["coin", 5, 150], ["apple", 3, 96], ["sword", 1, 60], ["coin", 5, 130], ["sword", 1, 176], ["potion", 2, 120], ["apple", 3, 70], ["coin", 5, 160], ["apple", 3, 112], ["sword", 1, 40]];
const EVERY = 66;

const PICTURES: Record<string, Pixels> = { coin: sprite("coin"), apple: sprite("apple"), sword: sprite("sword"), potion: sprite("potion") };
const BASKET = make(`
.tttttttttttt.
thyhyhyhyhyhyt
tyhyhyhyhyhyht
.thyhyhyhyhyt.
..tttttttttt..
`)[0];

interface Falling {
  item: string;
  count: number;
  x: number;
  y: number;
}
interface Heap {
  item: string;
  count: number;
  x: number;
  /** Ticks it has lain on the ground. */
  age: number;
}

interface World {
  basket: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  dropped: number;
  falling: Falling[];
  heaps: Heap[];
  /** The last catch or pick-up: what went in and what did not, and how long ago. */
  catch: { item: string; took: number; left: number; t: number } | null;
  /** Ticks since the basket was tidied. */
  tidied: number;
}

/** The morning's basket: a few stacks, some unfinished, spread out with gaps. */
function morning(): State {
  const s = (item: string, count: number): Slot => ({ item, count, limit: LIMITS[item] ?? P.defaultLimit });
  return { slots: [s("apple", 10), null, s("coin", 38), s("apple", 10), s("sword", 1), s("coin", 10), null, s("apple", 5)], rejected: 0 };
}

const held = (basket: State) => basket.slots.reduce((sum, slot) => sum + (slot ? slot.count : 0), 0);

/** Hands a pile to the basket. The reference says how much did not fit; that much is left over. */
function offer(basket: State, item: string, count: number): { basket: State; took: number; left: number } {
  const before = held(basket);
  const next = reduce(basket, { type: "add", item, count, limit: LIMITS[item] }, P);
  return { basket: next, took: held(next) - before, left: next.rejected };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks under orchard trees with a basket on her head and catches coins, apples, swords and potions that drop from the leaves. Along the top, eight basket places show their stacks with a bar each. Two potions find no free place and land on the ground with a red number; she tidies the basket, the apple stacks pour together, a place comes free, and she picks the potions up.",
      de: "Eine Imkerin als Pixel Art geht mit einem Korb auf dem Kopf unter Obstbäumen und fängt Münzen, Äpfel, Schwerter und Tränke, die aus dem Laub fallen. Oben zeigen acht Plätze im Korb ihre Stapel, jeder mit einem Balken. Zwei Tränke finden keinen freien Platz und landen mit einer roten Zahl am Boden; sie räumt den Korb auf, die Apfelstapel fließen zusammen, ein Platz wird frei, und sie hebt die Tränke auf.",
    },
    caption: {
      en: "Each thing brings its limit: coins 40, potions 5, a sword 1, apples the default of 16. A catch first tops up unfinished stacks, then opens a free place. What does not fit stays on the ground with its number, never lost.",
      de: "Jedes Ding bringt seine Grenze mit: Münzen 40, Tränke 5, ein Schwert 1, Äpfel den Standard von 16. Ein Fang füllt erst angefangene Stapel auf, dann öffnet er einen freien Platz. Was nicht passt, bleibt mit seiner Zahl am Boden, nie verloren.",
    },
    try: {
      en: "Catch the first 5 coins: the stack of 38 goes to 40 and the stack of 10 to 13, and the empty place between stays empty. Catch two swords: each takes a place of its own. When things land on the ground, tidy the basket and walk over them.",
      de: "Fang die ersten 5 Münzen: Der Stapel mit 38 geht auf 40 und der mit 10 auf 13, und der leere Platz dazwischen bleibt leer. Fang zwei Schwerter: Jedes nimmt einen eigenen Platz. Landet etwas am Boden, räum den Korb auf und lauf darüber.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "tidy the basket", de: "Korb aufräumen" },
  ],
  posterTicks: 600,

  start: () => ({ basket: morning(), x: 120, facing: 1, walk: 0, tick: 0, dropped: 0, falling: [], heaps: [], catch: null, tidied: 99 }),

  step(w, input) {
    const tick = w.tick + 1;
    if (tick % DAY === 0) return { ...demo.start(), tick };
    const move = (input.held.right ? SPEED : 0) - (input.held.left ? SPEED : 0);
    const x = Math.max(10, Math.min(W - 10, w.x + move));
    let { basket, dropped } = w;
    let caught = w.catch && w.catch.t < 50 ? { ...w.catch, t: w.catch.t + 1 } : null;
    let tidied = Math.min(99, w.tidied + 1);
    if (input.pressed.b) {
      basket = reduce(basket, { type: "tidy" }, P);
      tidied = 0;
    }

    // things fall from the leaves; the basket catches what comes down over it, the rest lands on the ground
    const heaps = w.heaps.map((h) => ({ ...h, age: h.age + 1 }));
    const falling: Falling[] = [];
    for (const f of w.falling) {
      const y = f.y + 0.9;
      if (y >= CATCH_Y && f.y < CATCH_Y && Math.abs(f.x - x) <= 10) {
        const got = offer(basket, f.item, f.count);
        basket = got.basket;
        caught = { item: f.item, took: got.took, left: got.left, t: 0 };
        if (got.left > 0) heaps.push({ item: f.item, count: got.left, x: Math.round(x + 10), age: 0 });
      } else if (y >= GROUND - 8) heaps.push({ item: f.item, count: f.count, x: Math.round(f.x), age: 0 });
      else falling.push({ ...f, y });
    }
    if (tick % EVERY === 20) {
      const [item, count, at] = FALLS[dropped % FALLS.length];
      falling.push({ item, count, x: at, y: TOP_Y });
      dropped++;
    }

    // walking over a heap picks up as much of it as the basket can take
    let left: Heap[] = heaps;
    if (move !== 0) {
      left = [];
      for (const h of heaps) {
        if (Math.abs(h.x - x) > 5) {
          left.push(h);
          continue;
        }
        const got = offer(basket, h.item, h.count);
        basket = got.basket;
        if (got.took > 0) caught = { item: h.item, took: got.took, left: got.left, t: 0 };
        if (got.left > 0) left.push({ ...h, count: got.left });
      }
    }
    return { basket, x, facing: move !== 0 ? Math.sign(move) : w.facing, walk: stepPhase(w.walk, move), tick, dropped, falling, heaps: left, catch: caught, tidied };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 40);
    // the orchard: trunks, and the leaves along the top that things drop from
    for (const tx of [22, 118, 214]) rect(s, tx, 40, 5, GROUND - 40, "t");
    for (let i = 0; i < 16; i++) disc(s, i * 16 + 6, 38 + (i % 2) * 3, 11, "g");
    for (let i = 0; i < 16; i++) disc(s, i * 16 + 10, 34 + (i % 3), 4, "l");
    block(s, 0, GROUND, W, H - GROUND, "grass");

    for (const h of w.heaps) {
      const pic = PICTURES[h.item];
      draw(s, pic, h.x - Math.floor(pic.width / 2), GROUND - pic.height);
      digits(s, h.count, h.x - Math.floor(digitsWidth(h.count) / 2), GROUND - pic.height - 7, "r");
    }
    for (const f of w.falling) {
      const pic = PICTURES[f.item];
      draw(s, pic, f.x - Math.floor(pic.width / 2), f.y - pic.height);
      if (f.count > 1) digits(s, f.count, f.x + Math.ceil(pic.width / 2) + 1, f.y - pic.height, "k");
    }

    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: "walk", arm: 3.0 });
    draw(s, BASKET, w.x - 7, GROUND - 27);
    if (w.catch && w.catch.t < 40) {
      const rise = Math.floor(w.catch.t / 6);
      if (w.catch.took > 0) digits(s, `+${w.catch.took}`, w.x - 6, GROUND - 40 - rise, "g");
      if (w.catch.left > 0) digits(s, `x${w.catch.left}`, w.x + 6, GROUND - 40 - rise, "r");
    }

    // the basket's eight places: thing, count, and a bar for how full the stack is
    panel(s, 1, 1, W - 2, 30, "c", "k");
    w.basket.slots.forEach((stack, i) => {
      const x = 4 + i * 29;
      rect(s, x, 4, 27, 24, w.tidied < 16 ? "a" : stack ? "d" : "w");
      if (!stack) {
        rect(s, x + 1, 5, 25, 22, "c");
        return;
      }
      const pic = PICTURES[stack.item];
      draw(s, pic, x + 2, 5 + Math.floor((12 - pic.height) / 2));
      const full = stack.count >= stack.limit;
      digits(s, stack.count, x + 25 - digitsWidth(stack.count), 8, full ? "o" : "k");
      bar(s, x + 2, 20, 23, 6, stack.count / stack.limit, full ? "o" : "g");
    });
  },

  autoplay(_tick, w) {
    // walk under whatever comes down next; once something has lain on the ground for a while, tidy, then fetch it
    if (w.heaps.some((h) => h.age > 50) && w.tidied >= 99) return ["b"];
    const next = [...w.falling].sort((a, b) => b.y - a.y)[0];
    const goal = w.heaps.length > 0 && w.tidied < 99 && (!next || next.y < TOP_Y + 24) ? w.heaps[0].x : next ? next.x : 120;
    return Math.abs(goal - w.x) > 2 ? [goal > w.x ? "right" : "left"] : [];
  },
};
