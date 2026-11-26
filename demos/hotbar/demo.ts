/* Hotbar, playable: at dusk by her hives the beekeeper has a belt of nine quick slots along the bottom,
   numbered like the keys one to nine. Three of them hold shortcuts: an apple, a torch, a potion. Step
   along the belt and use what is selected. Where a step lands, what a use spends, and that a used-up
   shortcut stays on the belt are this blueprint's reference code. The bee that brings more, the light
   of the torch and the pictures are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, type Pixels, block, digits, digitsWidth, disc, dot, draw, panel, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, heldOf, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 94;
const KEEPER_X = 92;
const SIZE = 22;
const GAP = 2;
const BAR_X = Math.floor((W - (P.slots * (SIZE + GAP) - GAP)) / 2);
const BAR_Y = 108;
/** What the bee brings, in turn, one at a time. */
const GIFTS = ["torch", "apple", "potion"];

const PICTURES: Record<string, Pixels> = { apple: sprite("apple"), torch: sprite("torch"), potion: sprite("potion") };
const GREY: Record<string, Pixels> = Object.fromEntries(Object.entries(PICTURES).map(([k, p]) => [k, recolor(p, { r: "n", p: "m", g: "n", t: "n", o: "m", y: "m", k: "n", s: "m" })]));
const SPARK = make(`
..w..
..y..
wyyyw
..y..
..w..
`)[0];

interface World {
  belt: State;
  tick: number;
  /** What the last use did, with which item, and how long ago. */
  last: { outcome: State["outcome"]; item: string; t: number } | null;
  /** Ticks the torch still burns. */
  light: number;
  /** The bee: how far it has come with its gift, 0 to 1, or -1; and how many gifts it has brought. */
  bee: number;
  gifts: number;
  /** Ticks since the shortcut was carried one slot on, for a little hop. */
  carried: number;
}

function start(): State {
  let s = initialState(P);
  s = reduce(s, { type: "assign", slot: 0, item: "apple" }, P);
  s = reduce(s, { type: "assign", slot: 3, item: "torch" }, P);
  s = reduce(s, { type: "assign", slot: 6, item: "potion" }, P);
  s = reduce(s, { type: "give", item: "apple", count: 3 }, P);
  s = reduce(s, { type: "give", item: "torch", count: 1 }, P);
  s = reduce(s, { type: "give", item: "potion", count: 2 }, P);
  return reduce(s, { type: "select", slot: 0 }, P);
}

const slotX = (i: number) => BAR_X + i * (SIZE + GAP);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands by her hives at dusk, a belt of nine numbered slots along the bottom. Three hold an apple, a torch and a potion; the frame jumps over the empty ones. She lights the last torch, its slot turns grey with a 0 but stays on the belt, and when a bee brings a new torch the same slot lights up again.",
      de: "Eine Imkerin als Pixel Art steht in der Dämmerung bei ihren Bienenstöcken, unten ein Gürtel aus neun nummerierten Plätzen. Drei halten einen Apfel, eine Fackel und einen Trank; der Rahmen springt über die leeren. Sie zündet die letzte Fackel an, ihr Platz wird grau mit einer 0, bleibt aber auf dem Gürtel, und als eine Biene eine neue Fackel bringt, leuchtet derselbe Platz wieder.",
    },
    caption: {
      en: "Nine slots, and a step skips the empty ones and goes round the ends both ways. A slot holds a shortcut, not the thing: using the last torch leaves it grey on the belt, ready for the next one you pick up.",
      de: "Neun Plätze, und ein Schritt überspringt die leeren und geht in beide Richtungen um die Enden herum. Ein Platz hält eine Verknüpfung, nicht das Ding: Nach der letzten Fackel bleibt sie grau auf dem Gürtel, bereit für die nächste, die du aufhebst.",
    },
    try: {
      en: "On slot 1, step left: you land on slot 7, not on nothing. Use the torch until it shows 0 and press again: nothing is spent, and the slot stays. Wait for the bee with a torch: it lights up where it was. Carry a shortcut onto another one and the two trade places.",
      de: "Geh auf Platz 1 einen Schritt nach links: Du landest auf Platz 7, nicht im Nichts. Benutz die Fackel, bis sie 0 zeigt, und drück noch mal: Nichts wird verbraucht, und der Platz bleibt. Warte auf die Biene mit einer Fackel: Sie leuchtet dort wieder auf, wo sie war. Trag eine Verknüpfung auf eine andere, und die beiden tauschen die Plätze.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "step along the belt", de: "am Gürtel weiter" },
    { buttons: ["a"], en: "use", de: "benutzen" },
    { buttons: ["b"], en: "carry it one slot on", de: "einen Platz weitertragen" },
  ],
  posterTicks: 540,

  start: () => ({ belt: start(), tick: 0, last: null, light: 0, bee: -1, gifts: 0, carried: 99 }),

  step(w, input) {
    let { belt, last, light, bee, gifts, carried } = w;
    const tick = w.tick + 1;
    light = Math.max(0, light - 1);
    carried = Math.min(99, carried + 1);
    if (last) last = last.t > 60 ? null : { ...last, t: last.t + 1 };
    if (input.pressed.right) belt = reduce(belt, { type: "scroll", delta: 1 }, P);
    if (input.pressed.left) belt = reduce(belt, { type: "scroll", delta: -1 }, P);
    if (input.pressed.a) {
      const item = belt.slots[belt.selected];
      belt = reduce(belt, { type: "use" }, P);
      if (item) last = { outcome: belt.outcome, item, t: 0 };
      if (belt.used === "torch") light = 150;
    }
    if (input.pressed.b) {
      // carry the selected shortcut one slot on: onto another one, the two trade places
      const to = (belt.selected + 1) % P.slots;
      const item = belt.slots[belt.selected];
      if (item) {
        belt = reduce(belt, { type: "assign", slot: to, item }, P);
        belt = reduce(belt, { type: "select", slot: to }, P);
        carried = 0;
      }
    }
    // a bee sets off now and then with one more of something, and hands it over when it arrives
    if (bee < 0 && tick % 300 === 240) bee = 0;
    else if (bee >= 0) {
      bee += 1 / 90;
      if (bee >= 1) {
        belt = reduce(belt, { type: "give", item: GIFTS[gifts % GIFTS.length], count: 1 }, P);
        gifts++;
        bee = -1;
      }
    }
    return { belt, tick, last, light, bee, gifts, carried };
  },

  draw(w, s) {
    sky(s, "night");
    disc(s, 200, 20, 7, "e");
    disc(s, 203, 18, 6, "x");
    // the glow of the torch while it burns
    const r = w.light > 0 ? 34 + Math.round(Math.sin(w.tick / 5) * 2) : 0;
    if (r > 0) {
      disc(s, KEEPER_X, GROUND - 14, r, "z");
      disc(s, KEEPER_X, GROUND - 14, Math.round(r * 0.62), "n");
    }
    for (let i = 0; i < 3; i++) draw(s, sprite("hive"), 160 + i * 24, GROUND - 10);
    draw(s, sprite("tree"), 14, GROUND - 18);
    for (let i = 0; i < 5; i++) draw(s, sprite("flower"), 40 + i * 9, GROUND - 7);
    block(s, 0, GROUND, W, H - GROUND, "grass");

    const used = w.last && w.last.outcome === "used" && w.last.t < 40 ? w.last : null;
    keeper(s, KEEPER_X, GROUND, { pose: "stand", arm: w.light > 0 || used ? 2.4 : undefined });
    if (w.light > 0) draw(s, sprite("torch", Math.floor(w.tick / 8)), KEEPER_X + 4, GROUND - 26);
    if (used && used.item === "apple") draw(s, sprite("heart"), KEEPER_X - 3, GROUND - 34 - Math.floor(used.t / 5));
    if (used && used.item === "potion") for (let i = 0; i < 4; i++) draw(s, SPARK, KEEPER_X - 2 + Math.cos(i * 1.6 + used.t / 6) * 12, GROUND - 16 + Math.sin(i * 1.6 + used.t / 6) * 10);
    const empty = w.last && w.last.outcome === "none-left" && w.last.t < 40 ? w.last : null;
    if (empty) digits(s, "0", KEEPER_X - 1, GROUND - 34, Math.floor(w.tick / 6) % 2 === 0 ? "r" : "n");

    // the night over the meadow, and while the torch burns a circle of light around her
    for (let y = 40; y < BAR_Y - 9; y++) {
      for (let x = (y % 2); x < W; x += 2) {
        const dx = x - KEEPER_X;
        const dy = y - (GROUND - 14);
        if (dx * dx + dy * dy < r * r) continue;
        dot(s, x, y, "x");
      }
    }

    // the bee on its way to the belt, with what it brings
    if (w.bee >= 0) {
      const item = GIFTS[w.gifts % GIFTS.length];
      const to = w.belt.slots.indexOf(item);
      const tx = to >= 0 ? slotX(to) + SIZE / 2 : KEEPER_X;
      const x = W + 6 - (W + 6 - tx) * w.bee;
      const y = 30 + w.bee * (BAR_Y - 40) - Math.sin(w.bee * Math.PI) * 18;
      draw(s, PICTURES[item], x - 3, y + 4);
      draw(s, sprite("bee", Math.floor(w.tick / 4)), x - 3, y, { flip: true });
    }

    // the belt: nine slots, numbered like the keys, the selected one lit
    panel(s, BAR_X - 5, BAR_Y - 9, P.slots * (SIZE + GAP) + 8, H - BAR_Y + 8, "z", "k");
    for (let i = 0; i < P.slots; i++) {
      const x = slotX(i);
      const lit = i === w.belt.selected;
      digits(s, i + 1, x + Math.floor(SIZE / 2) - 1, BAR_Y - 6, lit ? "w" : "m");
      const shake = lit && empty ? (Math.floor(empty.t / 2) % 2 === 0 ? 1 : -1) : 0;
      const hop = lit && w.carried < 8 ? 8 - w.carried : 0;
      slot(s, x + shake, BAR_Y - Math.floor(hop / 2), SIZE, lit);
      const item = w.belt.slots[i];
      if (!item) continue;
      const count = heldOf(w.belt, item);
      const pic = count > 0 ? PICTURES[item] : GREY[item];
      draw(s, pic, x + shake + Math.floor((SIZE - pic.width) / 2), BAR_Y - Math.floor(hop / 2) + 2 + Math.floor((SIZE - 6 - pic.height) / 2));
      digits(s, count, x + shake + SIZE - 2 - digitsWidth(count), BAR_Y - Math.floor(hop / 2) + SIZE - 7, count > 0 ? "k" : "r");
    }
  },

  autoplay(tick) {
    const script: [number, Button][] = [
      [30, "a"], // an apple
      [70, "right"], // over two empty slots to the torch
      [100, "a"], // the last torch: it burns, the slot turns grey and stays
      [170, "a"], // none left: nothing is spent
      [220, "right"], [250, "right"], // to the potion, and round the end to slot 1
      [280, "left"], // back round the end, to slot 7
      [304, "left"], // and to the grey torch, still on the belt; the bee is bringing one
      [380, "a"], // it lights again
      [440, "b"], [470, "b"], // carry the torch along the belt
    ];
    const hit = script.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};
