/* Status effects, playable: an evening path home to the hives past violet mushrooms that puff
   spores, a spilt puddle of honey and a little storm cloud that throws a bolt now and then. What the
   spores, the honey and the bolt do to her (poison in steps and stacks, a slow walk, a stun and the
   protection after it), how fast she can walk and what a sip of water washes off are this
   blueprint's reference code. The path, the mushrooms, the cloud and the water bottle are the
   demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, bar, block, digits, digitsWidth, disc, dither, draw, line, panel, pips, rect, ring, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Kind, type State, canAct, initialState, phase, speedScale, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const START = 10;
const MUSHROOMS = 52; // the middle of the patch
const SPORE_EVERY = 60; // ticks between two puffs of spores
const SPORE_REACH = 20; // pixels a puff reaches
const PUDDLE = { from: 92, to: 126 };
const CLOUD = { from: 150, to: 182 };
const BOLT_EVERY = 80; // ticks between two bolts
const HIVE = 222; // reach it and she is home
const SIPS = 2; // sips of water in her bottle, filled again at home

const SPORE_CAP = recolor(sprite("mushroom"), { r: "v", w: "q" });
const POISON = recolor(sprite("drop"), { s: "q", b: "v", w: "w" });

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  sips: number;
  /** Trips home so far. */
  home: number;
  /** The last poison step, shown for a moment over her: damage and ticks left. */
  pop: { value: number; left: number };
  /** Ticks left of a bolt that hit nothing, shown with a ring: she was protected. */
  shrug: number;
  fresh: boolean;
}

const sporeTick = (tick: number) => tick % SPORE_EVERY === SPORE_EVERY - 1;
const boltTick = (tick: number) => tick % BOLT_EVERY === BOLT_EVERY - 1;
const underCloud = (x: number) => x >= CLOUD.from && x <= CLOUD.to;

function begin(w: World | null): World {
  return { body: initialState(P), x: START, facing: 1, walk: 0, tick: w ? w.tick : 0, sips: SIPS, home: w ? w.home : 0, pop: { value: 0, left: 0 }, shrug: 0, fresh: w !== null };
}

/** One effect's row in the corner: its picture, a bar for the time left, and pips where it has them. */
function effectRow(s: Stage, y: number, icon: () => void, share: number, ink: "v" | "y" | "o" | "s") {
  icon();
  bar(s, 16, y + 1, 30, 5, share, ink);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks home at dusk past violet mushrooms that puff spores, a puddle of spilt honey and a small storm cloud. After the spores violet numbers pop up once a second; in the honey she walks at half speed; a bolt stops her under stars, and then a blue ring shows that the next bolt does nothing. A sip from her bottle washes poison and honey off.",
      de: "Eine Imkerin als Pixel Art geht in der Dämmerung heim, vorbei an violetten Pilzen, die Sporen pusten, einer Pfütze aus verschüttetem Honig und einer kleinen Gewitterwolke. Nach den Sporen erscheinen einmal pro Sekunde violette Zahlen; im Honig geht sie halb so schnell; ein Blitz hält sie unter Sternen fest, und dann zeigt ein blauer Ring, dass der nächste Blitz nichts bewirkt. Ein Schluck aus ihrer Flasche wäscht Gift und Honig ab.",
    },
    caption: {
      en: "Poison takes 3 a second for each stack, up to 3 stacks, for 5 seconds, and a new puff adds a stack without moving the next step; it never takes her below 1. Honey halves her speed until 3 seconds after she steps out. A bolt stops her for 1 second, then she is safe from bolts for 1.5. Water washes poison and honey off, but not a stun.",
      de: "Gift nimmt 3 pro Sekunde für jede Stufe, bis zu 3 Stufen, 5 Sekunden lang, und ein neuer Sporenstoß gibt eine Stufe dazu, ohne den nächsten Schritt zu verschieben; unter 1 bringt es sie nie. Honig halbiert ihr Tempo bis 3 Sekunden, nachdem sie herausgetreten ist. Ein Blitz hält sie 1 Sekunde fest, danach ist sie 1,5 Sekunden vor Blitzen sicher. Wasser wäscht Gift und Honig ab, aber keine Lähmung.",
    },
    try: {
      en: "Stand in the spores for two puffs: the drop gets a second pip and the numbers turn from 3 to 6, still once a second. Walk through the honey and out: you stay slow until its bar is empty. Wait under the cloud: after the stun the blue ring is there and the next bolt passes. Drink while stunned: the poison goes, the stars stay.",
      de: "Bleib zwei Sporenstöße lang in den Sporen: Der Tropfen bekommt einen zweiten Punkt, und die Zahlen springen von 3 auf 6, weiter einmal pro Sekunde. Geh durch den Honig und hinaus: Du bleibst langsam, bis sein Balken leer ist. Warte unter der Wolke: Nach der Lähmung ist der blaue Ring da, und der nächste Blitz geht vorbei. Trink, während du gelähmt bist: Das Gift geht, die Sterne bleiben.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "drink water", de: "Wasser trinken" },
  ],
  posterTicks: 480,

  start: () => begin(null),

  step(w, input) {
    const tick = w.tick + 1;
    // she walks at the speed the effects leave her; stunned, she cannot walk at all
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * speedScale(w.body, P);
    const x = Math.max(4, Math.min(W - 4, w.x + move));
    const apply: Kind[] = [];
    if (sporeTick(tick) && Math.abs(x - MUSHROOMS) <= SPORE_REACH) apply.push("poison");
    if (x >= PUDDLE.from && x <= PUDDLE.to) apply.push("slow");
    const bolt = boltTick(tick) && underCloud(x);
    if (bolt) apply.push("stun");
    // a sip washes off what water can wash off; she can drink even while she cannot walk
    const drink = input.pressed.a && w.sips > 0;
    const body = step(w.body, { apply, cleanse: drink, damage: 0 }, P, TICK);
    const pop = body.dotDamage > 0 ? { value: body.dotDamage, left: 36 } : { value: w.pop.value, left: Math.max(0, w.pop.left - 1) };
    const ignored = bolt && body.stunLeft <= 0;
    const next: World = {
      ...w,
      body,
      x,
      facing: move !== 0 ? Math.sign(move) : w.facing,
      walk: stepPhase(w.walk, move),
      tick,
      sips: w.sips - (drink ? 1 : 0),
      pop,
      shrug: ignored ? 24 : Math.max(0, w.shrug - 1),
      fresh: false,
    };
    // home: the jar is put down, she rests, and the walk starts again with a full bottle
    if (x >= HIVE) return { ...begin(next), home: w.home + 1 };
    return next;
  },

  draw(w, s) {
    sky(s, "dusk");
    draw(s, sprite("tree"), 132, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("hive"), HIVE - 2, GROUND - 10);

    // the mushrooms and their spores, which swell out after each puff
    for (const dx of [-8, 0, 7]) draw(s, SPORE_CAP, MUSHROOMS + dx - 3, GROUND - 7);
    const sinceSpore = (w.tick + 1) % SPORE_EVERY;
    if (sinceSpore < 26) {
      const r = 4 + (sinceSpore / 26) * SPORE_REACH;
      dither(s, MUSHROOMS - r, GROUND - 6 - r * 0.7, r * 2, r * 0.9, sinceSpore < 14 ? "v" : "q", sinceSpore >= 14);
    }
    // the honey on the path
    rect(s, PUDDLE.from, GROUND - 1, PUDDLE.to - PUDDLE.from, 3, "y");
    rect(s, PUDDLE.from + 2, GROUND - 2, PUDDLE.to - PUDDLE.from - 4, 1, "o");
    // the cloud, and its bolt for a few ticks after it strikes
    const cy = 22;
    disc(s, CLOUD.from + 8, cy, 7, "n");
    disc(s, CLOUD.from + 18, cy - 4, 9, "n");
    disc(s, CLOUD.to - 6, cy, 7, "n");
    rect(s, CLOUD.from + 2, cy, CLOUD.to - CLOUD.from - 4, 7, "n");
    const sinceBolt = (w.tick + 1) % BOLT_EVERY;
    if (sinceBolt < 8) {
      const mx = (CLOUD.from + CLOUD.to) / 2;
      let px = mx;
      for (let y = cy + 7; y < GROUND - 2; y += 8) {
        const nx = mx + ((Math.floor(y / 8) % 2) * 2 - 1) * 5;
        line(s, px, y, nx, y + 8, "y");
        line(s, px + 1, y, nx + 1, y + 8, "w");
        px = nx;
      }
    } else if (sinceBolt > BOLT_EVERY - 20 && sinceBolt % 4 < 2) rect(s, CLOUD.from + 8, cy + 6, CLOUD.to - CLOUD.from - 16, 2, "y");

    const now = phase(w.body);
    const slowed = w.body.slowLeft > 0;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: canAct(w.body) ? "walk" : "stand", colors: w.body.poisonLeft > 0 ? { s: "q" } : {} });
    if (slowed) {
      rect(s, Math.round(w.x) - 4, GROUND - 2, 3, 2, "y");
      rect(s, Math.round(w.x) + 1, GROUND - 2, 3, 2, "o");
    }
    if (now === "stunned") for (let i = 0; i < 3; i++) draw(s, sprite("star"), Math.round(w.x) - 3 + Math.round(Math.cos(w.tick / 6 + i * 2.1) * 9), GROUND - 30 + Math.round(Math.sin(w.tick / 6 + i * 2.1) * 2));
    if (now === "resisting") ring(s, w.x, GROUND - 11, 14, "s", w.tick % 8 < 4);
    if (w.shrug > 0) digits(s, "0", Math.round(w.x) - 1, GROUND - 36, "u");
    if (w.pop.left > 0) {
      const text = `-${w.pop.value}`;
      digits(s, text, Math.round(w.x) - Math.floor(digitsWidth(text) / 2), GROUND - 34 - Math.floor((36 - w.pop.left) / 6), "v");
    }

    // health and the effects she carries, each with the time it has left
    panel(s, 3, 3, 64, 50);
    draw(s, sprite("heart"), 6, 6);
    digits(s, Math.ceil(w.body.health), 16, 7, "k");
    pips(s, 40, 7, SIPS, w.sips, "b");
    draw(s, sprite("drop"), 54, 5);
    effectRow(s, 15, () => draw(s, POISON, 6, 15), w.body.poisonLeft / P.poisonTime, "v");
    pips(s, 50, 17, P.maxStacks, w.body.stacks, "v");
    effectRow(s, 24, () => draw(s, sprite("jar"), 5, 23), w.body.slowLeft / P.slowTime, "y");
    effectRow(s, 33, () => draw(s, sprite("bolt"), 6, 33), w.body.stunLeft / P.stunTime, "o");
    effectRow(s, 42, () => draw(s, sprite("shield"), 4, 42), w.body.immuneLeft / P.stunImmunity, "s");
    panel(s, W - 31, 3, 28, 13);
    draw(s, sprite("jar"), W - 29, 5);
    digits(s, w.home, W - 17, 7, "k");
  },

  state: (w) => phase(w.body),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const now = phase(w.body);
    // two puffs of spores
    if (w.x >= MUSHROOMS && w.x < MUSHROOMS + 1 && w.body.stacks < 2) return [];
    // under the cloud: wait for its bolt, drink while stunned, and let the next bolt pass
    if (underCloud(w.x) && w.x >= (CLOUD.from + CLOUD.to) / 2) {
      if (now === "stunned") return w.sips === SIPS && w.body.poisonLeft > 0 && w.tick % 6 < 3 ? ["a"] : [];
      if (now === "resisting") return w.shrug > 0 ? ["right"] : [];
      if (w.shrug === 0) return [];
    }
    // at the door, until the protection is over
    if (w.x >= HIVE - 14 && now !== "clear") return [];
    return ["right"];
  },
};
