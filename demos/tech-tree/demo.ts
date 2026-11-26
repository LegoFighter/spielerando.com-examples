/* Tech tree, playable: the beekeeper's workshop, where new equipment is worked out one project at a
   time. Projects wait in a queue, the price is paid when one starts, a project that cannot be paid
   waits for money, and cancelling hands back only part of the price. All of that, and when a
   project may be queued, is this blueprint's reference code, run on the demo's own tree of six
   workshop projects, which the reference checks for loops and missing projects when the demo
   loads. The honey sold for money and the pictures are the demo's own.

   The demo's own clock runs four times as fast as a real one, so that projects of 5 to 16 seconds
   of work finish while you watch. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import type { Ink } from "../../kit/palette.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { type Pixels, H, W, bar, block, digits, digitsWidth, draw, frame, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, type Tech, initialState, phase, reduce, validateTree } from "./reference.ts";

const TREE: Tech[] = [
  { id: "frames", cost: 10, work: 5, requires: [] },
  { id: "wax", cost: 10, work: 5, requires: [] },
  { id: "extractor", cost: 20, work: 10, requires: ["frames"] },
  { id: "foundation", cost: 25, work: 8, requires: ["frames", "wax"] },
  { id: "candles", cost: 15, work: 10, requires: ["wax"] },
  { id: "cart", cost: 40, work: 16, requires: ["extractor", "candles"] },
];
const problems = validateTree(TREE);
if (problems.length > 0) throw new Error(`the tech tree of the demo is broken: ${problems.join("; ")}`);

const CLOCK = 4; // the demo's clock: four seconds of research for every real second
const SALE_TICKS = 75; // a jar of honey is sold this often: the demo's own
const SALE = 5; // and brings this much
const FLOOR = 132;
const BOX_W = 24;
const BOX_H = 20;
const AT: Record<string, { x: number; y: number }> = {
  frames: { x: 40, y: 34 },
  wax: { x: 40, y: 66 },
  extractor: { x: 120, y: 28 },
  foundation: { x: 120, y: 50 },
  candles: { x: 120, y: 72 },
  cart: { x: 200, y: 50 },
};
const MOVES: Record<string, Partial<Record<Button, string>>> = {
  frames: { right: "extractor", down: "wax" },
  wax: { up: "frames", right: "candles" },
  extractor: { left: "frames", down: "foundation", right: "cart" },
  foundation: { up: "extractor", down: "candles", left: "frames", right: "cart" },
  candles: { up: "foundation", left: "wax", right: "cart" },
  cart: { left: "foundation", up: "extractor", down: "candles" },
};

const ICON: Record<string, Pixels> = {
  frames: make(`
hhhhhhhh
hyoyoyoh
hoyoyoyh
hyoyoyoh
hoyoyoyh
hhhhhhhh
`)[0],
  wax: make(`
.yyyyyy.
kkkkkkkk
.knnnnk.
.knnnnk.
..kkkk..
.o.o.o..
`)[0],
  extractor: make(`
....k...
..mmmmm.
.memmmem
.mmmkmmm
.memmmem
..mmmmm.
..m...m.
`)[0],
  foundation: make(`
yyyyy...
yoyoy...
yyyyyyy.
..yoyoy.
..yyyyyy
...yoyoy
`)[0],
  candles: make(`
.o...o.
.y...o.
.c...y.
.c.o.c.
.c.y.c.
.c.c.c.
kkkkkkk
`)[0],
  cart: make(`
.yyyyyy.
tttttttt
thhhhhht
tttttttt
.kk..kk.
.kk..kk.
`)[0],
};
const TICKED = make(`
....g
...gg
g.gg.
ggg..
.g...
`)[0];
const RIGHT = turned(sprite("arrow"), 1);

interface World {
  lab: State;
  cursor: string;
  tick: number;
  /** The last change of the bank, over it: a sale, a payment, a refund. */
  pop: { value: number; left: number };
  /** Projects just taken out of the queue by a cancel, or refused, flashing for a moment. */
  flash: { ids: string[]; left: number };
}

const fresh = (): World => ({ lab: initialState(DEFAULT_PARAMS, TREE), cursor: "frames", tick: 0, pop: { value: 0, left: 0 }, flash: { ids: [], left: 0 } });

/** Whether every need of a project is finished, running or ahead of it in the queue: then it may be queued. */
const queueable = (lab: State, id: string) => TREE.find((t) => t.id === id)!.requires.every((r) => lab.researched.includes(r) || lab.active?.id === r || lab.queue.includes(r));

/** The poster: [the project to walk the frame to, the button to press there, at this tick]. */
const PLAN: [string, Button, number][] = [
  ["frames", "a", 12], // starts at once and is paid
  ["wax", "a", 24], // waits in the queue, costs nothing yet
  ["extractor", "a", 42], // may wait behind the frames it needs
  ["candles", "a", 60],
  ["cart", "a", 72], // four waiting: the queue is full
  ["foundation", "a", 84], // so this one is refused
  ["extractor", "b", 290], // cancelled before half done: part of the price back, and the cart that needs it goes too
];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper works at a bench in her workshop under a board of six projects joined by lines: frames and wax first, then an extractor, comb sheets and candles, then a market cart. A strip shows the project being worked on with its bar and four waiting behind it. When money runs short the first one waits and blinks; a cancel hands some coins back and takes the cart out of the queue.",
      de: "Eine Imkerin als Pixel Art arbeitet an der Werkbank ihrer Werkstatt unter einer Tafel mit sechs Vorhaben, verbunden durch Linien: zuerst Rähmchen und Wachs, dann eine Schleuder, Mittelwände und Kerzen, dann ein Marktkarren. Eine Leiste zeigt das laufende Vorhaben mit seinem Balken und vier wartende dahinter. Wenn das Geld knapp wird, wartet das erste und blinkt; ein Abbruch gibt ein paar Münzen zurück und nimmt den Karren aus der Reihe.",
    },
    caption: {
      en: "You start with 25. A project is paid when it starts, not when it is queued, and at most 4 wait. Cancel a running one and you get half of the price for the part not yet done, and whatever waits on it leaves the queue. The clock runs four times as fast here.",
      de: "Du beginnst mit 25. Ein Vorhaben wird bezahlt, wenn es beginnt, nicht wenn es in die Reihe kommt, und höchstens 4 warten. Brichst du ein laufendes ab, bekommst du die Hälfte des Preises für den noch nicht getanen Teil, und was darauf wartet, verlässt die Reihe. Die Uhr läuft hier viermal so schnell.",
    },
    try: {
      en: "Queue the frames and three more: the coins only drop when one starts. Queue the extractor before the frames are done: it may wait behind them, but the cart cannot jump ahead of what it needs. Cancel a project half done: you get less than you paid, and the work is gone.",
      de: "Stell die Rähmchen und drei weitere in die Reihe: Die Münzen sinken erst, wenn eines beginnt. Stell die Schleuder an, bevor die Rähmchen fertig sind: Sie darf dahinter warten, aber der Karren kann nicht vor das, was er braucht. Brich ein halb fertiges Vorhaben ab: Du bekommst weniger zurück, als du bezahlt hast, und die Arbeit ist weg.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "move the frame", de: "Rahmen bewegen" },
    { buttons: ["a"], en: "add to the queue", de: "in die Reihe stellen" },
    { buttons: ["b"], en: "cancel", de: "abbrechen" },
  ],
  posterTicks: 660,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    let { lab, cursor } = w;
    const bank = lab.bank;
    let flash = { ...w.flash, left: Math.max(0, w.flash.left - 1) };
    for (const b of ["left", "right", "up", "down"] as const) if (input.pressed[b]) cursor = MOVES[cursor][b] ?? cursor;

    if (input.pressed.a) {
      const before = lab;
      lab = reduce(lab, { type: "enqueue", tech: cursor }, DEFAULT_PARAMS);
      if (lab === before && !lab.researched.includes(cursor)) flash = { ids: [cursor], left: 30 };
    } else if (input.pressed.b) {
      const waiting = lab.queue;
      lab = reduce(lab, { type: "cancel", tech: cursor }, DEFAULT_PARAMS);
      const gone = waiting.filter((id) => !lab.queue.includes(id) && id !== lab.active?.id && id !== cursor);
      if (gone.length > 0) flash = { ids: gone, left: 40 };
    }
    // a jar is sold now and then, and the clock moves the research on
    if (tick % SALE_TICKS === 0) lab = reduce(lab, { type: "income", amount: SALE }, DEFAULT_PARAMS);
    lab = reduce(lab, { type: "tick", dt: CLOCK * TICK }, DEFAULT_PARAMS);

    const pop = lab.bank !== bank ? { value: lab.bank - bank, left: 30 } : { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    return { lab, cursor, tick, pop, flash };
  },

  draw(w, s) {
    const lab = w.lab;
    const now = phase(lab);
    const blink = Math.floor(w.tick / 8) % 2 === 0;
    sky(s, "room");

    // the board of projects
    panel(s, 3, 16, W - 6, 68, "c");
    for (const t of TREE) {
      for (const r of t.requires) {
        const a = AT[r];
        const b = AT[t.id];
        const ink: Ink = lab.researched.includes(r) ? "o" : lab.active?.id === r || lab.queue.includes(r) ? "s" : "m";
        line(s, a.x + BOX_W / 2, a.y, b.x - BOX_W / 2 - 1, b.y, ink);
      }
    }
    for (const t of TREE) {
      const { x, y } = AT[t.id];
      const left = x - BOX_W / 2;
      const top = y - BOX_H / 2;
      const done = lab.researched.includes(t.id);
      const running = lab.active?.id === t.id;
      const place = lab.queue.indexOf(t.id);
      const flashing = w.flash.left > 0 && w.flash.ids.includes(t.id) && blink;
      const edge: Ink = flashing ? "r" : done ? "g" : running ? "b" : place >= 0 ? "s" : "k";
      rect(s, left, top, BOX_W, BOX_H, edge);
      rect(s, left + 1, top + 1, BOX_W - 2, BOX_H - 2, flashing ? "p" : done ? "f" : "w");
      draw(s, ICON[t.id], x - Math.floor(ICON[t.id].width / 2) - 3, y - Math.floor(ICON[t.id].height / 2) - 2);
      if (done) draw(s, TICKED, left + BOX_W - 7, top + 2);
      else if (!queueable(lab, t.id) && !running && place < 0) draw(s, sprite("lock"), left + BOX_W - 8, top + 1);
      else if (place >= 0) digits(s, place + 1, left + BOX_W - 5, top + 2, "u");
      // the price, and the bar of work for the one that runs
      if (running) bar(s, left + 2, top + BOX_H - 6, BOX_W - 4, 4, lab.active!.progress / t.work, "b");
      else if (!done) digits(s, t.cost, left + BOX_W - 2 - digitsWidth(t.cost), top + BOX_H - 6, lab.bank >= t.cost ? "k" : "r");
    }
    const c = AT[w.cursor];
    frame(s, c.x - BOX_W / 2 - 2, c.y - BOX_H / 2 - 2, BOX_W + 4, BOX_H + 4, "b");
    frame(s, c.x - BOX_W / 2 - 3, c.y - BOX_H / 2 - 3, BOX_W + 6, BOX_H + 6, "b");

    // the strip: the running project, then the queue, four places
    panel(s, 3, 86, W - 6, 20, "d");
    rect(s, 6, 89, 40, 14, now === "researching" ? "a" : now === "stalled" && blink ? "p" : "c");
    if (lab.active) {
      draw(s, ICON[lab.active.id], 8, 90);
      const t = TREE.find((x) => x.id === lab.active!.id)!;
      bar(s, 18, 95, 26, 5, lab.active.progress / t.work, "b");
    } else if (now === "stalled") {
      draw(s, sprite("coin"), 8, 92);
      const head = TREE.find((x) => x.id === lab.queue[0])!;
      digits(s, `${lab.bank}/${head.cost}`, 18, 94, "r");
    }
    draw(s, RIGHT, 49, 94);
    for (let i = 0; i < DEFAULT_PARAMS.queueLimit; i++) {
      const x = 58 + i * 22;
      rect(s, x, 89, 20, 14, "k");
      rect(s, x + 1, 90, 18, 12, lab.queue[i] ? "w" : "n");
      if (lab.queue[i]) draw(s, ICON[lab.queue[i]], x + 10 - Math.floor(ICON[lab.queue[i]].width / 2), 92);
    }

    // the workshop: the bench, what is finished on the shelf, the beekeeper at work
    block(s, 0, FLOOR, W, H - FLOOR, "wood");
    rect(s, 150, 112, W - 154, 2, "h");
    lab.researched.forEach((id, i) => draw(s, ICON[id], 154 + i * 13, 112 - ICON[id].height));
    rect(s, 60, FLOOR - 9, 44, 3, "t");
    rect(s, 62, FLOOR - 6, 2, 6, "h");
    rect(s, 100, FLOOR - 6, 2, 6, "h");
    if (lab.active) draw(s, ICON[lab.active.id], 76, FLOOR - 10 - ICON[lab.active.id].height);
    for (let j = 0; j < 3; j++) draw(s, sprite("jar"), 12 + j * 9, FLOOR - 9);
    keeper(s, 50, FLOOR, { pose: "stand", facing: 1, arm: now === "researching" ? 1.4 + (Math.floor(w.tick / 8) % 2) * 0.6 : undefined });
    if (now === "stalled") draw(s, sprite("coin", Math.floor(w.tick / 10)), 46, FLOOR - 34);

    // the bank
    panel(s, 3, 1, 50, 13);
    draw(s, sprite("coin"), 5, 3);
    digits(s, lab.bank, 49 - digitsWidth(lab.bank), 5, "k");
    if (w.pop.left > 0) {
      const text = w.pop.value > 0 ? `+${w.pop.value}` : `${w.pop.value}`;
      digits(s, text, 58, 5, w.pop.value > 0 ? "g" : "o");
    }
    // how fast the demo's clock runs
    panel(s, W - 30, 1, 27, 13);
    draw(s, sprite("bolt"), W - 27, 4);
    digits(s, `x${CLOCK}`, W - 19, 5, "k");
  },

  state: (w) => phase(w.lab),

  autoplay(_tick, w) {
    const tick = w.tick;
    const step = PLAN.find(([, , at]) => tick <= at);
    if (!step) return [];
    const [target, button, at] = step;
    if (w.cursor === target) return tick === at ? [button] : [];
    if (tick % 6 !== 0) return [];
    for (const b of ["up", "down", "left", "right"] as const) {
      const next = MOVES[w.cursor][b];
      if (next && route(next, target) < route(w.cursor, target)) return [b];
    }
    return [];
  },
};

/** Steps from one project to another over the frame's moves. */
function route(from: string, to: string): number {
  const seen = new Map([[from, 0]]);
  const queue = [from];
  while (queue.length > 0) {
    const here = queue.shift()!;
    if (here === to) return seen.get(here)!;
    for (const next of Object.values(MOVES[here])) {
      if (next && !seen.has(next)) {
        seen.set(next, seen.get(here)! + 1);
        queue.push(next);
      }
    }
  }
  return 99;
}
