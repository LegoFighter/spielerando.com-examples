/* The shop, playable: a market stall with potions, ropes and a lantern. Buy one, sell one back. What
   a thing costs, what the shop pays for it, whether a purchase goes through and what goes back on the
   shelf are this blueprint's reference code, with its own prices and stock. The stall, the second
   beekeeper behind the counter and the new market day that starts once the purse cannot buy anything
   are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, type Pixels, W, block, digits, digitsWidth, draw, frame, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, bagCount, initialState, reduce, sellValue } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const COUNTER = 84;
const KEEPER_X = 72;
const SHOW = 40;
const NIGHT = 90; // ticks of dusk before a new market day

const ROPE = make(`
..oooo..
.oyyyyo.
oyoooyyo
oyo..oyo
oyyooyyo
.oyyyyo.
..oooo..
`)[0];
const LANTERN = make(`
...k...
..k.k..
.kkkkk.
.kyyyk.
.kywyk.
.kyyyk.
.kyyyk.
.kkkkk.
`)[0];

/** The goods in the order they stand on the counter, with where their group starts and how far apart they stand. */
const GOODS: { id: string; picture: Pixels; x: number; gap: number }[] = [
  { id: "potion", picture: sprite("potion"), x: 108, gap: 6 },
  { id: "rope", picture: ROPE, x: 148, gap: 7 },
  { id: "lantern", picture: LANTERN, x: 182, gap: 8 },
];
/** The buttons the poster's script taps, in order: a button, or a number of ticks to wait. Three potions bought and sold
    straight back, the lantern tried with too little in the purse, then a rope bought and sold until the purse is spent. */
const SCRIPT: (Button | number)[] = [
  20, "a", "a", "a", 10, "b", "b", "b", 30,
  "right", "right", "a", 30, "left",
  "a", "b", "a", "b", "a", "b", "a", "b", "a", "b",
];
const BEAT = 18;
const SCRIPT_TICKS: number[] = [];
{
  let at = 0;
  for (const step of SCRIPT) {
    if (typeof step === "number") at += step;
    else {
      SCRIPT_TICKS.push(at);
      at += BEAT;
    }
  }
}
const SCRIPT_BUTTONS = SCRIPT.filter((step): step is Button => typeof step !== "number");
const groupWidth = (g: (typeof GOODS)[number]) => g.gap * 4 + g.picture.width;
const cheapest = (shop: State) => Math.min(...Object.values(shop.prices));

interface World {
  shop: State;
  cursor: number;
  tick: number;
  /** The last trade: what it did to the coins, which good, and for how long that shows. */
  last: { good: string; outcome: string; change: number; left: number };
  /** A thing on its way between counter and beekeeper: 1 is to her, -1 back to the shelf. */
  fly: { good: string; way: number; left: number };
  /** Ticks of dusk: the purse can buy nothing and the bag is empty, so the day ends. */
  dusk: number;
  day: number;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a market stall with a striped awning, where a second beekeeper sells potions, ropes and a lantern. Each tag shows the price and, in green, what the shop pays back. She buys three potions, sells them straight back, and her purse at the top falls from 100 to 46 while the shelf is full again.",
      de: "Eine Imkerin als Pixel Art steht an einem Marktstand mit gestreiftem Dach, an dem eine zweite Imkerin Tränke, Seile und eine Laterne verkauft. Jedes Schild zeigt den Preis und in Grün, was der Stand zurückzahlt. Sie kauft drei Tränke, verkauft sie gleich zurück, und ihr Geldbeutel oben fällt von 100 auf 46, während das Regal wieder voll ist.",
    },
    caption: {
      en: "A potion costs 30 and sells back for 12, a rope 12 and 4, the lantern 50 and 20: the shop pays 40 percent, rounded down for each single thing. So buying and selling in a circle only ever loses coins, and what she sells goes back on the shelf.",
      de: "Ein Trank kostet 30 und bringt beim Verkauf 12, ein Seil 12 und 4, die Laterne 50 und 20: Der Stand zahlt 40 Prozent, für jedes einzelne Stück abgerundet. Kaufen und Verkaufen im Kreis kostet also immer nur Münzen, und was sie verkauft, kommt zurück ins Regal.",
    },
    try: {
      en: "Buy a rope and sell it, again and again: every round costs 8 coins, never less. Try the lantern with less than 50 in the purse: it stays on the shelf and no coin moves. Buy it, then try to buy a second one: the shelf is empty, so nothing happens.",
      de: "Kauf ein Seil und verkauf es, immer wieder: Jede Runde kostet 8 Münzen, nie weniger. Versuch die Laterne mit weniger als 50 im Beutel: Sie bleibt im Regal, und keine Münze bewegt sich. Kauf sie und versuch, eine zweite zu kaufen: Das Regal ist leer, also passiert nichts.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "pick a thing", de: "Ware wählen" },
    { buttons: ["a"], en: "buy one", de: "eins kaufen" },
    { buttons: ["b"], en: "sell one back", de: "eins verkaufen" },
  ],
  posterTicks: 552,

  start: () => ({ shop: initialState(P), cursor: 0, tick: 0, last: { good: "", outcome: "", change: 0, left: 0 }, fly: { good: "", way: 0, left: 0 }, dusk: 0, day: 0 }),

  step(w, input) {
    let { shop, cursor, day } = w;
    let last = { ...w.last, left: Math.max(0, w.last.left - 1) };
    let fly = { ...w.fly, left: Math.max(0, w.fly.left - 1) };
    if (input.pressed.right) cursor = Math.min(GOODS.length - 1, cursor + 1);
    if (input.pressed.left) cursor = Math.max(0, cursor - 1);
    const good = GOODS[cursor].id;
    if (input.pressed.a || input.pressed.b) {
      shop = reduce(shop, { type: input.pressed.a ? "buy" : "sell", item: good, count: 1 }, P);
      last = { good, outcome: shop.outcome, change: shop.change, left: SHOW };
      if (shop.outcome === "ok") fly = { good, way: input.pressed.a ? 1 : -1, left: 16 };
    }
    // a purse that cannot buy the cheapest thing and an empty bag: the day ends, and a new one starts with a full purse
    let dusk = shop.coins < cheapest(shop) && bagCount(shop.bag) === 0 ? w.dusk + 1 : 0;
    if (dusk >= NIGHT) {
      shop = initialState(P);
      cursor = 0;
      dusk = 0;
      day++;
      last = { good: "", outcome: "", change: 0, left: 0 };
    }
    return { shop, cursor, tick: w.tick + 1, last, fly, dusk, day };
  },

  draw(w, s) {
    const { shop } = w;
    sky(s, w.dusk > 0 ? "dusk" : "day", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "stone");
    draw(s, sprite("tree"), 14, GROUND - 18);
    draw(s, sprite("bush"), 34, GROUND - 5);

    // the stall: an awning, a back wall, the seller, and the counter in front of her
    rect(s, 100, 36, 136, COUNTER - 36, "t");
    for (let x = 100; x < 236; x += 12) rect(s, x, 36, 1, COUNTER - 36, "h");
    keeper(s, 214, COUNTER + 4, { pose: "stand", facing: -1, colors: { c: "p", y: "l", o: "g" }, arm: w.last.left > SHOW - 10 ? 1.8 : undefined });
    rect(s, 96, 24, 144, 12, "c");
    for (let x = 96; x < 240; x += 16) rect(s, x, 24, 8, 12, "r");
    for (let x = 96; x < 240; x += 8) rect(s, x + 1, 36, 6, 2, Math.floor((x - 96) / 8) % 2 === 0 ? "r" : "c");
    rect(s, 96, 23, 144, 1, "h");
    rect(s, 100, 38, 3, GROUND - 38, "h");
    rect(s, 233, 38, 3, GROUND - 38, "h");
    rect(s, 98, COUNTER, 140, 3, "h");
    rect(s, 100, COUNTER + 3, 136, GROUND - COUNTER - 3, "t");
    for (let x = 104; x < 234; x += 10) rect(s, x, COUNTER + 3, 1, GROUND - COUNTER - 3, "h");

    // the goods on the counter, as many as the shelf holds, with their tags: the price, and in green what the shop pays back
    GOODS.forEach((g, i) => {
      const count = Object.hasOwn(shop.stock, g.id) ? shop.stock[g.id] : 0;
      for (let n = 0; n < count; n++) draw(s, g.picture, g.x + n * g.gap, COUNTER - g.picture.height);
      const price = shop.prices[g.id];
      const back = sellValue(price, P);
      const tx = g.x + Math.floor(groupWidth(g) / 2) - 10;
      const refused = w.last.left > 0 && w.last.good === g.id && w.last.outcome === "refused";
      const blink = refused && Math.floor(w.tick / 5) % 2 === 0;
      panel(s, tx, COUNTER + 6, 20, 17, blink ? "p" : "c");
      digits(s, price, tx + 10 - Math.floor(digitsWidth(price) / 2), COUNTER + 9, "k");
      digits(s, back, tx + 10 - Math.floor(digitsWidth(back) / 2), COUNTER + 16, "g");
      if (i === w.cursor) frame(s, g.x - 3, COUNTER - 14, Math.max(groupWidth(g), 20) + 6, 38, "b");
    });

    // the buyer
    keeper(s, KEEPER_X, GROUND, { pose: "stand", facing: 1, arm: w.fly.left > 0 ? 1.7 : undefined });
    if (w.fly.left > 0) {
      const g = GOODS.find((x) => x.id === w.fly.good);
      if (g) {
        const t = w.fly.way > 0 ? 1 - w.fly.left / 16 : w.fly.left / 16;
        const fx = g.x + (KEEPER_X - g.x) * t;
        const fy = COUNTER - 12 + (GROUND - 30 - COUNTER + 12) * t - Math.sin(t * Math.PI) * 14;
        draw(s, g.picture, fx, fy);
      }
    }

    // the purse, with what the last trade did to it
    panel(s, 3, 3, 40, 15);
    draw(s, sprite("coin"), 6, 6);
    digits(s, shop.coins, 17, 8, shop.coins < cheapest(shop) ? "r" : "k");
    if (w.last.left > 0 && w.last.outcome === "refused") digits(s, "x", 46, 8, "r");
    if (w.last.left > 0 && w.last.change !== 0) {
      const text = w.last.change > 0 ? `+${w.last.change}` : String(w.last.change);
      digits(s, text, 46, 8 + Math.floor((SHOW - w.last.left) / 10), w.last.change > 0 ? "g" : "r");
    }
    // the bag: what she carries, and how much of the 20 that is
    panel(s, 64, 3, 84, 15);
    let at = 68;
    for (const g of GOODS) {
      const n = Object.hasOwn(shop.bag, g.id) ? shop.bag[g.id] : 0;
      if (n === 0) continue;
      draw(s, g.picture, at, 10 - Math.floor(g.picture.height / 2) + 1);
      at += g.picture.width + 1;
      digits(s, n, at, 8, "k");
      at += digitsWidth(n) + 5;
    }
    const load = `${bagCount(shop.bag)}/${P.bagLimit}`;
    digits(s, load, 144 - digitsWidth(load), 8, "m");
  },

  autoplay(tick) {
    const t = tick % 552;
    const i = SCRIPT_TICKS.findIndex((at) => t >= at && t < at + 4);
    return i >= 0 ? [SCRIPT_BUTTONS[i]] : [];
  },
};
