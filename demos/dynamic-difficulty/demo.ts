/* Dynamic difficulty, playable: wasps fly one after another from a nest towards the hive, and the
   beekeeper swats them. A wasp swatted is a fight won, a wasp that reaches the hive a fight lost.
   The running average, when the game may judge, which way the level moves, where it stops, and how
   much faster the wasps of a level fly are this blueprint's reference code. The wasps, the swatting
   and the nest are the demo's own. A wasp keeps the speed it was born with, so a change never
   catches one in the middle of its flight. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, disc, dot, draw, frame, panel, pips, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce, strength } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const HIVE = 24;
const HER = 52;
const ZONE = { from: HER + 4, to: HER + 34 }; // where her swatter reaches
const NEST = { x: 212, y: 52 };
const SPACING = 20; // ticks between two wasps
const BASE = 2.6; // pixels a tick of a wasp at the normal level: the demo's own

const SWATTER = make(`
.kkk.
kmmmk
kmmmk
kmmmk
.kkk.
..t..
..t..
..t..
`)[0];
const SWATTER_FORWARD = make(`
...kkk..
...kmmk.
tttkmmk.
...kmmk.
...kkk..
`)[0];

interface Wasp {
  x: number;
  y: number;
  /** The speed it was born with. */
  speed: number;
}

interface World {
  dd: State;
  wasps: Wasp[];
  born: number;
  /** Fights so far, won and lost. */
  results: number;
  swing: number;
  puff: { x: number; y: number; left: number };
  sting: number;
  /** Ticks since the level last moved, to show the step. */
  moved: number;
  tick: number;
}

/** The autoplay's plan for fight number n: win 18 (up to the hardest level), lose 3 (one step
    back), win two and lose one three times (the quiet zone), then lose one (back to where it began). */
function plan(n: number): boolean {
  const r = n % 31;
  if (r < 18) return true;
  if (r < 21) return false;
  if (r < 30) return (r - 21) % 3 !== 2;
  return false;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper with a swatter guards her hive from wasps flying in from a paper nest. A gauge at the top shows the level, a needle for how she is doing with a green quiet zone, and six pips for the fights since the last change. While she swats every wasp the level climbs, the nest swells and the wasps fly faster; when some get through it steps back.",
      de: "Eine Imkerin als Pixel Art mit einer Klatsche schützt ihren Bienenstock vor Wespen aus einem Papiernest. Eine Anzeige oben zeigt die Stufe, eine Nadel für ihre Ergebnisse mit grüner Ruhezone und sechs Punkte für die Kämpfe seit der letzten Änderung. Solange sie jede Wespe erwischt, steigt die Stufe, das Nest schwillt an, und die Wespen werden schneller; kommen einige durch, geht es einen Schritt zurück.",
    },
    caption: {
      en: "The game aims for 7 wins in 10 and leaves her alone while the needle stays between 0.5 and 0.9. It judges only after 6 fights since the last change, moves one step, each step 10 in 100 faster, and stops 3 steps down or 2 up.",
      de: "Das Spiel zielt auf 7 Siege von 10 und lässt sie in Ruhe, solange die Nadel zwischen 0,5 und 0,9 bleibt. Es urteilt erst nach 6 Kämpfen seit der letzten Änderung, geht einen Schritt, jeder 10 von 100 schneller, und hält 3 Schritte nach unten oder 2 nach oben an.",
    },
    try: {
      en: "Swat every wasp: after six the level goes one step up and the needle jumps back to the middle. Let five in a row through: nothing happens yet, the sixth brings it down. Win two, lose one, again and again: the needle stays in the green and the level stays put. Take a break and the pips empty, but the level stays.",
      de: "Erwisch jede Wespe: Nach sechs geht die Stufe einen Schritt hoch, und die Nadel springt zurück in die Mitte. Lass fünf hintereinander durch: Noch passiert nichts, die sechste bringt sie herunter. Gewinn zwei, verlier eine, immer wieder: Die Nadel bleibt im Grünen, und die Stufe bleibt. Mach eine Pause, und die Punkte leeren sich, aber die Stufe bleibt.",
    },
  },
  controls: [
    { buttons: ["a"], en: "swat", de: "klatschen" },
    { buttons: ["b"], en: "take a break", de: "Pause machen" },
  ],
  posterTicks: 681,

  start: () => ({ dd: initialState(P), wasps: [], born: 0, results: 0, swing: 0, puff: { x: 0, y: 0, left: 0 }, sting: 0, moved: 999, tick: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    let { dd, born, results, swing, puff, sting, moved } = w;
    const before = dd.level;
    let wasps = w.wasps.map((x) => ({ ...x, x: x.x - x.speed }));
    // a new wasp leaves the nest now and then, as fast as the level says at its birth
    if (tick % SPACING === 0) {
      wasps.push({ x: NEST.x - 6, y: 78 + Math.floor(scatter(born) * 16), speed: BASE * strength(dd.level, P) });
      born++;
    }
    // one that reaches the hive is a fight lost
    const through = wasps.filter((x) => x.x <= HIVE + 8);
    for (let i = 0; i < through.length; i++) {
      dd = reduce(dd, { type: "result", won: false }, P);
      results++;
      sting = 14;
    }
    wasps = wasps.filter((x) => x.x > HIVE + 8);

    if (input.pressed.a && swing === 0) {
      swing = 8;
      const target = wasps.find((x) => x.x >= ZONE.from && x.x <= ZONE.to);
      if (target) {
        // swatted: a fight won
        dd = reduce(dd, { type: "result", won: true }, P);
        results++;
        puff = { x: target.x, y: target.y, left: 12 };
        wasps = wasps.filter((x) => x !== target);
      }
    }
    // a break: the level stays, the count of results starts over
    if (input.pressed.b) dd = reduce(dd, { type: "resume" }, P);
    moved = dd.level !== before ? 0 : moved + 1;
    return { dd, wasps, born, results, swing: Math.max(0, swing - 1), puff: { ...puff, left: Math.max(0, puff.left - 1) }, sting: Math.max(0, sting - 1), moved, tick };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    const level = w.dd.level;

    // the tree on the right with the wasps' nest, bigger and darker the harder the level
    rect(s, 218, 40, 6, GROUND - 40, "t");
    rect(s, 196, 38, 40, 3, "t");
    draw(s, sprite("bush"), 200, 31);
    draw(s, sprite("bush"), 222, 30);
    const size = 7 + level;
    rect(s, NEST.x - 1, 41, 2, 4, "h");
    disc(s, NEST.x, NEST.y + 2, size, "k");
    disc(s, NEST.x, NEST.y + 2, size - 1, level > 0 ? "m" : level < 0 ? "e" : "d");
    for (let i = -size + 3; i < size - 1; i += 3) rect(s, NEST.x - size + 2, NEST.y + 2 + i, size * 2 - 4, 1, level > 0 ? "n" : "m");
    disc(s, NEST.x, NEST.y + size, 1.5, "k");

    // the hive on its stand, shaking when a wasp gets in
    const shake = w.sting > 0 ? (w.sting % 2 === 0 ? 1 : -1) : 0;
    rect(s, HIVE - 6, GROUND - 8, 2, 8, "h");
    rect(s, HIVE + 4, GROUND - 8, 2, 8, "h");
    rect(s, HIVE - 8, GROUND - 9, 16, 2, "t");
    draw(s, sprite("hive"), HIVE - 7 + shake, GROUND - 19);
    if (w.sting > 0) digits(s, "!", HIVE - 1, GROUND - 30, "r");

    // where her swatter reaches
    rect(s, ZONE.from, GROUND, ZONE.to - ZONE.from, 2, "l");
    for (let x = ZONE.from; x <= ZONE.to; x += 4) dot(s, x, GROUND - 1, "l");
    for (const wasp of w.wasps) {
      const y = wasp.y + Math.round(Math.sin((w.tick + wasp.y) / 5) * 2);
      // a trail as long as its speed: the faster ones show it
      const trail = Math.round(wasp.speed * 4);
      for (let i = 0; i < trail; i += 2) dot(s, wasp.x + 6 + i, y + 3, i < trail / 2 ? "e" : "a");
      draw(s, sprite("wasp", Math.floor(w.tick / 3)), wasp.x - 5, y, { flip: true });
    }
    if (w.puff.left > 0) draw(s, sprite("puff", w.puff.left > 6 ? 0 : 1), w.puff.x - 3, w.puff.y);

    const arm = w.swing > 4 ? 2.8 : w.swing > 0 ? 1.4 : 2.2;
    keeper(s, HER, GROUND, { pose: "stand", facing: 1, arm });
    const gx = Math.round(HER - 0.5 + Math.sin(arm) * 4);
    const gy = Math.round(GROUND - 14 + Math.cos(arm) * 4);
    if (w.swing > 0 && w.swing <= 4) draw(s, SWATTER_FORWARD, gx, gy - 2);
    else draw(s, SWATTER, gx - 2, gy - 7);

    // the gauge: the level, the needle with its quiet zone and target, the fights since the last change
    panel(s, 3, 3, W - 6, 21);
    for (let l = -P.maxEase; l <= P.maxToughen; l++) {
      const x = 8 + (l + P.maxEase) * 10;
      const ink = l < 0 ? "l" : l > 0 ? "o" : "y";
      rect(s, x, 7, 9, 9, l === level ? ink : "d");
      if (l === level) frame(s, x - 1, 6, 11, 11, w.moved < 40 && Math.floor(w.moved / 5) % 2 === 0 ? "r" : "k");
      if (l === 0) rect(s, x + 3, 18, 3, 2, "k");
    }
    // how fast the wasps of this level are, from the reference
    digits(s, `x${strength(level, P).toFixed(2)}`, 70, 9, "k");
    const mx = 96;
    const mw = 80;
    rect(s, mx, 9, mw, 6, "n");
    rect(s, mx + Math.round((P.target - P.tolerance) * mw), 9, Math.round(P.tolerance * 2 * mw), 6, "l");
    rect(s, mx + Math.round(P.target * mw), 7, 1, 10, "g");
    const needle = mx + Math.round(w.dd.average * mw);
    rect(s, needle, 6, 1, 12, "k");
    rect(s, needle - 1, 17, 3, 2, "k");
    pips(s, 190, 10, P.minResults, Math.min(w.dd.samples, P.minResults), "b");
  },

  state: (w) => phase(w.dd, P),

  autoplay(_tick, w) {
    // swat the first wasp in reach when the plan says this fight is won, let it through when not
    const first = w.wasps.find((x) => x.x >= ZONE.from && x.x <= ZONE.to);
    if (!first || w.swing > 0) return [];
    const leading = w.wasps.reduce((low, x) => (x.x < low ? x.x : low), Infinity);
    if (first.x !== leading) return [];
    return plan(w.results) && first.x < ZONE.from + 20 ? ["a"] : [];
  },
};
