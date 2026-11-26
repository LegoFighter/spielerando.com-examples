/* Damage types, playable: four kinds of beetle come into the greenhouse one after another, and the
   beekeeper has four things to throw at them: a stick, a flame, a frost drop and a spark. Each
   beetle stands differently against each kind. What a throw does, after armour, weakness,
   resistance, immunity or absorbing, is this blueprint's reference code; the marks under the four
   kinds fill in from the reference's own answer for the beetle in front. The beetles, what each of
   them is like and the throwing are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import type { Ink } from "../../kit/palette.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite, turned } from "../../kit/sprites.ts";
import { type Pixels, type Stage, W, bar, block, digits, digitsWidth, draw, frame, keycap, newStage, panel, rect, sky } from "../../kit/stage.ts";
import { type Affinity, DEFAULT_PARAMS, type DamageType, type State, affinityOf, initialState, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const KX = 34;
const BX = 172; // where a beetle stops
const THROW = 20; // what one throw carries
const KINDS: DamageType[] = ["physical", "fire", "frost", "shock"];
/** The four beetles: their colours and how each stands against the four kinds. The demo's own. */
const BEETLES: { colors: Partial<Record<Ink, Ink>>; affinities: State["affinities"] }[] = [
  { colors: { r: "m", p: "e" }, affinities: { physical: "resist", shock: "weak" } },
  { colors: { r: "o", p: "y" }, affinities: { fire: "absorb", frost: "weak" } },
  { colors: { r: "s", p: "w" }, affinities: { frost: "immune", fire: "weak" } },
  { colors: { r: "y", p: "w" }, affinities: { shock: "immune", physical: "weak" } },
];

/** A picture twice as big, for the beetles in front. */
function doubled(p: Pixels): Pixels {
  const out = newStage(p.width * 2, p.height * 2);
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const from = ((y >> 1) * p.width + (x >> 1)) * 4;
      out.data.set(p.data.subarray(from, from + 4), (y * out.width + x) * 4);
    }
  }
  return out;
}

/** Marks for what a kind did: more than it carried, less. */
const [moreMark, lessMark] = make(`
..o..
.ooo.
o.o.o
..o..
..o..

..m..
..m..
m.m.m
.mmm.
..m..
`);

const bigBeetles = BEETLES.map((b) => [0, 1].map((f) => doubled(recolor(sprite("beetle", f), b.colors))));
const smallBeetles = BEETLES.map((b) => recolor(sprite("beetle"), b.colors));
const icon = (kind: DamageType, tick = 0): Pixels =>
  kind === "physical" ? turned(sprite("sword"), 1) : kind === "fire" ? sprite("torch", Math.floor(tick / 10)) : kind === "frost" ? sprite("drop") : sprite("bolt");

interface World {
  target: State;
  which: number;
  /** Where the beetle is: walking in from the right, or running off after it is beaten. */
  bx: number;
  leaving: boolean;
  kind: number;
  shots: { x: number; kind: number }[];
  /** What the beekeeper has found out about the beetle in front, one entry per kind. */
  known: boolean[];
  pop: { text: string; ink: Ink; left: number };
  cool: number;
  thrown: number;
  beaten: number;
  tick: number;
  held: Button[];
}

const enter = (which: number) => initialState(P, BEETLES[which].affinities);

function mark(s: Stage, affinity: Affinity, x: number, y: number): void {
  if (affinity === "weak") draw(s, moreMark, x, y);
  else if (affinity === "resist") draw(s, lessMark, x, y);
  else if (affinity === "immune") digits(s, "x", x + 1, y, "m");
  else if (affinity === "absorb") digits(s, "+", x + 1, y, "g");
  else {
    rect(s, x + 1, y + 1, 3, 1, "n");
    rect(s, x + 1, y + 3, 3, 1, "n");
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper in a greenhouse throws a stick, a flame, a frost drop or a spark at a big beetle on the right. The number over the beetle is large and amber for a weakness, grey for a resistance, a grey 0 for immunity and a green plus when the beetle soaks it up and heals. Marks under the four kinds at the top fill in as she tries them.",
      de: "Eine Imkerin als Pixel Art wirft in einem Gewächshaus einen Stock, eine Flamme, einen Frosttropfen oder einen Funken auf einen großen Käfer rechts. Die Zahl über dem Käfer ist groß und bernsteinfarben bei einer Schwäche, grau bei einem Widerstand, eine graue 0 bei Immunität und ein grünes Plus, wenn er es aufsaugt und heilt. Zeichen unter den vier Arten oben füllen sich, während sie sie ausprobiert.",
    },
    caption: {
      en: "Every throw carries 20. Armour first takes 5 off a stick, then the beetle's side of it: one and a half times when it is weak, half when it resists, nothing when it is immune, and half of it as healing when it soaks it up. A throw that touched it always does at least 1.",
      de: "Jeder Wurf trägt 20. Die Rüstung zieht zuerst 5 vom Stock ab, dann kommt der Käfer: das Eineinhalbfache bei einer Schwäche, die Hälfte bei Widerstand, nichts bei Immunität, und die Hälfte als Heilung, wenn er es aufsaugt. Ein Wurf, der ihn berührt hat, macht immer mindestens 1.",
    },
    try: {
      en: "Throw the stick at the grey beetle: 8, because armour takes 5 and it resists the rest. Throw the spark: 30. Throw the flame at the amber one: it heals by 10. Throw frost at the pale blue one: a 0, not even the 1 every other throw does. Find each beetle's weak spot in as few throws as you can.",
      de: "Wirf den Stock auf den grauen Käfer: 8, weil die Rüstung 5 abzieht und er dem Rest widersteht. Wirf den Funken: 30. Wirf die Flamme auf den bernsteinfarbenen: Er heilt um 10. Wirf Frost auf den hellblauen: eine 0, nicht einmal die 1, die jeder andere Wurf macht. Finde bei jedem Käfer die Schwäche mit so wenigen Würfen wie möglich.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "choose what to throw", de: "Wurf wählen" },
    { buttons: ["a"], en: "throw", de: "werfen" },
  ],
  posterTicks: 720,

  start: () => ({ target: enter(0), which: 0, bx: BX + 40, leaving: false, kind: 0, shots: [], known: KINDS.map(() => false), pop: { text: "", ink: "w", left: 0 }, cool: 0, thrown: 0, beaten: 0, tick: 0, held: [] }),

  step(w, input) {
    const tick = w.tick + 1;
    let kind = w.kind;
    if (input.pressed.right) kind = (kind + 1) % KINDS.length;
    if (input.pressed.left) kind = (kind + KINDS.length - 1) % KINDS.length;

    let { target, which, bx, leaving, known, thrown, beaten } = w;
    let cool = Math.max(0, w.cool - 1);
    let shots = w.shots.map((s) => ({ ...s, x: s.x + 3 }));
    if (input.pressed.a && cool === 0 && !leaving && bx <= BX) {
      shots.push({ x: KX + 8, kind });
      cool = 24;
      thrown++;
    }

    // a throw that reaches the beetle is settled by the reference: what it hurts, what it heals
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    const landing = shots.filter((s) => s.x >= bx - 14);
    shots = shots.filter((s) => s.x < bx - 14);
    for (const shot of landing) {
      if (leaving) continue;
      const type = KINDS[shot.kind];
      target = step(target, { parts: [{ type, amount: THROW }] }, P);
      known = known.map((k, i) => k || i === shot.kind);
      const affinity = affinityOf(target, type);
      if (target.healed > 0) pop = { text: `+${target.healed}`, ink: "g", left: 40 };
      else pop = { text: String(target.dealt), ink: affinity === "weak" ? "o" : affinity === "resist" || target.dealt === 0 ? "m" : "w", left: 40 };
    }

    // a beaten beetle runs off and the next kind walks in
    if (!leaving && target.health <= 0) {
      leaving = true;
      beaten++;
    }
    if (leaving) {
      bx += 2;
      if (bx > W + 20) {
        which = (which + 1) % BEETLES.length;
        target = enter(which);
        leaving = false;
        known = KINDS.map(() => false);
        shots = [];
      }
    } else if (bx > BX) bx = Math.max(BX, bx - 1);
    const held = (["left", "right", "a"] as Button[]).filter((b) => input.held[b]);
    return { target, which, bx, leaving, kind, shots, known, pop, cool, thrown, beaten, tick, held };
  },

  draw(w, s) {
    // a greenhouse: glass panes, a bench of pots, a wooden floor
    sky(s, "meadow", w.tick / 60);
    for (let x = 0; x < W; x += 30) rect(s, x, 28, 1, GROUND - 28, "e");
    rect(s, 0, 28, W, 1, "e");
    rect(s, 0, 60, W, 1, "e");
    block(s, 0, GROUND, W, 27, "wood");
    for (let x = 70; x < 130; x += 14) {
      rect(s, x, GROUND - 7, 8, 7, "o");
      rect(s, x - 1, GROUND - 8, 10, 2, "t");
      draw(s, sprite("flower"), x + 1, GROUND - 14);
    }

    keeper(s, KX, GROUND, { pose: "stand", facing: 1, arm: w.cool > 16 ? 2.2 : 1.2 });
    draw(s, icon(KINDS[w.kind], w.tick), KX + 5, GROUND - 20);

    const big = bigBeetles[w.which][Math.floor(w.tick / 10) % 2];
    draw(s, big, w.bx - 12, GROUND - 16, { flip: !w.leaving });
    if (!w.leaving) bar(s, w.bx - 12, GROUND - 22, 24, 4, w.target.health / P.maxHealth, "r");

    for (const shot of w.shots) {
      const lift = Math.sin(((shot.x - KX) / (BX - KX)) * Math.PI) * 16;
      draw(s, icon(KINDS[shot.kind], w.tick), shot.x - 3, GROUND - 20 - lift);
    }

    if (w.pop.left > 0) {
      const y = GROUND - 36 - Math.floor((40 - w.pop.left) / 5);
      const tx = Math.round(w.bx) - Math.floor(digitsWidth(w.pop.text) / 2);
      if (w.pop.ink === "o") digits(s, w.pop.text, tx + 1, y + 1, "r");
      digits(s, w.pop.text, tx, y, w.pop.ink);
    }

    // the four kinds, the one in hand framed, and what each did to this beetle once tried
    panel(s, 3, 3, 86, 30);
    KINDS.forEach((kind, i) => {
      const x = 7 + i * 20;
      if (i === w.kind) frame(s, x - 2, 5, 16, 16, "b");
      const picture = icon(kind, w.tick);
      draw(s, picture, x + 6 - Math.floor(picture.width / 2), 13 - Math.floor(picture.height / 2));
      if (w.known[i]) mark(s, affinityOf(w.target, kind), x + 3, 23);
    });
    // which beetle this is, how many throws so far, how many beetles beaten
    panel(s, 94, 3, 76, 14);
    draw(s, smallBeetles[w.which], 97, 6);
    digits(s, w.thrown, 114, 8, "k");
    draw(s, sprite("star"), 140, 6);
    digits(s, w.beaten, 150, 8, "k");
    keycap(s, W - 13, 4, w.held.includes("a"));
  },

  autoplay(_tick, w) {
    if (w.leaving || w.bx > BX) return [];
    // try the kinds in turn until one is a weakness, then keep throwing that one
    const weak = KINDS.findIndex((kind, i) => w.known[i] && affinityOf(w.target, kind) === "weak");
    const want = weak >= 0 ? weak : w.known.findIndex((k) => !k);
    if (want >= 0 && want !== w.kind) return w.held.length === 0 ? ["right"] : [];
    if (w.cool === 0 && w.shots.length === 0 && w.held.length === 0) return ["a"];
    return [];
  },
};
