/* The weight limit, playable: a path up a hill to a hut, with honey, rocks, gems and notes lying on
   it. Pick things up and carry them to the hut. How heavy the load is, how fast she can walk with it,
   how much of a pile fits and what putting something down does are this blueprint's reference code.
   The path, the piles, what each thing weighs and the hut are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { H, type Pixels, W, bar, digits, digitsWidth, draw, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, hardLimit, initialState, phase, reduce, speedPercent } from "./reference.ts";

const P = DEFAULT_PARAMS;
const LIMIT = hardLimit(P);
const SPEED = 1; // pixels a tick at full speed: the demo's own
const HUT_FROM = 148; // things put down from here on go into the hut
const START_X = 12;
const SHOW = 90; // ticks what a pickup did stays in the picture

const NOTE = make(`
wwwww.
weeew.
wwwwww
weeeew
wwwwww
`)[0];

/** What lies on the path when she sets out: where, how many, and what one weighs. */
const PILES: { item: string; x: number; count: number; unit: number }[] = [
  { item: "honey", x: 32, count: 5, unit: 10 },
  { item: "rock", x: 66, count: 6, unit: 12 },
  { item: "gem", x: 102, count: 10, unit: 7 },
  { item: "note", x: 118, count: 3, unit: 0 },
];
const PICTURES: Record<string, Pixels> = { honey: sprite("jar"), rock: sprite("rock"), gem: sprite("gem"), note: NOTE };
const TIER_INK = { light: "l", burdened: "o", full: "r" } as const;

/** The top of the path at a column: it climbs towards the hut. */
const groundAt = (x: number) => Math.round(118 - (Math.max(0, Math.min(W, x)) * 16) / W);

interface Pile {
  item: string;
  x: number;
  count: number;
  unit: number;
}

interface World {
  load: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  piles: Pile[];
  /** What she picked up, in order: the last one is put down first. */
  order: string[];
  /** Weight brought into the hut so far. */
  delivered: number;
  /** What the last press did, where, and for how long that shows. */
  last: { outcome: string; moved: number; rejected: number; x: number; left: number };
}

const fresh = (): Pile[] => PILES.map((p) => ({ ...p }));

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper with a sack on her back walks up a grassy path to a hut, past honey jars, rocks, gems and notes. A bar at the top fills as she picks things up, turning orange past a mark and red at its end, and her steps get slower. At the gems only some fit and a red number shows how many stay behind.",
      de: "Eine Imkerin als Pixel Art mit einem Sack auf dem Rücken geht einen grasigen Weg zu einer Hütte hinauf, vorbei an Honiggläsern, Steinen, Edelsteinen und Zetteln. Ein Balken oben füllt sich, wenn sie etwas aufhebt, wird hinter einer Marke orange und am Ende rot, und ihre Schritte werden langsamer. Bei den Edelsteinen passen nur einige, und eine rote Zahl zeigt, wie viele liegen bleiben.",
    },
    caption: {
      en: "Up to a load of 100 she walks at full speed. Above it her speed falls evenly, down to 30 percent at 150, and at 150 nothing with weight goes in. A pile that only partly fits gives what fits: of ten gems weighing 7 each, four. Notes weigh nothing and always fit.",
      de: "Bis zu einer Last von 100 geht sie mit voller Geschwindigkeit. Darüber sinkt die Geschwindigkeit gleichmäßig, bis auf 30 Prozent bei 150, und bei 150 kommt nichts mit Gewicht mehr dazu. Ein Haufen, der nur zum Teil passt, gibt, was passt: von zehn Edelsteinen zu je 7 vier. Zettel wiegen nichts und passen immer.",
    },
    try: {
      en: "Pick up the honey and walk: full speed. Add the rocks: the bar passes the mark and the number at the top drops below 100. Take the gems: four come along, six stay. Put the rocks down again and feel her speed come back.",
      de: "Heb den Honig auf und geh los: volle Geschwindigkeit. Nimm die Steine dazu: Der Balken geht über die Marke, und die Zahl oben fällt unter 100. Nimm die Edelsteine: Vier kommen mit, sechs bleiben liegen. Leg die Steine wieder ab und spür, wie ihre Geschwindigkeit zurückkommt.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "pick up", de: "aufheben" },
    { buttons: ["b"], en: "put the last thing down", de: "Letztes ablegen" },
  ],
  posterTicks: 621,

  start: () => ({ load: initialState(P), x: START_X, facing: 1, walk: 0, tick: 0, piles: fresh(), order: [], delivered: 0, last: { outcome: "", moved: 0, rejected: 0, x: 0, left: 0 } }),

  step(w, input) {
    let { load, piles, order, delivered } = w;
    let last = { ...w.last, left: Math.max(0, w.last.left - 1) };
    // how fast she walks is the blueprint's speed for what she carries
    const pace = (SPEED * speedPercent(load.load, P)) / 100;
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(4, Math.min(HUT_FROM + 30, w.x + dir * pace));
    const moved = x - w.x;

    if (input.pressed.a) {
      const pile = piles.find((p) => p.count > 0 && Math.abs(p.x + 4 - x) < 8);
      if (pile) {
        load = reduce(load, { type: "pickup", item: pile.item, count: pile.count, unit: pile.unit }, P);
        piles = piles.map((p) => (p === pile ? { ...p, count: p.count - load.moved } : p));
        if (load.moved > 0) order = [...order.filter((o) => o !== pile.item), pile.item];
        last = { outcome: load.outcome, moved: load.moved, rejected: load.rejected, x: pile.x, left: SHOW };
      }
    } else if (input.pressed.b) {
      const item = [...order].reverse().find((o) => Object.hasOwn(load.items, o));
      if (item) {
        const carried = load.items[item];
        load = reduce(load, { type: "drop", item, count: carried.count }, P);
        order = order.filter((o) => o !== item);
        if (x >= HUT_FROM) delivered += carried.count * carried.unit;
        else {
          const here = piles.find((p) => p.item === item && Math.abs(p.x - x) < 8);
          piles = here ? piles.map((p) => (p === here ? { ...p, count: p.count + carried.count } : p)) : [...piles, { item, x: Math.round(x) - 4, count: carried.count, unit: carried.unit }];
        }
        last = { outcome: "dropped", moved: carried.count, rejected: 0, x: Math.round(x), left: 40 };
      }
    }
    // back at the foot of the hill, the path is laid out fresh
    if (x <= 6 && w.x > 6) piles = fresh();
    return { load, x, facing: dir !== 0 ? dir : w.facing, walk: stepPhase(w.walk, moved), tick: w.tick + 1, piles, order, delivered, last };
  },

  draw(w, s) {
    const { load } = w;
    sky(s, "day", w.tick / 50);
    // the path up the hill
    for (let x = 0; x < W; x++) {
      const top = groundAt(x);
      rect(s, x, top, 1, H - top, "t");
      rect(s, x, top, 1, 2, "g");
      if (scatter(x + 3) < 0.15) rect(s, x, top - 1, 1, 1, "l");
      if (scatter(x + 77) < 0.08) rect(s, x, top + 4 + Math.floor(scatter(x + 9) * 10), 2, 1, "h");
    }
    draw(s, sprite("tree"), 218, groundAt(226) - 18);
    draw(s, sprite("flower"), 50, groundAt(52) - 7);

    // the hut, with what she has brought in
    const hx = HUT_FROM + 8;
    const hy = groundAt(hx + 26);
    rect(s, hx, hy - 30, 52, 30, "t");
    for (let y = hy - 28; y < hy; y += 4) rect(s, hx, y, 52, 1, "h");
    for (let i = 0; i < 12; i++) rect(s, hx - 4 + i, hy - 31 - i, 60 - i * 2, 1, "r");
    draw(s, sprite("door", 1), hx + 20, hy - 18);
    panel(s, hx + 14, hy - 44, 24, 11);
    digits(s, w.delivered, hx + 26 - Math.floor(digitsWidth(w.delivered) / 2), hy - 41, "k");

    // the piles
    for (const p of w.piles) {
      if (p.count <= 0) continue;
      const pic = PICTURES[p.item];
      for (let n = 0; n < Math.min(p.count, 3); n++) draw(s, pic, p.x + n * 2 - 2, groundAt(p.x + 4) - pic.height - n * 2);
    }

    // the beekeeper and the sack on her back, as big as her load
    const gy = groundAt(w.x);
    const tier = phase(load);
    const sack = Math.round((Math.min(load.load, LIMIT) / LIMIT) * 16);
    if (sack > 0) {
      // a round sack that grows wider and taller with the load, tied at the top
      const h = 4 + sack;
      const wide = 6 + Math.floor(sack / 3);
      const bx = w.facing > 0 ? Math.round(w.x) - 3 - wide : Math.round(w.x) + 3;
      const by = gy - 7 - h;
      rect(s, bx + 1, by, wide - 2, h, "k");
      rect(s, bx, by + 1, wide, h - 2, "k");
      rect(s, bx + 1, by + 1, wide - 2, h - 2, tier === "full" ? "h" : "t");
      rect(s, bx + 2, by + 2, 1, Math.max(1, h - 5), tier === "full" ? "t" : "d");
      rect(s, bx + Math.floor(wide / 2) - 1, by - 2, 3, 2, "y");
    }
    keeper(s, w.x, gy, { phase: w.walk, facing: w.facing, pose: "walk" });
    if (tier !== "light" && Math.floor(w.tick / 20) % 3 === 0) draw(s, sprite("drop"), Math.round(w.x) + w.facing * 6, gy - 28);

    // over everything: how many are left in each pile, red for a moment where a pickup had to leave some
    for (const p of w.piles) {
      if (p.count <= 0) continue;
      const stayed = w.last.left > 0 && w.last.rejected > 0 && w.last.x === p.x;
      // the pile she stands at gets its number over her hat, so she does not hide it
      const y = Math.abs(p.x + 4 - w.x) < 9 ? gy - 32 : groundAt(p.x + 4) - PICTURES[p.item].height - 13;
      digits(s, p.count, p.x + 3 - Math.floor(digitsWidth(p.count) / 2), y, stayed ? "r" : "k");
    }
    // what the last pickup took, rising; a pickup that took nothing, crossed out
    if (w.last.left > 0 && (w.last.rejected > 0 || w.last.outcome === "ok")) {
      const text = w.last.moved > 0 ? `+${w.last.moved}` : "x";
      digits(s, text, w.last.x - 2, groundAt(w.last.x + 4) - 42 - Math.floor((SHOW - w.last.left) / 18), w.last.moved > 0 ? "g" : "r");
    }

    // the load as a bar, one pixel a unit, with the comfortable mark at 100; and the speed it allows
    panel(s, 3, 3, 234, 16);
    bar(s, 7, 7, LIMIT + 2, 8, load.load / LIMIT, TIER_INK[tier], "c");
    rect(s, 7 + P.capacity, 5, 1, 12, "k");
    digits(s, load.load, 164, 8, "k");
    draw(s, turned(sprite("arrow"), 1), 186, 8);
    const pct = `${Math.round(speedPercent(load.load, P))}%`;
    digits(s, pct, 233 - digitsWidth(pct), 8, tier === "light" ? "g" : tier === "burdened" ? "o" : "r");
  },

  state: (w) => phase(w.load),

  autoplay(tick, w) {
    // up the path picking up every pile once, into the hut with it all, then back down to the foot for more
    if (w.last.left > SHOW - 30) return [];
    const tap = (b: Button): Button[] => (tick % 14 < 4 ? [b] : []);
    const carrying = Object.keys(w.load.items).length > 0;
    if (w.facing < 0) return w.x > 5 ? ["left"] : ["right"];
    if (carrying && w.x >= HUT_FROM + 6) return tap("b");
    if (!carrying && w.x >= HUT_FROM) return ["left"];
    const pile = w.piles.find((p) => p.count > 0 && Math.abs(p.x + 4 - w.x) < 2 && w.load.items[p.item] === undefined && w.last.x !== p.x);
    return pile ? tap("a") : ["right"];
  },
};
