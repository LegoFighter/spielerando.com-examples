/* The storage chest, playable: a cellar with a chest, the beekeeper next to it with a bag of gems and
   ropes. Turn the key, lift the lid, move a whole stack across. Whether the chest is locked, closed
   or open, what a move takes from one side and gives to the other, and what does not fit are this
   blueprint's reference code. The cellar and the key she always carries are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, type Pixels, type Stage, W, block, digits, digitsWidth, draw, frame, panel, rect, scatter } from "../../kit/stage.ts";
import { type Counts, DEFAULT_PARAMS, type State, countOf, initialState, phase, reduce } from "./reference.ts";

/* The chest holds 8 here instead of the blueprint's 30: the bag starts with the reference's 10 things,
   and 30 could never be filled with them, so the moment a chest is full would never show. */
const P = { ...DEFAULT_PARAMS, chestLimit: 8 };
const GROUND = 110;
const CHEST_X = 118;
const KEEPER_X = 100;
const ITEMS: { id: string; ink: Ink }[] = [
  { id: "gem", ink: "b" },
  { id: "rope", ink: "o" },
];
const ROPE = make(`
..oooo..
.oyyyyo.
oyoooyyo
oyo..oyo
oyyooyyo
.oyyyyo.
..oooo..
`)[0];
const BARREL = make(`
..kkkkkk..
.khhhhhhk.
kttttttttk
kmmmmmmmmk
kttttttttk
kttttttttk
kttttttttk
kmmmmmmmmk
kttttttttk
.khhhhhhk.
..kkkkkk..
`)[0];
const pictureOf = (id: string) => (id === "gem" ? sprite("gem") : ROPE);
const INK_OF = new Map<number, Ink>(Object.entries(PALETTE).map(([ink, hex]) => [parseInt(hex.slice(1), 16), ink as Ink]));

/** The four stacks the frame can stand on: the bag's gems and ropes, then the chest's. */
const STACKS: { side: "bag" | "chest"; item: string; x: number }[] = [
  { side: "bag", item: "gem", x: 8 },
  { side: "bag", item: "rope", x: 34 },
  { side: "chest", item: "gem", x: 166 },
  { side: "chest", item: "rope", x: 192 },
];

interface World {
  chest: State;
  cursor: number;
  tick: number;
  /** What the last press did, and for how long that shows. */
  last: { outcome: string; moved: number; left: number; show: number };
  /** Things on their way across: which, how many, 1 into the chest or -1 out of it. */
  fly: { item: string; count: number; way: number; left: number };
  /** The lid or the key was just used: for her arm. */
  reach: number;
}

/** A picture twice as big, for the chest that the rule is about. */
function big(s: Stage, p: Pixels, x: number, y: number): void {
  for (let py = 0; py < p.height; py++) {
    for (let px = 0; px < p.width; px++) {
      const i = (py * p.width + px) * 4;
      if (p.data[i + 3] === 0) continue;
      const ink = INK_OF.get((p.data[i] << 16) | (p.data[i + 1] << 8) | p.data[i + 2]);
      if (ink) rect(s, x + px * 2, y + py * 2, 2, 2, ink);
    }
  }
}

/** The buttons the poster's script taps, in order: a button, or a number of ticks to wait. */
const SCRIPT: (Button | number)[] = [
  30, "a", 30, // the gems against a locked chest: nothing moves
  "down", 10, "up", 10, // unlock, open
  "a", 20, "right", "a", 50, // all six gems go in, of the four ropes only two fit: full
  "up", 20, "up", 30, // shut it and open it again: everything is still there
  "right", "a", 20, "right", "a", 30, // take both stacks back out
  "up", 10, "down", 20, "left", "left", "left", 30, // shut and lock it
];
const BEAT = 22;
const SCRIPT_TICKS: number[] = [];
let SCRIPT_END = 0;
for (const step of SCRIPT) {
  if (typeof step === "number") SCRIPT_END += step;
  else {
    SCRIPT_TICKS.push(SCRIPT_END);
    SCRIPT_END += BEAT;
  }
}
const SCRIPT_BUTTONS = SCRIPT.filter((step): step is Button => typeof step !== "number");
const LOOP = Math.ceil(SCRIPT_END / 3) * 3;

const own = (counts: Counts, item: string) => (Object.hasOwn(counts, item) ? counts[item] : 0);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in a stone cellar next to a big wooden chest with a padlock. Two panels at the top show her bag and the chest, each with a row of squares for its room. She unlocks and opens the chest, puts in six blue gems and four ropes, of which only two fit, shuts it, opens it again and takes everything back out.",
      de: "Eine Imkerin als Pixel Art steht in einem Steinkeller neben einer großen Holztruhe mit Vorhängeschloss. Zwei Felder oben zeigen ihre Tasche und die Truhe, jedes mit einer Reihe Kästchen für seinen Platz. Sie schließt die Truhe auf, öffnet sie, legt sechs blaue Edelsteine und vier Seile hinein, von denen nur zwei passen, schließt sie, öffnet sie wieder und nimmt alles heraus.",
    },
    caption: {
      en: "Things cross between bag and chest only while the lid is up. Every move takes from one side and gives to the other in one step, so the squares always add up to the same 10. This chest holds 8 instead of the blueprint's 30, so it can fill up: what does not fit stays in the bag and is shown in red.",
      de: "Dinge wandern nur bei offenem Deckel zwischen Tasche und Truhe. Jede Bewegung nimmt auf einer Seite und gibt auf der anderen in einem Schritt, deshalb ergeben die Kästchen immer zusammen dieselben 10. Diese Truhe fasst 8 statt der 30 des Blueprints, damit sie voll werden kann: Was nicht passt, bleibt in der Tasche und wird rot angezeigt.",
    },
    try: {
      en: "Try to move the gems while the chest is locked or shut: nothing moves. Open it and put in the gems, then the ropes: two go in and a red 2 shows the two that stayed with you. Shut it, lock it, open it again: the chest still holds the same 8.",
      de: "Versuch, die Edelsteine zu bewegen, solange die Truhe zu- oder abgeschlossen ist: Nichts bewegt sich. Öffne sie, leg die Edelsteine und dann die Seile hinein: Zwei kommen hinein, und eine rote 2 zeigt die zwei, die bei dir blieben. Schließ sie, sperr sie ab, öffne sie wieder: Die Truhe hält noch dieselben 8.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "pick a stack", de: "Stapel wählen" },
    { buttons: ["a"], en: "move it across", de: "hinüberlegen" },
    { buttons: ["up"], en: "lift or shut the lid", de: "Deckel auf, zu" },
    { buttons: ["down"], en: "turn the key", de: "Schlüssel drehen" },
  ],
  posterTicks: LOOP,

  start: () => ({ chest: initialState(P), cursor: 0, tick: 0, last: { outcome: "", moved: 0, left: 0, show: 0 }, fly: { item: "", count: 0, way: 0, left: 0 }, reach: 0 }),

  step(w, input) {
    let { chest, cursor } = w;
    let last = { ...w.last, show: Math.max(0, w.last.show - 1) };
    let fly = { ...w.fly, left: Math.max(0, w.fly.left - 1) };
    let reach = Math.max(0, w.reach - 1);
    if (input.pressed.right) cursor = Math.min(STACKS.length - 1, cursor + 1);
    if (input.pressed.left) cursor = Math.max(0, cursor - 1);
    // one thing at a time: the lid, the key or a stack, never two in the same moment
    if (input.pressed.up) {
      chest = reduce(chest, { type: chest.status === "open" ? "close" : "open" }, P);
      last = { outcome: chest.outcome, moved: 0, left: 0, show: 30 };
      reach = 14;
    } else if (input.pressed.down) {
      // she carries the key, so turning it always works; it locks a shut chest and unlocks a locked one
      chest = reduce(chest, { type: chest.status === "locked" ? "unlock" : "lock", hasKey: true }, P);
      last = { outcome: chest.outcome, moved: 0, left: 0, show: 30 };
      reach = 14;
    } else if (input.pressed.a) {
      // the whole stack under the frame, across to the other side
      const { side, item } = STACKS[cursor];
      const count = own(side === "bag" ? chest.bag : chest.chest, item);
      chest = reduce(chest, { type: side === "bag" ? "deposit" : "withdraw", item, count: Math.max(1, count) }, P);
      last = { outcome: chest.outcome, moved: chest.moved, left: chest.left, show: 50 };
      if (chest.moved > 0) fly = { item, count: chest.moved, way: side === "bag" ? 1 : -1, left: 18 };
      reach = 14;
    }
    return { chest, cursor, tick: w.tick + 1, last, fly, reach };
  },

  draw(w, s) {
    const { chest } = w;
    // the cellar: stone walls, an arch, a torch, barrels
    rect(s, 0, 0, W, GROUND, "z");
    for (let row = 0; row * 9 < GROUND; row++) {
      rect(s, 0, row * 9 + 8, W, 1, "x");
      for (let x = (row % 2) * 11; x < W; x += 22) rect(s, x, row * 9, 1, 8, "x");
    }
    for (let i = 0; i < 18; i++) rect(s, Math.floor(scatter(i + 7) * W), Math.floor(scatter(i + 31) * 12) * 9 + 3, 4, 1, "n");
    rect(s, 52, 44, 40, GROUND - 44, "x");
    rect(s, 56, 40, 32, 4, "x");
    rect(s, 60, 37, 24, 3, "x");
    draw(s, sprite("torch", Math.floor(w.tick / 10)), 30, 50);
    draw(s, BARREL, 206, GROUND - 11);
    draw(s, BARREL, 220, GROUND - 11);
    draw(s, BARREL, 213, GROUND - 22);
    block(s, 0, GROUND, W, H - GROUND, "stone");

    // the chest, twice as big; the lid is up while it is open, and a padlock hangs on it while it is locked
    const open = chest.status === "open";
    const rattle = w.last.show > 20 && w.last.outcome === "refused" ? (Math.floor(w.tick / 2) % 2 ? 1 : -1) : 0;
    big(s, sprite("chest", open ? 1 : 0), CHEST_X + rattle, GROUND - 24);
    if (chest.status === "locked") draw(s, sprite("lock"), CHEST_X + 11 + rattle, GROUND - 15);
    if (open) {
      // what is inside, peeking over the edge
      let at = CHEST_X + 4;
      for (const it of ITEMS) {
        if (own(chest.chest, it.id) === 0) continue;
        draw(s, pictureOf(it.id), at, GROUND - 26);
        at += 9;
      }
    }
    if (w.last.show > 0 && w.last.outcome === "refused") digits(s, "x", CHEST_X + 13, GROUND - 34, "r");

    // the beekeeper, and the key in her hand while she turns it
    keeper(s, KEEPER_X, GROUND, { pose: "stand", facing: 1, arm: w.reach > 0 ? 1.6 : undefined });
    if (w.reach > 0 && (w.last.outcome === "ok" || w.last.outcome === "refused") && (chest.status === "locked" || chest.status === "closed") && w.fly.left === 0) {
      draw(s, sprite("key"), KEEPER_X + 4, GROUND - 16);
    }

    // things on their way across
    if (w.fly.left > 0) {
      const t = w.fly.way > 0 ? 1 - w.fly.left / 18 : w.fly.left / 18;
      const fx = KEEPER_X + (CHEST_X + 10 - KEEPER_X) * t;
      const fy = GROUND - 26 - Math.sin(t * Math.PI) * 18;
      draw(s, pictureOf(w.fly.item), fx, fy);
      digits(s, w.fly.count, fx + 10, fy, "w");
    }

    // the two sides: each stack with its count, and a square for every place of room
    const side = (x: number, counts: Counts, limit: number, columns: number, lit: boolean) => {
      panel(s, x, 3, 96, 36);
      if (lit) frame(s, x + 1, 4, 94, 34, "o");
      let cell = 0;
      for (const it of ITEMS) {
        for (let n = 0; n < own(counts, it.id); n++, cell++) {
          rect(s, x + 4 + (cell % columns) * 6, 26 + Math.floor(cell / columns) * 6, 5, 5, it.ink);
        }
      }
      for (; cell < limit; cell++) rect(s, x + 4 + (cell % columns) * 6, 26 + Math.floor(cell / columns) * 6, 5, 5, "d");
      const used = `${countOf(counts)}/${limit}`;
      digits(s, used, x + 92 - digitsWidth(used), 7, "m");
    };
    side(3, chest.bag, P.bagLimit, 10, false);
    side(141, chest.chest, P.chestLimit, 8, phase(chest) === "full");
    draw(s, sprite("chest", 0), 141 + 64, 22);
    STACKS.forEach((st, i) => {
      const counts = st.side === "bag" ? chest.bag : chest.chest;
      const x = st.side === "bag" ? st.x : st.x - 20;
      const n = own(counts, st.item);
      const p = pictureOf(st.item);
      draw(s, p, x, 7 + Math.floor((8 - p.height) / 2));
      digits(s, n, x + 10, 9, n > 0 ? "k" : "d");
      if (i === w.cursor) frame(s, x - 3, 4, 24, 15, "b");
    });
    // what did not fit stays where it was, in red
    if (w.last.show > 0 && w.last.left > 0) {
      const from = STACKS[w.cursor];
      const x = from.side === "bag" ? from.x : from.x - 20;
      digits(s, w.last.left, x + 10, 20, "r");
    }
    // the chest is shut or locked: its side is dimmed
    if (!open) for (let y = 4; y < 38; y += 2) for (let x = 142 + (y % 4); x < 236; x += 4) rect(s, x, y, 1, 1, "m");
  },

  state: (w) => phase(w.chest),

  autoplay(tick) {
    const t = tick % LOOP;
    const i = SCRIPT_TICKS.findIndex((at) => t >= at && t < at + 4);
    return i >= 0 ? [SCRIPT_BUTTONS[i]] : [];
  },
};
