/* Crafting, playable: three recipe cards hang over the beekeeper's workbench, and the shelf under
   them holds what she has. Pick a card and craft. Whether a recipe can be made, whether its result
   has room, and what is taken and given are this blueprint's reference code with its own example
   recipes. The heap of stones by the door, the shelf and the pictures are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { H, W, type Pixels, type Stage, digits, digitsWidth, draw, frame, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, EXAMPLE_RECIPES, type Outcome, type State, amount, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const FLOOR = 116;
const ITEMS = ["log", "plank", "handle", "stone", "pick"] as const;
/** The workshop at the start: two logs, a rack of planks with room for just 2 more, and 2 stones. */
const STOCK = { log: 2, plank: 97, handle: 0, stone: 2, pick: 0 };

const PICTURES: Record<string, Pixels> = {
  log: make(`
.tttttttd.
tthtttttdd
tttttttdyd
ttttthtdyd
tthttttddd
.tttttttd.
`)[0],
  plank: make(`
dddddddddd
yyyyyyyyyy
ddyddddydd
tttttttttt
`)[0],
  handle: make(`
......tt
.....tht
....tht.
...tht..
..tht...
.tht....
tht.....
tt......
`)[0],
  stone: sprite("rock"),
  pick: make(`
..mmmmm..
.meeeeem.
mm..t..mm
m...t...m
....t....
....t....
....t....
....h....
....h....
`)[0],
};
const BENCH = make(`
hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh
tttttttttttttttttttttttttttttttttttt
thtttttttttttttttttttttttttttttttthh
.th..............................th.
.th..............................th.
.th..............................th.
.th..............................th.
.th..............................th.
`)[0];
const RIGHT = turned(sprite("arrow"), 1);
const CROSS = make(`
rr...rr
.rr.rr.
..rrr..
.rr.rr.
rr...rr
`)[0];

const CARD_W = 74;
const CARD_H = 26;
const cardX = (i: number) => 6 + i * (CARD_W + 3);
const SHELF_Y = 52;
const slotX = (i: number) => 22 + i * 40;

interface World {
  shop: State;
  /** The recipe card the frame is on. */
  card: number;
  tick: number;
  /** What the last craft or fetch did, on which card, and how long ago. */
  fx: { kind: Outcome | "fetch"; card: number; t: number } | null;
  /** How each item's count changed with the last craft or fetch. */
  delta: Record<string, number>;
}

/** One line of a recipe card: count and picture, side by side. Returns the x after it. */
function line(s: Stage, x: number, y: number, count: number, item: string, warn: boolean): number {
  digits(s, count, x, y + 3, warn ? "r" : "k");
  const pic = PICTURES[item];
  const px = x + digitsWidth(count) + 2;
  if (warn) frame(s, px - 2, y - 1, pic.width + 4, 12, "r");
  draw(s, pic, px, y + 5 - Math.floor(pic.height / 2));
  return px + pic.width + 4;
}

function drawCard(w: World, s: Stage, i: number) {
  const r = EXAMPLE_RECIPES[i];
  const x = cardX(i);
  const lit = i === w.card;
  panel(s, x, 4, CARD_W, CARD_H, lit ? "a" : "c", lit ? "b" : "k");
  const fx = w.fx && w.fx.card === i && w.fx.t < 60 ? w.fx : null;
  const blink = Math.floor(w.tick / 6) % 2 === 0;
  let at = x + 5;
  for (const l of r.inputs) {
    // short: the line the stock cannot cover blinks
    const missing = fx?.kind === "short" && amount(l.item, r.inputs) > (w.shop.stock[l.item] ?? 0) && blink;
    at = line(s, at, 13, l.count, l.item, missing);
  }
  draw(s, RIGHT, at, 15);
  at += 9;
  for (const l of r.outputs) {
    // full: the result that would not fit blinks
    const over = fx?.kind === "full" && (w.shop.stock[l.item] ?? 0) - amount(l.item, r.inputs) + amount(l.item, r.outputs) > P.maxStock && blink;
    at = line(s, at, 13, l.count, l.item, over);
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a workbench under three recipe cards: a log makes four planks, two planks make a handle, a handle and three stones make a pick. A shelf below shows how many of each she has. A blue frame picks a card; refused crafts make a part of the card blink red, crafts that work show what was taken and given.",
      de: "Eine Imkerin als Pixel Art steht an einer Werkbank unter drei Rezeptkarten: Ein Stamm gibt vier Bretter, zwei Bretter geben einen Stiel, ein Stiel und drei Steine geben eine Spitzhacke. Ein Regal darunter zeigt, wie viel sie von allem hat. Ein blauer Rahmen wählt eine Karte. Bei abgelehnten Rezepten blinkt ein Teil der Karte rot, bei gelungenen sieht man, was genommen und gegeben wurde.",
    },
    caption: {
      en: "A craft is checked whole before anything moves: every ingredient must be there, and the result must fit under the limit of 99. Then all of it happens at once, or none of it does.",
      de: "Ein Rezept wird als Ganzes geprüft, bevor sich etwas bewegt: Jede Zutat muss da sein, und das Ergebnis muss unter die Grenze von 99 passen. Dann passiert alles auf einmal oder gar nichts.",
    },
    try: {
      en: "Cut a log while you hold 97 planks: refused, and the log stays, because 4 more would not fit. Make a handle first and try again. Try the pick with only 2 stones: the handle is not taken. Fetch a stone and it works.",
      de: "Säg einen Stamm, während du 97 Bretter hast: abgelehnt, und der Stamm bleibt, weil 4 mehr nicht passen. Mach zuerst einen Stiel und versuch es noch mal. Versuch die Spitzhacke mit nur 2 Steinen: Der Stiel wird nicht genommen. Hol einen Stein, und es klappt.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "pick a recipe", de: "Rezept wählen" },
    { buttons: ["a"], en: "craft", de: "herstellen" },
    { buttons: ["b"], en: "fetch a stone", de: "Stein holen" },
  ],
  posterTicks: 480,

  start: () => ({ shop: initialState(P, { ...STOCK }), card: 0, tick: 0, fx: null, delta: {} }),

  step(w, input) {
    let { shop, card, fx, delta } = w;
    const n = EXAMPLE_RECIPES.length;
    if (input.pressed.right) card = (card + 1) % n;
    if (input.pressed.left) card = (card + n - 1) % n;
    const before = shop.stock;
    if (input.pressed.a) {
      shop = reduce(shop, { type: "craft", recipe: EXAMPLE_RECIPES[card] }, P);
      fx = { kind: shop.outcome ?? "short", card, t: 0 };
    } else if (input.pressed.b) {
      shop = reduce(shop, { type: "gain", item: "stone", count: 1 }, P);
      fx = { kind: "fetch", card, t: 0 };
    } else if (fx) fx = { ...fx, t: fx.t + 1 };
    if (input.pressed.a || input.pressed.b) delta = Object.fromEntries(ITEMS.map((item) => [item, (shop.stock[item] ?? 0) - (before[item] ?? 0)]));
    return { shop, card, tick: w.tick + 1, fx, delta };
  },

  draw(w, s) {
    sky(s, "room");
    // a window with the meadow outside, the door with the heap of stones
    rect(s, 22, 78, 26, 20, "k");
    rect(s, 23, 79, 24, 18, "i");
    rect(s, 23, 91, 24, 6, "l");
    rect(s, 34, 79, 1, 18, "k");
    draw(s, sprite("door", 1), 214, FLOOR - 18);
    for (let i = 0; i < 4; i++) draw(s, sprite("rock"), 196 + (i % 2) * 6 - Math.floor(i / 2) * 3, FLOOR - 6 - Math.floor(i / 2) * 4);
    rect(s, 0, FLOOR, W, H - FLOOR, "h");
    rect(s, 0, FLOOR, W, 1, "t");
    for (let x = 0; x < W; x += 30) rect(s, x, FLOOR + 1, 1, H - FLOOR, "k");

    for (let i = 0; i < EXAMPLE_RECIPES.length; i++) drawCard(w, s, i);

    // the shelf: what she has, counted by the reference after every craft
    rect(s, 10, SHELF_Y + 15, 214, 3, "t");
    rect(s, 10, SHELF_Y + 18, 214, 1, "h");
    ITEMS.forEach((item, i) => {
      const x = slotX(i);
      const pic = PICTURES[item];
      draw(s, pic, x, SHELF_Y + 14 - pic.height);
      const count = w.shop.stock[item] ?? 0;
      const full = count >= P.maxStock;
      digits(s, count, x + pic.width + 3, SHELF_Y + 8, full ? "r" : "k");
      const d = w.delta[item] ?? 0;
      if (w.fx && w.fx.t < 50 && d !== 0) digits(s, d > 0 ? `+${d}` : String(d), x + pic.width + 3, SHELF_Y + 1 - Math.floor(w.fx.t / 10), d > 0 ? "g" : "r");
    });

    // the bench, and the beekeeper at it: hammering when a craft works, a shrug when it does not
    const fx = w.fx;
    const working = fx && fx.kind === "crafted" && fx.t < 24;
    const fetching = fx && fx.kind === "fetch" && fx.t < 30;
    draw(s, BENCH, 70, FLOOR - 8);
    keeper(s, fetching ? 116 + Math.min(fx.t, 15) * 5 - Math.max(0, fx.t - 15) * 5 : 116, FLOOR, { pose: fetching ? "walk" : "stand", phase: fetching ? fx.t / 8 : 0, facing: fetching && fx.t < 15 ? 1 : -1, arm: working ? (Math.floor(fx.t / 4) % 2 === 0 ? 2.6 : 1.5) : undefined });
    if (fx && fx.t < 60) {
      const r = EXAMPLE_RECIPES[fx.card];
      if (fx.kind === "crafted") {
        const pic = PICTURES[r.outputs[0].item];
        draw(s, pic, 86, FLOOR - 10 - pic.height - Math.min(8, fx.t / 2));
      } else if (fx.kind === "short" || fx.kind === "full") {
        if (Math.floor(w.tick / 6) % 2 === 0) draw(s, CROSS, 85, FLOOR - 20);
        // on the shelf, the thing that stopped it: an ingredient there is too little of, or a result with no room
        const r2 = EXAMPLE_RECIPES[fx.card];
        const stuck = fx.kind === "short"
          ? r2.inputs.filter((l) => amount(l.item, r2.inputs) > (w.shop.stock[l.item] ?? 0)).map((l) => l.item)
          : r2.outputs.filter((l) => (w.shop.stock[l.item] ?? 0) - amount(l.item, r2.inputs) + amount(l.item, r2.outputs) > P.maxStock).map((l) => l.item);
        for (const item of stuck) frame(s, slotX(ITEMS.indexOf(item as (typeof ITEMS)[number])) - 3, SHELF_Y - 1, 36, 17, "r");
      }
    }
  },

  autoplay(tick) {
    const script: [number, Button][] = [
      [30, "a"], // planks: no room for 4 more
      [96, "right"], [120, "a"], // a handle frees 2 places
      [180, "right"], [204, "a"], // the pick is short of a stone, and keeps its handle
      [270, "b"], // fetch one
      [306, "a"], // now it works
      [366, "left"], [380, "left"], [400, "a"], // and the planks fit, to exactly 99
    ];
    const hit = script.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};
