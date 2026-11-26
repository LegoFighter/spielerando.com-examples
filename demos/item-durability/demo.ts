/* Item durability, playable: the beekeeper splits logs on a chopping block with an axe, and every
   blow wears the axe down. At the anvil behind her she can mend it. How much a blow takes, that the
   last blow still splits the log, that a broken axe does nothing, and how much each repair takes off
   the most the axe can hold are this blueprint's reference code. The logs, the anvil and the pile
   of firewood are the demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, type Stage, block, digits, digitsWidth, dither, dot, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const KEEPER_X = 116;
const BLOCK_X = 128;
const ANVIL_X = 78;
/** What splitting one log costs the axe: the demo's own choice, so that the bar drops in steps you can count. */
const LOG = 12;
/** The bar: two pixels for one unit of durability. */
const BAR_X = 19;
const UNIT = 2;

const LOG_UP = make(`
.tttttt.
tddddddt
tdyyyydt
tddddddt
.tttttt.
.thttht.
.tthttt.
.thttht.
.ttthtt.
.thttht.
.tttttt.
`)[0];
const HALF = make(`
.ttt
tddt
tdyt
tddt
.ttt
.tht
.ttt
.tht
.ttt
`)[0];
const STUMP = make(`
..dddddddddddd..
.dyyyyyyyyyyyyd.
.tddddddddddddt.
.thttttthtttttt.
.ttttttttthtttt.
.tthtttttttttht.
hhhhhhhhhhhhhhhh
`)[0];
const ANVIL = make(`
kkkkkkkkkkkkk.
kmmmmmmmmmmmek
.kkkmmmmmmkkk.
...kmmmmmk....
...kmmmmmk....
..kmmmmmmmk...
.kmmmmmmmmmk..
.kkkkkkkkkkk..
`)[0];

interface World {
  axe: State;
  tick: number;
  /** Ticks since the last blow or repair. */
  since: number;
  /** What the last button did: a blow that split a log, a blow a broken axe could not make, a repair, a repair that was not needed. */
  last: "split" | "refused" | "repaired" | "skipped" | null;
  /** Logs split so far. */
  split: number;
}

/** The axe in her hand: a handle, and a blade that shows how worn it is. */
function axe(s: Stage, x: number, groundY: number, a: number, facing: number, state: State) {
  const hx = x + facing * (-0.5 + Math.sin(a) * 4);
  const hy = groundY - 14 + Math.cos(a) * 4;
  const dx = facing * Math.sin(a);
  const dy = Math.cos(a);
  const ex = hx + dx * 8;
  const ey = hy + dy * 8;
  line(s, hx, hy, ex, ey, "t");
  const now = phase(state);
  if (now === "broken") {
    // only a stump of the blade is left
    dot(s, ex - dy * facing, ey + dx * facing, "n");
    return;
  }
  // the blade sits on the side of the handle that meets the log
  const nx = -dy * facing;
  const ny = dx * facing;
  for (let k = 0; k < 4; k++) {
    const bx = ex + nx * k;
    const by = ey + ny * k;
    line(s, bx - dx * 3, by - dy * 3, bx, by, now === "worn" ? (k === 3 ? "o" : "m") : k === 3 ? "w" : "e");
  }
}

function drawBar(w: World, s: Stage) {
  panel(s, 3, 3, W - 6, 24);
  const now = phase(w.axe);
  // a little axe as the bar's picture
  line(s, 8, 18, 12, 8, "t");
  rect(s, 11, 8, 4, 4, now === "broken" ? "n" : "m");
  const full = P.maxDurability * UNIT;
  rect(s, BAR_X - 1, 7, full + 2, 9, "k");
  rect(s, BAR_X, 8, full, 7, "n");
  // what repairs took away for good: past the ceiling the bar can never fill again
  dither(s, BAR_X + w.axe.ceiling * UNIT, 8, full - w.axe.ceiling * UNIT, 7, "k");
  rect(s, BAR_X, 8, Math.round(w.axe.durability * UNIT), 7, now === "worn" ? "o" : "g");
  if (now === "broken" && Math.floor(w.tick / 10) % 2 === 0) rect(s, BAR_X - 1, 7, full + 2, 9, "r"), rect(s, BAR_X, 8, full, 7, "n"), dither(s, BAR_X + w.axe.ceiling * UNIT, 8, full - w.axe.ceiling * UNIT, 7, "k");
  // the warning level, and the ceiling once a repair has lowered it
  const warn = BAR_X + P.wornBelow * UNIT;
  rect(s, warn, 17, 1, 3, "o");
  digits(s, P.wornBelow, warn - 3, 20, "o");
  if (w.axe.ceiling < P.maxDurability) {
    const cx = BAR_X + w.axe.ceiling * UNIT;
    rect(s, cx - 1, 17, 1, 3, "k");
    digits(s, w.axe.ceiling, cx - 1 - Math.floor(digitsWidth(w.axe.ceiling) / 2), 20, "k");
  }
  const text = String(Math.round(w.axe.durability));
  digits(s, text, W - 6 - digitsWidth(text) - 2, 9, now === "broken" ? "r" : "k");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper splits logs on a chopping block in a forest clearing. A long bar at the top runs down with every blow, turns orange near the end and empties on the last log, which still splits. She turns to an anvil and mends the axe, the bar fills again, but a dark stretch at its end shows what the repair cost for good.",
      de: "Eine Imkerin als Pixel Art spaltet auf einer Lichtung Holz auf einem Hackklotz. Ein langer Balken oben wird mit jedem Hieb kürzer, wird kurz vor Schluss orange und ist beim letzten Scheit leer, das trotzdem noch gespalten wird. Sie dreht sich zu einem Amboss und repariert die Axt. Der Balken füllt sich wieder, aber ein dunkles Stück an seinem Ende zeigt, was die Reparatur für immer gekostet hat.",
    },
    caption: {
      en: "The axe holds 100 and a log costs it 12. Below 25 it shows orange. The blow that finishes it still splits the log and stops at exactly 0. Every repair lowers the most it can hold by 8, never below 30.",
      de: "Die Axt hält 100, ein Scheit kostet sie 12. Unter 25 wird sie orange. Der Hieb, der sie aufbraucht, spaltet das Scheit noch und endet bei genau 0. Jede Reparatur senkt das, was sie höchstens halten kann, um 8, nie unter 30.",
    },
    try: {
      en: "Chop until 4 are left and chop once more: the log still splits and the number shows -4, not -12. Chop again and nothing happens. Mend it: it fills to 92, not 100. Mend it again right away and nothing changes, because there is nothing to mend.",
      de: "Hack, bis noch 4 übrig sind, und hack noch einmal: Das Scheit wird trotzdem gespalten, und die Zahl zeigt -4, nicht -12. Hack noch mal, und nichts passiert. Reparier sie: Sie füllt sich bis 92, nicht bis 100. Reparier sie gleich noch mal, und nichts ändert sich, weil es nichts zu reparieren gibt.",
    },
  },
  controls: [
    { buttons: ["a"], en: "split a log", de: "Scheit spalten" },
    { buttons: ["b"], en: "mend the axe", de: "Axt reparieren" },
  ],
  posterTicks: 600,

  start: () => ({ axe: initialState(P), tick: 0, since: 99, last: null, split: 0 }),

  step(w, input) {
    let { axe: tool, since, last, split } = w;
    since = Math.min(99, since + 1);
    if (since >= 12) {
      if (input.pressed.a) {
        tool = reduce(tool, { type: "use", cost: LOG }, P);
        last = tool.outcome === "ok" ? "split" : "refused";
        if (last === "split") split++;
        since = 0;
      } else if (input.pressed.b) {
        tool = reduce(tool, { type: "repair", amount: "full" }, P);
        last = tool.outcome === "ok" ? "repaired" : "skipped";
        since = 0;
      }
    }
    return { axe: tool, tick: w.tick + 1, since, last, split };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    draw(s, sprite("tree"), 8, GROUND - 18);
    draw(s, sprite("tree"), 30, GROUND - 20);
    draw(s, sprite("tree"), 214, GROUND - 19);
    draw(s, sprite("bush"), 46, GROUND - 5);
    block(s, 0, GROUND, W, H - GROUND, "grass");

    // the firewood she has split, stacked by the trees on the right
    const shown = Math.min(w.split, 18);
    for (let i = 0; i < shown; i++) draw(s, HALF, 166 + (i % 6) * 5 + (Math.floor(i / 6) % 2) * 2, GROUND - 9 - Math.floor(i / 6) * 9);
    digits(s, w.split, 178, GROUND + 6, "d");

    draw(s, ANVIL, ANVIL_X - 7, GROUND - 8);
    draw(s, STUMP, BLOCK_X, GROUND - 7);

    const mending = (w.last === "repaired" || w.last === "skipped") && w.since < 24;
    const chopping = (w.last === "split" || w.last === "refused") && w.since < 12;
    // a fresh log stands on the block a moment after the last one was split
    if (!(w.last === "split" && w.since < 10)) draw(s, LOG_UP, BLOCK_X + 4, GROUND - 18);
    if (w.last === "split" && w.since < 16) {
      const k = w.since / 16;
      draw(s, HALF, BLOCK_X + 2 - k * 10, GROUND - 18 - Math.sin(k * Math.PI) * 12 + k * 8);
      draw(s, HALF, BLOCK_X + 8 + k * 26, GROUND - 18 - Math.sin(k * Math.PI) * 16 + k * 8);
    }

    if (mending) {
      // she turns to the anvil and hammers the blade straight
      const up = Math.floor(w.since / 4) % 2 === 0;
      keeper(s, KEEPER_X - 18, GROUND, { pose: "stand", facing: -1, arm: up ? 2.6 : 1.6 });
      line(s, ANVIL_X - 6, GROUND - 10, ANVIL_X + 4, GROUND - 10, "t");
      rect(s, ANVIL_X - 8, GROUND - 12, 3, 3, w.axe.durability > 0 ? "e" : "n");
      if (w.last === "repaired" && !up) for (let i = 0; i < 4; i++) dot(s, ANVIL_X - 4 + i * 3 - (w.since % 3), GROUND - 13 - ((i * 2 + w.since) % 5), i % 2 ? "y" : "o");
    } else {
      const a = chopping ? (w.since < 3 ? 1.3 : 1.3 + ((w.since - 2) / 10) * 1.5) : 2.6;
      // a broken axe bounces off: it does not come down onto the log
      const bounce = w.last === "refused" && chopping ? 1.0 : 0;
      keeper(s, KEEPER_X, GROUND, { pose: "stand", arm: a + bounce });
      axe(s, KEEPER_X, GROUND, a + bounce, 1, w.axe);
    }

    // what the last button did to the axe, in numbers over where it happened
    if (w.since < 40 && w.last) {
      const rise = Math.floor(w.since / 5);
      if (w.last === "split") digits(s, Math.round(w.axe.change), BLOCK_X + 2, GROUND - 34 - rise, "r");
      if (w.last === "refused") digits(s, "x", BLOCK_X + 6, GROUND - 34 - rise, "r");
      if (w.last === "repaired") digits(s, `+${Math.round(w.axe.change)}`, ANVIL_X - 6, GROUND - 30 - rise, "g");
      if (w.last === "skipped") digits(s, "0", ANVIL_X - 1, GROUND - 30 - rise, "n");
    }

    drawBar(w, s);
  },

  state: (w) => phase(w.axe),

  autoplay(tick, w) {
    // chop until the axe is spent and one blow more; mend it, try to mend it again; then the next round
    if (tick < 20) return [];
    if (phase(w.axe) === "broken") return w.last === "refused" ? (w.since >= 30 ? ["b"] : []) : w.since >= 26 ? ["a"] : [];
    if (w.last === "repaired") return w.since >= 40 ? ["b"] : [];
    if (w.last === "skipped") return w.since >= 36 ? ["a"] : [];
    return w.since >= 20 ? ["a"] : [];
  },
};
