/* Experience and levels, playable: the beekeeper walks the meadow gathering from flowers, now and
   then a wild comb hangs in the tree, and what she gathers goes into honey jars. Each level is a
   jar as big as the level costs. The level, how full the jar is, what carries over into the next,
   how many jars one big find fills, and that the top jar stays full are this blueprint's reference
   code. The flowers, the combs and what each is worth are the demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, type Stage, block, digits, digitsWidth, draw, frame, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Params, type State, costOf, initialState, phase, reduce } from "./reference.ts";

/* The top level is 5 here instead of 30: level 30 needs 140372 points, which nobody earns in a demo
   of a few seconds. Every cost and every other rule is the blueprint's default. */
const P: Params = { ...DEFAULT_PARAMS, maxLevel: 5 };
const GROUND = 112;
const FLOWER = 30; // what one flower gives: the demo's own
const COMB = 835; // what a wild comb gives: the demo's own
const FLOWERS = [44, 100, 70, 130, 36, 112, 84, 140, 58, 120];
const COMB_AFTER = [5, 7]; // flowers gathered before a comb hangs in the tree
const TREE = 14;
const JAR = { x: 202, w: 22, bottom: 100 };

const WILD_COMB = make(`
...hhh...
..oyyyo..
.oyoyoyo.
oyoyyoyyo
oyyoyoyyo
oyoyyoyyo
.oyoyoyo.
..oyyyo..
...ooo...
`)[0];

interface World {
  xp: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  /** Flowers gathered so far; the next one blooms at FLOWERS[gathered % length]. */
  gathered: number;
  /** Ticks until the next flower opens. */
  bloom: number;
  comb: boolean;
  combs: number;
  /** The last gain, shown over her, and whether the bar could take it. */
  pop: { value: number; dropped: boolean; left: number };
  /** Ticks since the last level-up, to show the jars being sealed. */
  sealed: number;
  maxedAt: number;
  tick: number;
  fresh: boolean;
}

function newWorld(): World {
  return { xp: initialState(P), x: 90, facing: 1, walk: 0, moving: false, gathered: 0, bloom: 10, comb: false, combs: 0, pop: { value: 0, dropped: false, left: 0 }, sealed: 999, maxedAt: -1, tick: 0, fresh: false };
}

/** How tall a level's jar stands: as big as the level costs. */
const jarHeight = (cost: number) => 10 + Math.round((cost / costOf(4, P)) * 50);

function jar(s: Stage, x: number, bottom: number, w: number, h: number, share: number, sealedLid: boolean): void {
  const top = bottom - h;
  rect(s, x, top + 3, w, h - 3, "k");
  rect(s, x + 1, top + 4, w - 2, h - 5, "a");
  const honey = Math.round((h - 5) * Math.max(0, Math.min(1, share)));
  if (honey > 0) {
    rect(s, x + 1, bottom - 1 - honey, w - 2, honey, "y");
    rect(s, x + 1, bottom - 1 - honey, w - 2, 1, "o");
  }
  rect(s, x + 2, top + 5, 1, Math.max(0, h - 9), "w");
  rect(s, x + 1, top, w - 2, 4, "k");
  rect(s, x + 2, top + 1, w - 4, 2, sealedLid ? "o" : "d");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks a meadow gathering from flowers and from wild combs in a tree. On a table a honey jar fills with what she gathers; each new jar is taller than the last, full jars are sealed and set beside it, and one comb fills two at once. At the top level the last jar stays full and what she brings spills over.",
      de: "Eine Imkerin als Pixel Art geht über eine Wiese und sammelt an Blumen und an wilden Waben in einem Baum. Auf einem Tisch füllt sich ein Honigglas mit dem Gesammelten; jedes neue Glas ist größer als das letzte, volle Gläser werden verschlossen und daneben gestellt, und eine Wabe füllt zwei auf einmal. Auf der höchsten Stufe bleibt das letzte Glas voll, und was sie bringt, läuft über.",
    },
    caption: {
      en: "Each level is a jar as big as it costs: 100, 264, 466, 696. What does not fit flows on into the next jar, and a comb worth 835 lifts her two levels at once. The top is level 5 here instead of 30, so you can reach it; there the jar stays full.",
      de: "Jede Stufe ist ein Glas, so groß wie sie kostet: 100, 264, 466, 696. Was nicht passt, fließt ins nächste Glas, und eine Wabe für 835 hebt sie zwei Stufen auf einmal. Die Spitze ist hier Stufe 5 statt 30, damit du sie erreichst; dort bleibt das Glas voll.",
    },
    try: {
      en: "Gather four flowers of 30: the first jar takes 100, and the 20 over are already in the second jar. Take a comb: two jars are sealed at once and the rest stays in the third. At the top, gather one more flower: the number does not move and the honey runs over.",
      de: "Sammel vier Blumen zu 30: Das erste Glas fasst 100, und die 20 darüber sind schon im zweiten Glas. Nimm eine Wabe: Zwei Gläser werden auf einmal verschlossen, und der Rest bleibt im dritten. Oben angekommen sammel noch eine Blume: Die Zahl rührt sich nicht, und der Honig läuft über.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "start over", de: "neu anfangen" },
  ],
  posterTicks: 444,

  start: newWorld,

  step(w, input) {
    if (input.pressed.b) return { ...newWorld(), fresh: true };
    const tick = w.tick + 1;
    const move = (input.held.right ? 1.5 : 0) - (input.held.left ? 1.5 : 0);
    const x = Math.max(8, Math.min(150, w.x + move));
    let { xp, gathered, bloom, comb, combs, pop, sealed, maxedAt } = w;
    const gain = (amount: number) => {
      const before = xp.totalXp;
      xp = reduce(xp, { type: "gain", amount }, P);
      pop = { value: amount, dropped: xp.totalXp === before, left: 45 };
      if (xp.levelsGained > 0) sealed = 0;
    };
    if (bloom > 0) bloom--;
    else if (Math.abs(x - FLOWERS[gathered % FLOWERS.length]) < 5) {
      gain(FLOWER);
      gathered++;
      bloom = 16;
      if (COMB_AFTER.includes(gathered)) comb = true;
    }
    if (comb && x < TREE + 14) {
      gain(COMB);
      comb = false;
      combs++;
    }
    if (phase(xp, P) === "maxed" && maxedAt < 0) maxedAt = tick;
    return {
      xp,
      x,
      facing: move !== 0 ? Math.sign(move) : w.facing,
      walk: stepPhase(w.walk, x - w.x),
      moving: x !== w.x,
      gathered,
      bloom,
      comb,
      combs,
      pop: { ...pop, left: Math.max(0, pop.left - 1) },
      sealed: sealed + 1,
      maxedAt,
      tick,
      fresh: false,
    };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the tree, with a wild comb in it now and then
    rect(s, TREE - 4, GROUND - 46, 8, 46, "t");
    rect(s, TREE - 4, GROUND - 46, 2, 46, "h");
    rect(s, TREE, GROUND - 40, 22, 3, "t");
    rect(s, TREE, GROUND - 37, 22, 1, "h");
    for (const [bx, by] of [[TREE - 14, GROUND - 58], [TREE - 2, GROUND - 62], [TREE + 10, GROUND - 52], [TREE - 10, GROUND - 50]]) draw(s, sprite("bush"), bx, by);
    if (w.comb) {
      rect(s, TREE + 15, GROUND - 37, 1, 4, "h");
      draw(s, WILD_COMB, TREE + 11, GROUND - 34 + Math.round(Math.sin(w.tick / 12)));
    }
    // the flower that is open now
    const fx = FLOWERS[w.gathered % FLOWERS.length];
    if (w.bloom === 0) draw(s, sprite("flower"), fx - 2, GROUND - 7);
    else rect(s, fx, GROUND - 3, 1, 3, "g");

    // the table with the jars: the sealed ones of the levels behind her, and the one she fills now
    rect(s, 150, JAR.bottom, 88, 3, "t");
    rect(s, 150, JAR.bottom + 3, 88, 1, "h");
    for (const lx of [154, 232]) rect(s, lx, JAR.bottom + 4, 3, GROUND - JAR.bottom - 4, "h");
    const level = w.xp.level;
    const top = level >= P.maxLevel;
    for (let l = 1; l < level; l++) {
      // the last ones sealed slide in one after another
      const late = level - l;
      if (w.sealed < 12 * late && !(top && l === level - 1)) continue;
      jar(s, 152 + (l - 1) * 11, JAR.bottom, 9, 8 + Math.round(jarHeight(costOf(l, P)) / 4), 1, true);
    }
    const cost = costOf(top ? P.maxLevel - 1 : level, P);
    const h = jarHeight(cost);
    jar(s, JAR.x, JAR.bottom, JAR.w, h, top ? 1 : w.xp.intoLevel / cost, top);
    if (top && w.pop.left > 0 && w.pop.dropped) {
      // what she brings now runs over the side
      const run = Math.min(h, 45 - w.pop.left);
      rect(s, JAR.x + JAR.w, JAR.bottom - h + 4, 2, run, "y");
      rect(s, JAR.x + JAR.w - 1, JAR.bottom - h + 3, 3, 1, "o");
    }
    const text = top ? `${w.xp.totalXp}` : `${w.xp.intoLevel}/${cost}`;
    digits(s, text, JAR.x + JAR.w / 2 - Math.floor(digitsWidth(text) / 2), JAR.bottom - h - 8, top ? "o" : "k");

    // the beekeeper, with a bee for every level she has gained
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.moving ? "walk" : "stand" });
    for (let i = 0; i < level - 1; i++) {
      const a = w.tick / 20 + (i * Math.PI * 2) / (level - 1);
      draw(s, sprite("bee", Math.floor(w.tick / 4) + i), w.x - 3 + Math.cos(a) * 13, GROUND - 26 + Math.sin(a) * 5, { flip: Math.sin(a) > 0 });
    }
    if (w.pop.left > 0) {
      const pop = `+${w.pop.value}`;
      const py = GROUND - 40 - Math.floor((45 - w.pop.left) / 6);
      digits(s, pop, w.x - Math.floor(digitsWidth(pop) / 2), py, w.pop.dropped ? "m" : "g");
      if (w.pop.dropped) rect(s, w.x - Math.floor(digitsWidth(pop) / 2) - 1, py + 2, digitsWidth(pop) + 2, 1, "r");
    }

    // her level, and how many it went up with the last find
    panel(s, 3, 3, 64, 15, "c", top ? "o" : "k");
    draw(s, sprite("star"), 6, 7);
    digits(s, level, 16, 8, "k");
    if (w.xp.levelsGained > 1 && w.sealed < 90) digits(s, `+${w.xp.levelsGained}`, 26, 8, "g");
    frame(s, 40, 6, 1, 9, "d");
    digits(s, w.xp.totalXp, 44, 8, "n");
  },

  state: (w) => phase(w.xp, P),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // at the top: gather one more flower to see it spill, wait, then start over
    if (w.maxedAt >= 0 && w.tick - w.maxedAt > 150) return ["b"];
    const goal = w.comb ? TREE + 8 : FLOWERS[w.gathered % FLOWERS.length];
    if (w.maxedAt >= 0 && w.gathered >= 8) return [];
    if (Math.abs(goal - w.x) < 2) return [];
    return [goal > w.x ? "right" : "left"];
  },
};
