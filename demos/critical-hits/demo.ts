/* Critical hits, playable: beetles crawl through the vegetable bed at night, and the beekeeper swats
   them. Every swat that lands gets one roll; the strip at the top shows where it fell and the gold
   part of the strip is the chance. Gems on the ground add to the chance and stars to the multiplier.
   Whether a swat crits, what a crit does, and where the chance and the multiplier stop are this
   blueprint's reference code. The rolls come from the kit's scatter, one per swat that lands, so a
   run is the same every time. The beetles, the charms and the swatting are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { W, bar, block, digits, digitsWidth, dot, draw, keycap, line, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, chanceOf, initialState, multiplierOf, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const SWAT = 10; // what a swat does without a crit
const BEETLE = 30; // a beetle's health: the demo's own
const GEM = 0.25; // chance a gem adds
const STAR = 1; // multiplier a star adds
const GEMS = [84, 96, 108];
const STARS = [150, 162, 174];
const REACH = 15;
const STRIP_X = 8;
const STRIP_W = 100;

const lettuce = make(`
..gllg..
.glggllg
gllglggl
.gggggg.
`)[0];

interface Beetle {
  id: number;
  x: number;
  hp: number;
  flash: number;
}

interface World {
  crits: State;
  x: number;
  walk: number;
  facing: 1 | -1;
  gems: boolean[];
  stars: boolean[];
  beetles: Beetle[];
  nextId: number;
  /** The last roll, where it fell on the strip, and how long it still shows. */
  roll: { value: number; crit: boolean; left: number };
  pop: { x: number; text: string; crit: boolean; left: number };
  cool: number;
  tick: number;
  chased: number;
  held: Button[];
}

const worn = (list: boolean[]) => list.filter(Boolean).length;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper swats beetles in a vegetable bed at night. A strip at the top has a gold part for the chance and a red line near its right end; a marker drops onto the strip at every swat, and when it lands in the gold the number over the beetle is big and yellow. Gems and stars lie on the ground.",
      de: "Eine Imkerin als Pixel Art verscheucht nachts Käfer aus einem Gemüsebeet. Ein Streifen oben hat einen goldenen Teil für die Chance und eine rote Linie kurz vor seinem rechten Ende; bei jedem Schlag fällt eine Markierung auf den Streifen, und landet sie im Gold, ist die Zahl über dem Käfer groß und gelb. Auf dem Boden liegen Edelsteine und Sterne.",
    },
    caption: {
      en: "One roll per swat, and below the chance it crits. The chance starts at one in ten, and a crit does twice the 10. A gem adds a quarter to the chance and a star adds 1 to the multiplier; they are added up, then stopped at three in four and at 4. A swat from behind always crits.",
      de: "Ein Wurf pro Schlag, und liegt er unter der Chance, ist der Treffer kritisch. Die Chance beginnt bei eins zu zehn, und ein kritischer Treffer macht das Doppelte der 10. Ein Edelstein gibt der Chance ein Viertel dazu, ein Stern dem Faktor 1; beides wird zusammengezählt und dann bei drei zu vier und bei 4 gestoppt. Ein Schlag von hinten ist immer kritisch.",
    },
    try: {
      en: "Swat a few beetles with nothing on: the gold is a tenth of the strip and most marks land past it. Pick up all three gems: the gold stops at the red line, not past it. Pick up the stars: 20 becomes 30, then 40, and the third star changes nothing. Walk past a beetle and swat it from behind.",
      de: "Verscheuch ein paar Käfer ohne alles: Das Gold ist ein Zehntel des Streifens, und die meisten Markierungen landen dahinter. Heb alle drei Edelsteine auf: Das Gold hört an der roten Linie auf, nicht dahinter. Heb die Sterne auf: Aus 20 wird 30, dann 40, und der dritte Stern ändert nichts. Geh an einem Käfer vorbei und schlag von hinten.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, pick up", de: "gehen, aufheben" },
    { buttons: ["a"], en: "swat", de: "schlagen" },
    { buttons: ["down"], en: "put everything back", de: "alles zurücklegen" },
  ],
  posterTicks: 720,

  start: () => ({ crits: initialState(), x: 128, walk: 0, facing: 1, gems: GEMS.map(() => false), stars: STARS.map(() => false), beetles: [{ id: 1, x: 158, hp: BEETLE, flash: 0 }, { id: 2, x: 200, hp: BEETLE, flash: 0 }], nextId: 3, roll: { value: 0, crit: false, left: 0 }, pop: { x: 0, text: "", crit: false, left: 0 }, cool: 0, tick: 0, chased: 0, held: [] }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * 1.2;
    const x = Math.max(36, Math.min(W - 8, w.x + move));
    const facing: 1 | -1 = move > 0 ? 1 : move < 0 ? -1 : w.facing;
    let gems = w.gems.map((g, i) => g || Math.abs(GEMS[i] - x) < 4);
    let stars = w.stars.map((g, i) => g || Math.abs(STARS[i] - x) < 4);
    if (input.pressed.down) {
      gems = gems.map(() => false);
      stars = stars.map(() => false);
    }

    // beetles crawl in from the right towards the lettuce
    let beetles = w.beetles.map((b) => ({ ...b, x: b.x - 0.5, flash: Math.max(0, b.flash - 1) }));
    let nextId = w.nextId;
    if (tick % 110 === 10) beetles.push({ id: nextId++, x: W + 8, hp: BEETLE, flash: 0 });

    let crits = w.crits;
    let roll = { ...w.roll, left: Math.max(0, w.roll.left - 1) };
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    let cool = Math.max(0, w.cool - 1);
    if (input.pressed.a && cool === 0) {
      cool = 16;
      const target = beetles.find((b) => (b.x - x) * facing > 0 && Math.abs(b.x - x) <= REACH);
      if (target) {
        // one roll for this swat, the same on every run: the kit's scatter, by the number of the swat
        const value = scatter(crits.hits * 7 + 13);
        const behind = facing < 0; // the beetles look left, so a swat to the left comes from behind
        crits = reduce(crits, { damage: SWAT, roll: value, bonusChance: worn(gems) * GEM, bonusMultiplier: worn(stars) * STAR, guaranteed: behind }, P);
        target.hp -= crits.lastDamage;
        target.flash = 8;
        roll = { value, crit: crits.lastWasCrit, left: 60 };
        pop = { x: target.x, text: crits.lastWasCrit ? `${crits.lastDamage}!` : String(crits.lastDamage), crit: crits.lastWasCrit, left: 40 };
      }
    }
    let chased = w.chased;
    beetles = beetles.filter((b) => {
      if (b.hp <= 0) chased++;
      return b.hp > 0 && b.x > 10;
    });
    const held = (["a", "down"] as Button[]).filter((b) => input.held[b]);
    return { crits, x, walk: stepPhase(w.walk, x - w.x), facing, gems, stars, beetles, nextId, roll, pop, cool, tick, chased, held };
  },

  draw(w, s) {
    sky(s, "night");
    dot(s, 40 + Math.round(Math.sin(w.tick / 40) * 20), 60 + Math.round(Math.cos(w.tick / 30) * 6), Math.floor(w.tick / 10) % 3 === 0 ? "y" : "o");
    dot(s, 190 + Math.round(Math.cos(w.tick / 35) * 16), 70 + Math.round(Math.sin(w.tick / 25) * 5), Math.floor(w.tick / 13) % 3 === 0 ? "y" : "o");
    block(s, 0, GROUND, W, 27, "grass");
    rect(s, 0, GROUND + 6, W, 3, "h");
    for (let x = 4; x < 36; x += 10) draw(s, lettuce, x, GROUND - 4);

    w.gems.forEach((taken, i) => {
      if (!taken) draw(s, sprite("gem"), GEMS[i] - 3, GROUND - 8 + (Math.floor(w.tick / 20 + i) % 2));
    });
    w.stars.forEach((taken, i) => {
      if (!taken) draw(s, sprite("star"), STARS[i] - 3, GROUND - 8 + (Math.floor(w.tick / 20 + i) % 2));
    });

    for (const b of w.beetles) {
      if (b.flash > 0 && b.flash % 2 === 0) continue;
      draw(s, sprite("beetle", Math.floor(w.tick / 10)), b.x - 6, GROUND - 8, { flip: true });
      bar(s, b.x - 6, GROUND - 13, 12, 3, b.hp / BEETLE, "r");
    }

    const swinging = w.cool > 8;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: "walk", arm: swinging ? 1.6 : undefined });
    if (swinging) {
      const ex = w.x + w.facing * 12;
      line(s, w.x + w.facing * 3, GROUND - 13, ex, GROUND - 10, "t");
      rect(s, ex - 2, GROUND - 13, 4, 5, "o");
    }

    if (w.pop.left > 0) {
      const y = GROUND - 26 - Math.floor((40 - w.pop.left) / 4);
      const tx = Math.round(w.pop.x) - Math.floor(digitsWidth(w.pop.text) / 2);
      if (w.pop.crit) {
        // a crit: bigger, by drawing the number twice, a pixel apart, in gold
        digits(s, w.pop.text, tx + 1, y + 1, "o");
        digits(s, w.pop.text, tx, y, "y");
      } else digits(s, w.pop.text, tx, y, "w");
    }

    // the roll strip: gold up to the chance, a red line at the cap, the last roll as a marker
    const chance = chanceOf(P, worn(w.gems) * GEM);
    const multiplier = multiplierOf(P, worn(w.stars) * STAR);
    panel(s, 3, 3, 234, 22);
    rect(s, STRIP_X, 14, STRIP_W, 6, "n");
    rect(s, STRIP_X, 14, Math.round(STRIP_W * chance), 6, "y");
    rect(s, STRIP_X + Math.round(STRIP_W * P.chanceCap), 12, 1, 10, "r");
    if (w.roll.left > 0) {
      const mx = STRIP_X + Math.floor(STRIP_W * w.roll.value);
      const drop = Math.max(0, w.roll.left - 52);
      draw(s, turned(sprite("arrow"), 2), mx - 2, 7 - drop);
      if (w.roll.crit) rect(s, mx, 14, 1, 6, "w");
      else rect(s, mx, 14, 1, 6, "k");
    }
    digits(s, `${Math.round(chance * 100)}%`, STRIP_X + STRIP_W + 4, 15, "k");
    digits(s, `x${multiplier}`, 136, 15, "o");
    for (let i = 0; i < worn(w.gems); i++) draw(s, sprite("gem"), 132 + i * 8, 5);
    for (let i = 0; i < worn(w.stars); i++) draw(s, sprite("star"), 158 + i * 8, 5);
    // crits out of swats that landed
    digits(s, `${w.crits.crits}/${w.crits.hits}`, 186, 9, "k");
    keycap(s, 214, 13, w.held.includes("a"));
    keycap(s, 225, 13, w.held.includes("down"));
  },

  autoplay(tick, w) {
    const t = tick % 720;
    const walkTo = (to: number): Button[] => (Math.abs(w.x - to) < 1.5 ? [] : [w.x < to ? "right" : "left"]);
    const near = w.beetles.find((b) => (b.x - w.x) * w.facing > 0 && Math.abs(b.x - w.x) <= REACH);
    const swat: Button[] = near && w.cool === 0 ? ["a"] : [];
    // her spot, reached from the left so that she faces the beetles coming in
    const guard = (): Button[] => {
      if (w.facing > 0 && Math.abs(w.x - 128) < 4) return swat;
      return w.x > 124 ? ["left"] : ["right"];
    };
    // bare-handed first, then one from behind, then the gems, then the stars, swat with all of it, put it all back
    if (t < 190) return guard();
    if (t < 320) {
      const beetle = w.beetles.find((b) => b.x > 70 && b.x < W);
      if (!beetle || w.crits.hits > 0 && w.pop.left > 0 && w.facing < 0) return [];
      if (w.facing > 0) return w.x < beetle.x + 12 ? ["right"] : ["left"];
      if (w.x < beetle.x) return ["right"];
      return w.x - beetle.x > REACH - 2 ? ["left"] : swat;
    }
    if (t < 420) return worn(w.gems) < 3 ? walkTo(GEMS[0] - 2) : guard();
    if (t < 490) return worn(w.stars) < 3 ? walkTo(STARS[2] + 2) : guard();
    if (t < 708) return guard();
    return t === 710 ? ["down"] : [];
  },
};
