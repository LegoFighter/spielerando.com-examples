/* Gathering nodes, playable: a hollow tree in the wood with wild comb in it. How long a picking
   takes, whether the tool is good enough, how many pickings are left, when one grows back, when the
   emptied tree comes back full and whether a picking gives a lucky extra are this blueprint's
   reference code. The walking, the tools, the basket and the cart are the demo's own.

   The tree comes back after 60 seconds, which nobody watches on a page, so the demo's own clock
   runs six times as fast: each tick of 1/60 s hands the reference 0.1 seconds, and the 2 second
   hold for a picking takes a third of a second here. Nothing reads the real clock. The lucky roll is
   one number for each picking, from the kit's seeded `scatter`, so every run is the same. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, disc, draw, panel, pips, rect, ring, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const FAST = 6; // the demo's clock: seconds of the blueprint on each real second
const DT = TICK * FAST;
const GROUND = 110;
const TREE = 128; // the middle of the hollow tree
const REACH = 12; // she can reach into the hollow from this close
const CART = 34;
const SEED = 2700; // where the lucky rolls start in the kit's seeded numbers
const TOOL = 1; // the level of the hive tool; bare hands are 0

const COMB = make(`
.oyyo.
oyywyo
oyyyyo
oyyyyo
.oyyo.
`)[0];
const TOOL_PICTURE = make(`
.....mm
....mem
...mem.
..mem..
.hh....
htth...
.hh....
`)[0];
const HAND = make(`
.k.k...
kdkdkk.
kdddddk
kdddddk
kdddddk
.kdddk.
..kkk..
`)[0];

interface World {
  node: State;
  tick: number;
  x: number;
  facing: number;
  walk: number;
  tool: number;
  /** Comb in the basket on her back, and comb already put in the cart. */
  basket: number;
  cart: number;
  /** Pickings taken so far: which seeded roll comes next. */
  picks: number;
  /** The last thing that popped up over her: what a picking gave, or a refusal, and for how long. */
  pop: { value: number; left: number };
  refusedFor: number;
}

const atTree = (x: number) => Math.abs(x - (TREE - 14)) < REACH;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a hollow tree in a wood with three pieces of wild comb in it. Reaching in with bare hands she gets a red cross; with her hive tool a bar fills and a piece comes out, one after another, the last with a lucky extra. The empty hollow shows a bar that runs until the comb is back.",
      de: "Eine Imkerin als Pixel Art steht an einem hohlen Baum im Wald, darin drei Stücke wilde Wabe. Mit bloßen Händen bekommt sie ein rotes Kreuz; mit ihrem Stockmeißel füllt sich ein Balken, und ein Stück kommt heraus, eins nach dem anderen, das letzte mit einer Glückszugabe. Am leeren Baum läuft ein Balken, bis die Waben wieder da sind.",
    },
    caption: {
      en: "The clock runs six times fast here. A full tree holds 3 pieces, each takes 2 seconds of holding with at least the hive tool, and about 15 in 100 pickings give one extra. A piece grows back in 20 seconds; a tree picked clean stays empty for 60 and comes back full.",
      de: "Die Uhr läuft hier sechsmal so schnell. Ein voller Baum hat 3 Stücke, jedes braucht 2 Sekunden Halten mit mindestens dem Stockmeißel, und etwa 15 von 100 Ernten geben eins extra. Ein Stück wächst in 20 Sekunden nach; ein leer gepflückter Baum bleibt 60 leer und kommt dann voll zurück.",
    },
    try: {
      en: "Reach in with bare hands: the cross comes at once, not after the hold. Take the tool, hold and let go just before the bar is full: it starts again from empty. Take one piece and walk away: it grows back. Pick the tree clean and keep holding: nothing comes until the bar has run out.",
      de: "Greif mit bloßen Händen hinein: Das Kreuz kommt sofort, nicht erst nach dem Halten. Nimm den Meißel, halt und lass kurz vor dem vollen Balken los: Er fängt leer wieder an. Nimm ein Stück und geh weg: Es wächst nach. Pflück den Baum leer und halt weiter: Nichts kommt, bis der Balken abgelaufen ist.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "hold to gather", de: "halten zum Ernten" },
    { buttons: ["b"], en: "hands or hive tool", de: "Hände oder Meißel" },
  ],
  posterTicks: 720,

  start: () => ({ node: initialState(DEFAULT_PARAMS), tick: 0, x: TREE - 14, facing: 1, walk: 0, tool: 0, basket: 0, cart: 0, picks: 0, pop: { value: 0, left: 0 }, refusedFor: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(8, Math.min(TREE - 14, w.x + move));
    const tool = input.pressed.b ? (w.tool === 0 ? TOOL : 0) : w.tool;
    // she gathers while she holds the button at the tree and stands still
    const gathering = input.held.a && atTree(x) && move === 0;
    const node = step(w.node, { gathering, tier: tool, roll: scatter(SEED + w.picks) }, DEFAULT_PARAMS, DT);

    let { basket, cart, picks, pop, refusedFor } = w;
    if (node.gained > 0) {
      basket += node.gained;
      picks += 1;
      pop = { value: node.gained, left: 40 };
    } else pop = { ...pop, left: Math.max(0, pop.left - 1) };
    refusedFor = node.refused ? 20 : Math.max(0, refusedFor - 1);
    // at the cart the basket is emptied
    if (Math.abs(x - CART) < 6 && basket > 0) {
      cart += basket;
      basket = 0;
    }
    return { node, tick, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, x - w.x), tool, basket, cart, picks, pop, refusedFor };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 50);
    // the wood behind
    for (let i = 0; i < 6; i++) draw(s, sprite("tree"), 4 + i * 40 + (i % 2) * 12, GROUND - 18 - (i % 2) * 6);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("mushroom"), 70, GROUND - 7);
    draw(s, sprite("bush"), 178, GROUND - 5);
    // the cart the comb goes into
    rect(s, CART - 14, GROUND - 14, 28, 9, "t");
    rect(s, CART - 14, GROUND - 14, 28, 1, "h");
    disc(s, CART - 8, GROUND - 4, 4, "h");
    disc(s, CART + 8, GROUND - 4, 4, "h");
    for (let i = 0; i < Math.min(5, w.cart); i++) draw(s, COMB, CART - 13 + i * 5, GROUND - 19 - (i % 2) * 2);
    if (w.cart > 0) digits(s, w.cart, CART - Math.floor(digitsWidth(w.cart) / 2), GROUND - 30, "k");

    // the hollow tree and the comb left in it
    rect(s, TREE - 9, 26, 18, GROUND - 26, "t");
    rect(s, TREE - 9, 26, 3, GROUND - 26, "h");
    rect(s, TREE + 6, 26, 3, GROUND - 26, "h");
    for (let i = 0; i < 4; i++) disc(s, TREE - 18 + i * 12, 22 + (i % 2) * 5, 13, i % 2 ? "g" : "l");
    rect(s, TREE - 6, 52, 12, 30, "k");
    rect(s, TREE - 5, 53, 10, 28, "h");
    const p = DEFAULT_PARAMS;
    const now = phase(w.node);
    for (let i = 0; i < p.maxCharges; i++) {
      const cy = 56 + i * 8;
      if (i >= p.maxCharges - w.node.charges) draw(s, COMB, TREE - 3, cy);
      else rect(s, TREE - 2, cy + 2, 4, 1, "k");
    }
    if (now !== "depleted") for (let i = 0; i < 2; i++) draw(s, sprite("bee", Math.floor(w.tick / 3) + i), TREE + 10 + Math.cos(w.tick / 20 + i * 3) * 8, 58 + Math.sin(w.tick / 13 + i) * 10);
    else {
      // while it is empty, bees fly in and out of the hollow, building it up again
      for (let i = 0; i < 3; i++) {
        const t = ((w.tick + i * 40) % 120) / 120;
        const out = t < 0.5 ? t * 2 : (1 - t) * 2;
        draw(s, sprite("bee", Math.floor(w.tick / 3) + i), TREE - 2 + out * (40 + i * 14), 62 + i * 7 - out * (20 + i * 6), { flip: t >= 0.5 });
      }
    }
    // a piece growing back, or the whole tree coming back
    if (now === "worn") bar(s, TREE + 12, 82, 22, 4, 1 - w.node.regrowLeft / p.regrowTime, "y");
    if (now === "depleted") {
      ring(s, TREE, 66, 16, "m", true);
      bar(s, TREE + 12, 82, 30, 5, 1 - w.node.respawnLeft / p.respawnTime, "o");
      const left = Math.ceil(w.node.respawnLeft - 1e-9);
      digits(s, left, TREE + 27 - Math.floor(digitsWidth(left) / 2), 89, "k");
    }

    // the beekeeper, her tool raised while she gathers
    const holding = w.node.progress > 0;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: "walk", arm: holding || w.refusedFor > 0 ? 2.3 : undefined });
    if (w.tool === TOOL) draw(s, TOOL_PICTURE, w.x + 3, GROUND - 25);
    if (holding) bar(s, Math.round(w.x) - 9, GROUND - 32, 18, 5, w.node.progress / p.gatherTime, "y");
    if (w.refusedFor > 0) digits(s, "x", Math.round(w.x) - 1, GROUND - 32, "r");
    if (w.pop.left > 0) {
      const text = `+${w.pop.value}`;
      const y = GROUND - 38 - Math.floor((40 - w.pop.left) / 5);
      digits(s, text, Math.round(w.x) - 6, y, w.pop.value > 1 ? "o" : "g");
      if (w.pop.value > 1) draw(s, sprite("star"), Math.round(w.x) + 3, y - 1);
    }

    // what she has, what is in her hand, and how full the tree is
    panel(s, 3, 3, 84, 13);
    draw(s, w.tool === TOOL ? TOOL_PICTURE : HAND, 6, 5);
    draw(s, COMB, 18, 7);
    digits(s, w.basket, 26, 7, "k");
    pips(s, 44, 7, p.maxCharges, w.node.charges, "y", "n", 3);
  },

  state: (w) => phase(w.node),

  autoplay(tick, w) {
    const at = (from: number, to: number) => tick >= from && tick < to;
    // bare hands first: refused at once; then the tool, and three holds that empty the tree,
    // the second one let go too early
    if (at(2, 10)) return ["a"];
    if (at(12, 15)) return ["b"];
    if (at(16, 38)) return ["a"];
    if (at(42, 52)) return ["a"];
    if (at(56, 78)) return ["a"];
    if (at(80, 102)) return ["a"];
    // to the cart with the basket and back; holding at the empty tree does nothing
    if (at(110, 220)) return w.x > CART ? ["left"] : [];
    if (at(240, 340)) return w.x < TREE - 14 ? ["right"] : [];
    if (at(360, 420)) return ["a"];
    // the tree comes back full; a hold starts, let go, and the hands again
    if (at(702, 712)) return ["a"];
    if (at(714, 717)) return ["b"];
    return [];
  },
};
