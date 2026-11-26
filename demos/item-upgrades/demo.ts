/* Item upgrades, playable: a smithy with a sword on the anvil. Dig ore from the rock, then hammer the
   sword. What a level costs, whether a try works, what it takes from the crate and how the chance
   grows after each miss are this blueprint's reference code. The rock, how much ore one swing of the
   pick brings, and the wall the finished swords hang on are the demo's own. */

import { type Demo, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import type { Ink } from "../../kit/palette.ts";
import { make, recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, disc, dither, draw, frame, line, panel, pips, rect, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, chanceAt, costFor, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const ORE = 30; // what one swing of the pick brings: the demo's own, the blueprint does not say how materials are earned
const SEED = 300; // the rolls are scatter(SEED + tries): the same on every run, and a reload cannot roll again
const KEEPER_X = 64;
const ANVIL_X = 72;
const CRATE_X = 38;
const SHOW = 60; // ticks a result stays in the picture
const TOP_WAIT = 100; // ticks the finished sword stays on the anvil before it goes on the wall

/** After how many misses in a row the next try cannot fail, asked of the blueprint's own chance. */
const SURE_AFTER = (() => {
  let streak = 0;
  while (chanceAt(streak, P) < 1 && streak < 50) streak++;
  return streak;
})();

const ANVIL = make(`
kkkkkkkkkkkkkkkkkkkkkkkk
kmeeeeeeeeeeeeeeeeeeeemk
.kmmmmmmmmmmmmmmmmmmmmk.
...kkkmmmmmmmmmmmmkkk...
.....kmmmmmmmmmmmmk.....
.....knmmmmmmmmmmnk.....
.....knnmmmmmmmmnnk.....
....kknnnnnnnnnnnnkk....
...knnnnnnnnnnnnnnnnk...
..knnnnnnnnnnnnnnnnnnk..
..kkkkkkkkkkkkkkkkkkkk..
`)[0];

/* a sword lying down, point to the right: e and w are the blade, recoloured for each level */
const BLADE = make(`
.....oo.............
.....oo.kkkkkkkkkk..
kkkk.ookeeeeeeeeeek.
kttkkoowwwwwwwwwwwek
kkkk.ookeeeeeeeeeek.
.....oo.kkkkkkkkkk..
.....oo.............
`)[0];

const CHUNK = make(`
..kkkk..
.kmmsmk.
kmsmmmmk
kmmmmsmk
kmmsmmmk
.kmmmmk.
..kkkk..
`)[0];

/** The blade's colours from level 0, dull iron, up to the top level, gold. */
const STEEL: [Ink, Ink][] = [["n", "m"], ["m", "e"], ["e", "w"], ["s", "a"], ["q", "w"], ["y", "w"]];
const blades = STEEL.map(([edge, shine]) => recolor(BLADE, { e: edge, w: shine }));
const bladeAt = (level: number) => blades[Math.max(0, Math.min(blades.length - 1, Math.round((level / P.maxLevel) * (blades.length - 1))))];
const hanging = turned(blades[blades.length - 1], 3);

interface World {
  item: State;
  tick: number;
  /** Tries that went ahead: the next roll is scatter(SEED + tries). */
  tries: number;
  /** The roll of the last try that went ahead, shown on the chance bar. */
  roll: number;
  /** What the last press of the hammer did, and for how long that still shows. */
  last: "upgraded" | "failed" | "refused" | "";
  show: number;
  /** What the last try took from the crate. */
  paid: number;
  swing: number;
  dig: number;
  facing: number;
  /** Ore chunks on their way from the rock to the crate, 0 to 1. */
  chunks: number[];
  /** Swords finished and hung on the wall. */
  done: number;
  /** Ticks the sword has been at its top level. */
  topFor: number;
  /** A new blade was laid on the anvil on this tick. */
  fresh: boolean;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper works in a stone smithy, between a rock with ore and an anvil with a sword on it. Above the anvil a sign shows the price in ore and a green bar for the chance; a miss puffs smoke, leaves the sword as it was and makes the bar longer. Five lamps count the sword's level until it shines gold.",
      de: "Eine Imkerin als Pixel Art arbeitet in einer steinernen Schmiede, zwischen einem Felsen mit Erz und einem Amboss mit einem Schwert. Über dem Amboss zeigt ein Schild den Preis in Erz und einen grünen Balken für die Chance; ein Fehlschlag raucht, lässt das Schwert, wie es war, und macht den Balken länger. Fünf Lampen zählen die Stufe, bis das Schwert golden glänzt.",
    },
    caption: {
      en: "The five levels cost 40, 64, 102, 164 and 262 ore, and the number that leaves the crate is the one on the sign. A first try works three times in four. A miss still costs its price but never lowers the level, and each miss in a row adds 10 to the chance, so after three misses the next try cannot fail.",
      de: "Die fünf Stufen kosten 40, 64, 102, 164 und 262 Erz, und die Zahl, die aus der Kiste geht, ist die auf dem Schild. Ein erster Versuch klappt dreimal von vier. Ein Fehlschlag kostet trotzdem seinen Preis, senkt die Stufe aber nie, und jeder Fehlschlag in Folge gibt 10 auf die Chance, sodass nach drei Fehlschlägen der nächste Versuch nicht misslingen kann.",
    },
    try: {
      en: "Hammer with too little ore in the crate: the price blinks and nothing is taken. Keep trying and count the misses: the bar grows with each one and the red dots fill up. At the top level hammer once more: the crate keeps every piece.",
      de: "Schmiede mit zu wenig Erz in der Kiste: Der Preis blinkt, und nichts wird genommen. Versuch es weiter und zähl die Fehlschläge: Der Balken wächst mit jedem, und die roten Punkte füllen sich. Auf der höchsten Stufe schmiede noch einmal: Die Kiste behält jedes Stück.",
    },
  },
  controls: [
    { buttons: ["a"], en: "hammer the sword", de: "Schwert schmieden" },
    { buttons: ["b"], en: "dig ore", de: "Erz abbauen" },
  ],
  posterTicks: 720,

  start: () => ({ item: initialState(P), tick: 0, tries: 0, roll: 0, last: "", show: 0, paid: 0, swing: 0, dig: 0, facing: 1, chunks: [], done: 0, topFor: 0, fresh: false }),

  step(w, input) {
    let { item, tries, roll, last, paid, facing, done, topFor } = w;
    let show = Math.max(0, w.show - 1);
    let swing = Math.max(0, w.swing - 1);
    let dig = Math.max(0, w.dig - 1);
    let fresh = false;

    // a chunk that reaches the crate is earned, with the blueprint's own earn
    const chunks: number[] = [];
    for (const c of w.chunks) {
      const next = c + 1 / 16;
      if (next >= 1) item = reduce(item, { type: "earn", amount: ORE }, P);
      else chunks.push(next);
    }
    if (input.pressed.b && dig === 0 && swing === 0) {
      facing = -1;
      dig = 7;
      chunks.push(0);
    }
    if (input.pressed.a && swing === 0 && dig === 0) {
      facing = 1;
      swing = 12;
      const r = scatter(SEED + tries);
      const next = reduce(item, { type: "upgrade", roll: r }, P);
      if (next.outcome === "upgraded" || next.outcome === "failed") {
        tries++;
        roll = r;
        paid = next.spent;
        last = next.outcome;
      } else last = "refused";
      show = SHOW;
      item = next;
    }

    topFor = item.maxed ? topFor + 1 : 0;
    // a while at the top, the sword goes on the wall and a new blade is laid on the anvil; the ore left over stays in the crate
    if (topFor >= TOP_WAIT) {
      const leftover = item.materials;
      item = initialState(P);
      if (leftover > 0) item = reduce(item, { type: "earn", amount: leftover }, P);
      done = Math.min(done + 1, 4);
      topFor = 0;
      show = 0;
      last = "";
      fresh = true;
    }
    return { item, tick: w.tick + 1, tries, roll, last, show, paid, swing, dig, facing, chunks, done, topFor, fresh };
  },

  draw(w, s) {
    const { item } = w;
    // the smithy: a stone wall, the forge on the right, the rock with ore on the left
    rect(s, 0, 0, W, GROUND, "n");
    for (let row = 0; row * 8 < GROUND; row++) {
      rect(s, 0, row * 8 + 7, W, 1, "z");
      for (let x = (row % 2) * 9; x < W; x += 18) rect(s, x, row * 8, 1, 7, "z");
    }
    for (let i = 0; i < 30; i++) rect(s, Math.floor(scatter(i + 20) * W), Math.floor(scatter(i + 50) * 13) * 8 + 2, 3, 1, "m");
    block(s, 0, GROUND, W, H - GROUND, "stone");

    // the forge: a hearth with a fire that never goes out, and a hood up to the roof
    const flicker = Math.floor(w.tick / 6);
    rect(s, 178, 0, 40, 46, "k");
    rect(s, 180, 0, 36, 46, "m");
    rect(s, 168, 46, 60, 6, "k");
    rect(s, 169, 47, 58, 4, "m");
    rect(s, 172, 52, 52, GROUND - 52, "k");
    rect(s, 173, 53, 50, GROUND - 53, "m");
    for (let y = 56; y < GROUND; y += 6) for (let x = 174 + ((y / 6) % 2) * 6; x < 222; x += 12) rect(s, x, y, 10, 1, "n");
    rect(s, 182, 74, 32, 26, "k");
    dither(s, 183, 75, 30, 24, "h");
    for (let i = 0; i < 6; i++) {
      const fx = 186 + i * 4 + ((flicker + i) % 2);
      const fh = 6 + Math.floor(scatter(i + flicker * 7) * 10);
      rect(s, fx, 98 - fh, 3, fh, i % 2 ? "o" : "r");
      rect(s, fx + 1, 98 - Math.floor(fh / 2), 1, Math.floor(fh / 2), "y");
    }
    rect(s, 182, 98, 32, 2, "o");

    // the wall the finished swords hang on
    for (let i = 0; i < 4; i++) {
      rect(s, 123 + i * 12, 17, 2, 2, "h");
      if (i < w.done) draw(s, hanging, 122 + i * 12 - 1, 19);
    }

    // the rock, with blue ore in it
    for (let y = 52; y < GROUND; y++) {
      const edge = 26 + Math.floor(Math.sin(y / 5) * 3 + scatter(y) * 3);
      rect(s, 0, y, edge, 1, "m");
      rect(s, edge, y, 1, 1, "k");
    }
    rect(s, 0, 51, 22, 1, "k");
    for (let i = 0; i < 14; i++) rect(s, 2 + Math.floor(scatter(i + 90) * 18), 55 + Math.floor(scatter(i + 120) * 50), 2, 2, i % 3 ? "s" : "e");
    if (w.dig > 3) draw(s, sprite("puff", 0), 22, 78);

    // the crate of ore and how much is in it
    draw(s, sprite("crate"), CRATE_X, GROUND - 10);
    for (let i = 0; i < Math.min(3, Math.ceil(item.materials / 100)); i++) draw(s, CHUNK, CRATE_X - 2 + i * 5, GROUND - 15 - (i % 2) * 2);
    panel(s, CRATE_X - 6, GROUND - 31, 24, 11);
    digits(s, item.materials, CRATE_X + 6 - Math.floor(digitsWidth(item.materials) / 2), GROUND - 28, "k");
    for (const c of w.chunks) draw(s, CHUNK, 22 + c * (CRATE_X - 22), GROUND - 24 - Math.sin(c * Math.PI) * 18);
    // what a try took, rising from the crate: the same number as on the sign
    if (w.show > 0 && w.paid > 0 && (w.last === "upgraded" || w.last === "failed")) {
      const text = `-${w.paid}`;
      digits(s, text, CRATE_X + 6 - Math.floor(digitsWidth(text) / 2), GROUND - 39 - Math.floor((SHOW - w.show) / 8), "r");
    }

    // the anvil and the sword on it
    draw(s, ANVIL, ANVIL_X, GROUND - 11);
    const sx = ANVIL_X + 2;
    const sy = GROUND - 17;
    const flash = w.last === "upgraded" && w.show > SHOW - 10 && Math.floor(w.tick / 2) % 2 === 0;
    draw(s, flash ? recolor(BLADE, { e: "w", k: "y", o: "w", t: "y" }) : bladeAt(item.level), sx, sy);
    if (w.last === "upgraded" && w.show > 20) {
      for (let i = 0; i < 3; i++) draw(s, sprite("star"), sx + 1 + i * 7, sy - 10 - Math.floor((SHOW - w.show) / 6) - (i % 2) * 4);
    }
    if (w.last === "failed" && w.show > 20) draw(s, sprite("puff", w.show > 40 ? 0 : 1), sx + 7, sy - 5);

    // the beekeeper with her hammer or her pick
    const t = w.swing > 0 ? 1 - w.swing / 12 : w.dig > 0 ? 1 - w.dig / 7 : 0;
    const angle = w.swing > 0 || w.dig > 0 ? (t < 0.5 ? 1.2 + t * 3.4 : 2.9 - (t - 0.5) * 2.8) : 0.4;
    keeper(s, KEEPER_X, GROUND, { pose: "stand", facing: w.facing, arm: angle });
    const hx = KEEPER_X - 14 + (w.facing > 0 ? 13.5 + Math.sin(angle) * 4 : 27 - 13.5 - Math.sin(angle) * 4);
    const hy = GROUND - 26 + 12 + Math.cos(angle) * 4;
    const tx = hx + w.facing * Math.sin(angle) * 5;
    const ty = hy + Math.cos(angle) * 5;
    line(s, hx, hy, tx, ty, "t");
    if (w.dig > 0) {
      line(s, tx - 2, ty - 1, tx + 2, ty + 1, "m");
      line(s, tx - 2, ty + 1, tx + 2, ty - 1, "m");
    } else rect(s, Math.round(tx) - 1, Math.round(ty) - 1, 3, 3, "k");

    // the sign over the anvil: the price, and the chance as a bar with the last roll over it
    const maxed = phase(item) === "maxed";
    const price = costFor(item.level, P);
    const short = !maxed && item.materials < price;
    panel(s, 58, 32, 84, 34);
    draw(s, CHUNK, 63, 36);
    if (maxed) draw(s, sprite("star"), 75, 36);
    else {
      const blink = w.last === "refused" && w.show > 0 && Math.floor(w.tick / 5) % 2 === 0;
      digits(s, price, 75, 37, blink ? "c" : short ? "r" : "k");
      if (w.last === "refused" && w.show > 0) digits(s, "x", 78 + digitsWidth(price), 37, "r");
    }
    const chance = chanceAt(item.streak, P);
    const chanceText = `${Math.round(chance * 100)}%`;
    if (!maxed) digits(s, chanceText, 137 - digitsWidth(chanceText), 37, "g");
    bar(s, 63, 50, 50, 7, maxed ? 1 : chance, maxed ? "y" : "l", "d");
    if (!maxed && w.show > 0 && (w.last === "upgraded" || w.last === "failed")) {
      const at = 64 + Math.round(w.roll * 48);
      const arrow = turned(sprite("arrow"), 2);
      draw(s, recolor(arrow, { k: w.last === "upgraded" ? "g" : "r" }), at - 2, 44);
      rect(s, at, 51, 1, 5, w.last === "upgraded" ? "g" : "r");
    }
    // misses in a row: when these are full, the next try cannot miss
    pips(s, 119, 52, SURE_AFTER, item.streak, "r", "d", 3);

    // the level as five lamps and the power the sword has
    panel(s, 3, 3, 74, 13);
    draw(s, recolor(sprite("sword"), { e: STEEL[Math.min(STEEL.length - 1, item.level)][0] }), 6, 3);
    pips(s, 15, 8, P.maxLevel, item.level, maxed ? "y" : "s", "n", 3);
    draw(s, sprite("bolt"), 45, 6);
    digits(s, item.power, 53, 7, "k");
    if (w.fresh) disc(s, sx + 10, sy + 3, 2, "y");
    if (w.topFor > 0 && Math.floor(w.tick / 10) % 2 === 0) frame(s, 2, 2, 76, 15, "y");
  },

  state: (w) => phase(w.item),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    // first a press with an empty crate, to show that it takes nothing; then dig until the price is there and hammer;
    // the last moments of each loop rest, so the poster ends where it began
    const t = tick % 720;
    if (between(t, 24, 28)) return ["a"];
    if (t < 50 || t >= 690) return [];
    if (w.item.maxed) return between(w.topFor, 50, 54) ? ["a"] : [];
    if (w.show > 24 || w.swing > 0 || w.dig > 0) return [];
    const coming = w.item.materials + w.chunks.length * ORE;
    const price = costFor(w.item.level, P);
    if (w.item.materials >= price && w.chunks.length === 0) return ["a"];
    return coming < price && tick % 8 < 4 ? ["b"] : [];
  },
};
