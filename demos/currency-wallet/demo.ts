/* Currency wallet, playable: market day. The beekeeper sells crates of honey from her cart and buys
   at the stall across the square: a new hive, a gem, a sack of flower seeds. What a sale brings in,
   what fits in the purse, whether a purchase goes through and what selling a thing back returns are
   this blueprint's reference code (reduce, phase). The cart, the stall, its prices and the coins
   that wait on the cart when the purse is full are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, frame, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const CRATE = 7000; // what a crate of honey sells for
const GOODS = [
  { item: "hive", price: 4000, x: 150 },
  { item: "gem", price: 5000, x: 182 },
  { item: "flower", price: 3000, x: 214 },
];
const CART_X = 34;
const spotX = (i: number) => (i === 0 ? CART_X : GOODS[i - 1].x);
const REFILL = 300; // ticks until the bees have filled the next crate
const SPEED = 3;

const CART = make(`
kkkkkkkkkkkkkkkkkkkk...
khtttttttttttttttthk...
khtthtttttthttttthhkkkk
khtttttttttttttthtthk..
khhhhhhhhhhhhhhhhhhhk..
kkkkkkkkkkkkkkkkkkkkk..
..kkk.........kkk......
.kmmmk.......kmmmk.....
.kmkmk.......kmkmk.....
.kmmmk.......kmmmk.....
..kkk.........kkk......
`)[0];

interface World {
  purse: State;
  spot: number;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  crates: number;
  refill: number;
  /** The goods she has bought, by name. */
  owned: string[];
  /** Coins of a sale that did not fit in the purse: they wait on the cart. */
  waiting: number;
  pop: { text: string; ink: "g" | "r" | "k"; left: number };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks across a market square between her cart of honey crates and a stall with a hive, a gem and a sack of flower seeds, each with a price. The coins in her purse are counted at the top up to 9999. When a sale would go over, the purse stops at 9999 and the rest waits as a stack of coins on the cart; a red x shows a purchase she cannot pay.",
      de: "Eine Imkerin als Pixel Art geht über einen Marktplatz zwischen ihrem Karren mit Honigkisten und einem Stand mit einem Bienenstock, einem Edelstein und einem Sack Blumensamen, jedes mit Preis. Oben werden die Münzen in ihrem Beutel gezählt, bis 9999. Würde ein Verkauf darüber gehen, bleibt der Beutel bei 9999, und der Rest wartet als Münzstapel auf dem Karren; ein rotes x zeigt einen Kauf, den sie nicht bezahlen kann.",
    },
    caption: {
      en: "The purse holds at most 9999 coins, and what does not fit is reported, so here it waits on the cart instead of vanishing. A purchase costs the full price or does not happen. Selling a thing back gives half its price, so buying and selling never makes money.",
      de: "Der Beutel fasst höchstens 9999 Münzen, und was nicht hineinpasst, wird gemeldet, darum wartet es hier auf dem Karren, statt zu verschwinden. Ein Kauf kostet den vollen Preis oder findet nicht statt. Verkaufst du etwas zurück, gibt es den halben Preis, also bringt Kaufen und Verkaufen nie Geld.",
    },
    try: {
      en: "Buy the hive for 4000 and sell it straight back: 2000 come back, not 4000. Try the gem with less than 5000: nothing is taken. Sell two crates in a row and watch the purse stop at 9999 while the rest waits on the cart until you have spent some.",
      de: "Kauf den Bienenstock für 4000 und verkauf ihn gleich zurück: 2000 kommen wieder, nicht 4000. Versuch den Edelstein mit weniger als 5000: Nichts wird abgezogen. Verkauf zwei Kisten hintereinander und sieh, wie der Beutel bei 9999 stehen bleibt, während der Rest auf dem Karren wartet, bis du etwas ausgegeben hast.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "go to the cart or a good", de: "zu Karren oder Ware gehen" },
    { buttons: ["a"], en: "sell honey, take coins, buy", de: "Honig verkaufen, kaufen" },
    { buttons: ["b"], en: "sell back", de: "zurückverkaufen" },
  ],
  posterTicks: 690,

  start: () => ({ purse: initialState(P), spot: 0, x: CART_X, facing: 1, walk: 0, tick: 0, crates: 2, refill: 0, owned: [], waiting: 0, pop: { text: "", ink: "k", left: 0 } }),

  step(w, input) {
    const tick = w.tick + 1;
    let { purse, spot, crates, refill, owned, waiting, pop } = w;
    const here = Math.abs(w.x - spotX(spot)) < 1;
    const shown = (change: number) => ({ text: change > 0 ? `+${change}` : String(change), ink: change > 0 ? ("g" as const) : ("k" as const), left: 50 });

    if (input.pressed.right) spot = Math.min(GOODS.length, spot + 1);
    else if (input.pressed.left) spot = Math.max(0, spot - 1);
    else if (here && input.pressed.a) {
      if (spot === 0 && waiting > 0) {
        // the coins that did not fit before: take what fits now
        purse = reduce(purse, { type: "earn", amount: waiting }, P);
        waiting = purse.lost;
        pop = purse.change > 0 ? shown(purse.change) : { text: "x", ink: "r", left: 50 };
      } else if (spot === 0 && crates > 0) {
        purse = reduce(purse, { type: "earn", amount: CRATE }, P);
        crates--;
        waiting += purse.lost;
        pop = shown(purse.change);
      } else if (spot > 0 && !owned.includes(GOODS[spot - 1].item)) {
        const good = GOODS[spot - 1];
        purse = reduce(purse, { type: "spend", price: good.price }, P);
        if (purse.outcome === "ok") {
          owned = [...owned, good.item];
          pop = shown(purse.change);
        } else pop = { text: "x", ink: "r", left: 50 };
      }
    } else if (here && input.pressed.b && spot > 0 && owned.includes(GOODS[spot - 1].item)) {
      const good = GOODS[spot - 1];
      purse = reduce(purse, { type: "sell", price: good.price }, P);
      owned = owned.filter((item) => item !== good.item);
      waiting += purse.lost;
      pop = shown(purse.change);
    }
    if (pop === w.pop) pop = { ...pop, left: Math.max(0, pop.left - 1) };

    // the bees fill the next crate of honey
    if (crates < 2) {
      refill++;
      if (refill >= REFILL) {
        crates++;
        refill = 0;
      }
    }

    const dx = Math.max(-SPEED, Math.min(SPEED, spotX(spot) - w.x));
    return { purse, spot, x: w.x + dx, facing: dx !== 0 ? Math.sign(dx) : w.facing, walk: stepPhase(w.walk, dx), tick, crates, refill, owned, waiting, pop };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 60);
    // the square: cobbles
    block(s, 0, GROUND, W, H - GROUND, "stone");
    // the stall: posts, a striped roof, a shelf with the goods and their prices, a counter
    rect(s, 132, GROUND - 62, 2, 62, "h");
    rect(s, 230, GROUND - 62, 2, 62, "h");
    for (let i = 0; i < 12; i++) rect(s, 128 + i * 9, GROUND - 70, 9, 8, i % 2 === 0 ? "r" : "c");
    for (let i = 0; i < 12; i++) rect(s, 128 + i * 9 + 2, GROUND - 62, 5, 2, i % 2 === 0 ? "r" : "c");
    rect(s, 134, GROUND - 40, 96, 3, "t");
    rect(s, 134, GROUND - 16, 96, 16, "t");
    rect(s, 134, GROUND - 16, 96, 2, "h");
    GOODS.forEach((good, i) => {
      const owned = w.owned.includes(good.item);
      const pic = sprite(good.item);
      if (!owned) draw(s, pic, good.x - Math.floor(pic.width / 2), GROUND - 40 - pic.height);
      const text = String(good.price);
      const tw = digitsWidth(text) + 4;
      panel(s, good.x - Math.ceil(tw / 2), GROUND - 35, tw, 9, owned ? "d" : "c");
      digits(s, text, good.x - Math.ceil(tw / 2) + 2, GROUND - 33, owned ? "m" : "k");
      if (i + 1 === w.spot) frame(s, good.x - 13, GROUND - 57, 27, 33, "b");
    });

    // her cart: crates of honey, and the coins that are waiting for room in the purse
    draw(s, CART, CART_X - 14, GROUND - 11);
    for (let i = 0; i < w.crates; i++) {
      draw(s, sprite("crate"), CART_X - 12 + i * 11, GROUND - 21);
      draw(s, sprite("jar"), CART_X - 11 + i * 11, GROUND - 30);
    }
    if (w.waiting > 0) {
      for (let i = 0; i < 4; i++) draw(s, sprite("coin"), CART_X + 8 - (i % 2) * 3, GROUND - 19 - i * 3);
      const text = String(w.waiting);
      panel(s, CART_X - Math.floor(digitsWidth(text) / 2) - 2, GROUND - 44, digitsWidth(text) + 5, 9, "c");
      digits(s, text, CART_X - Math.floor(digitsWidth(text) / 2) + 1, GROUND - 42, "o");
    }
    if (w.spot === 0) frame(s, CART_X - 16, GROUND - 48, 32, 37, "b");
    // what she has bought, at her feet by the cart
    w.owned.forEach((item, i) => draw(s, sprite(item), 60 + i * 16, GROUND - sprite(item).height));

    const moving = Math.abs(w.x - spotX(w.spot)) > 0.5;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: moving ? "walk" : "stand" });
    if (w.pop.left > 0) {
      // above the stall's roof, where nothing else is
      const y = 34 - Math.floor((50 - w.pop.left) / 10);
      const cx = Math.round(w.x);
      if (w.pop.text === "x") {
        for (const d of [0, 1]) {
          line(s, cx - 3 + d, y - 1, cx + 3 + d, y + 5, "r");
          line(s, cx + 3 + d, y - 1, cx - 3 + d, y + 5, "r");
        }
      } else digits(s, w.pop.text, cx - Math.floor(digitsWidth(w.pop.text) / 2), y, w.pop.ink);
    }

    // the purse: coins held, out of 9999
    const full = phase(w.purse) === "full";
    panel(s, 70, 3, 100, 20);
    draw(s, sprite("coin", Math.floor(w.tick / 12)), 75, 6);
    digits(s, w.purse.balance, 87, 7, full && Math.floor(w.tick / 15) % 2 === 0 ? "o" : "k");
    digits(s, `/${P.capacity}`, 87 + digitsWidth(w.purse.balance) + 1, 7, "m");
    bar(s, 75, 16, 90, 4, w.purse.balance / P.capacity, full ? "o" : "y");
  },

  state: (w) => phase(w.purse),

  autoplay(tick) {
    const hit = SCRIPT.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};

/** The poster's market day: [tick, button]. */
const SCRIPT: [number, Button][] = [
  [20, "a"], // a crate of honey: 7000
  [44, "right"], [96, "a"], // the hive for 4000
  [126, "right"], [146, "a"], // the gem for 5000 with 3000: refused
  [180, "left"], [200, "b"], // the hive sold back: 2000, not 4000
  [236, "left"], [290, "a"], // the second crate: the purse stops at 9999, 2001 wait on the cart
  [330, "right"], [340, "right"], [396, "a"], // the gem
  [430, "left"], [440, "left"], [500, "a"], // the coins from the cart, now that there is room
  [530, "right"], [580, "a"], // the hive again
  [606, "right"], [616, "right"], [650, "a"], // the seeds, with the last 3000: the purse is empty
];
