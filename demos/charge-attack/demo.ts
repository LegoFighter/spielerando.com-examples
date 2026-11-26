/* Charge attack, playable: three boulders block the path to the hives, marked 10, 25 and 40, and the
   beekeeper has a mallet. A boulder breaks under one blow at least as hard as its number. How hard a
   blow is, how slow she walks while she charges, that a sting breaks the charge and how long she
   waits after a blow are this blueprint's reference code. The boulders, the wasp and the walk along
   the path are the demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { type Stage, W, bar, block, digits, digitsWidth, disc, dot, draw, keycap, line, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, damageFor, initialState, moveScale, phase, share, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 106;
const SPEED = 1; // pixels a tick at full speed: the demo's own
const START = 16;
const REACH = 16; // how far in front of her the mallet lands
/** The boulders: where they stand and how hard a blow must be to break them. */
const BOULDERS: { x: number; needs: number }[] = [
  { x: 76, needs: 10 },
  { x: 136, needs: 25 },
  { x: 196, needs: 40 },
];

const boulder = make(`
....kkkkkk....
..kkmmmmmmkk..
.kmmmemmmmmmk.
kmmeemmmmmmmmk
kmmmmmmmmmmmnk
kmmmmmmmmmmmnk
kmmmmmmmmmmnnk
kmmmmmmmmmnnnk
.knnmmmmmnnnk.
..kkkkkkkkkk..
`)[0];

interface World {
  arm: State;
  x: number;
  walk: number;
  broken: boolean[];
  /** The wasp by the middle boulder: -1 not yet out, then its place, and whether it has stung and flies off. */
  wasp: { x: number; away: number } | null;
  waspSent: boolean;
  tick: number;
  rounds: number;
  /** The number over the boulder after a blow: the blow's strength, and whether it broke the boulder. */
  pop: { x: number; text: string; broke: boolean; left: number };
  /** Ticks since the last blow, for the swing of the mallet. */
  swung: number;
  aHeld: boolean;
}

const fresh = (): boolean[] => BOULDERS.map(() => false);

/** The mallet in her hand: the handle along the arm and a head at its end. */
function mallet(s: Stage, x: number, ground: number, angle: number): void {
  const sx = x;
  const sy = ground - 14;
  const hx = sx + Math.sin(angle) * 4;
  const hy = sy + Math.cos(angle) * 4;
  const ex = sx + Math.sin(angle) * 13;
  const ey = sy + Math.cos(angle) * 13;
  line(s, hx, hy, ex, ey, "t");
  disc(s, ex, ey, 2.5, "h");
  dot(s, ex - 1, ey - 1, "t");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper with a wooden mallet walks along a sandy path towards three grey boulders marked 10, 25 and 40. She holds the mallet back while a bar and a number over her hat climb, then brings it down: the small boulder breaks to a tap, the middle one needs a longer hold, and a wasp that stings her during a hold makes her drop the charge.",
      de: "Eine Imkerin als Pixel Art mit einem Holzhammer geht einen sandigen Weg entlang auf drei graue Felsbrocken zu, beschriftet mit 10, 25 und 40. Sie hält den Hammer zurück, während Balken und Zahl über ihrem Hut steigen, dann schlägt sie zu: Der kleine Brocken bricht schon bei einem Tipp, der mittlere braucht längeres Halten, und eine Wespe, die sie dabei sticht, nimmt ihr die ganze Ladung.",
    },
    caption: {
      en: "A tap is a blow of 10. Holding longer climbs in a straight line to 40 after 1.2 seconds, and holding past that adds nothing. While she charges she walks at 0.4 of her speed, and a sting in that time throws the charge away and leaves her dazed for half a second.",
      de: "Ein Tipp ist ein Schlag von 10. Längeres Halten steigt gleichmäßig bis 40 nach 1,2 Sekunden, und länger halten bringt nichts mehr. Beim Aufladen geht sie mit 0,4 ihres Tempos, und ein Stich in dieser Zeit wirft die Ladung weg und lässt sie eine halbe Sekunde benommen.",
    },
    try: {
      en: "Tap at the 10 and it breaks. Tap at the 25: a grey 10, nothing breaks. Hold until the number over your hat shows 25. At the 40, keep holding after the bar is full: the number stays at 40. Start a hold while the wasp comes, and see what a sting does.",
      de: "Tipp bei der 10, und sie bricht. Tipp bei der 25: eine graue 10, nichts bricht. Halt, bis die Zahl über deinem Hut 25 zeigt. Bei der 40 halt weiter, wenn der Balken voll ist: Die Zahl bleibt bei 40. Fang zu halten an, während die Wespe kommt, und sieh, was ein Stich macht.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "hold to charge, let go", de: "halten, loslassen" },
  ],
  posterTicks: 690,

  start: () => ({ arm: initialState(), x: START, walk: 0, broken: fresh(), wasp: null, waspSent: false, tick: 0, rounds: 0, pop: { x: 0, text: "", broke: false, left: 0 }, swung: 99, aHeld: false }),

  step(w, input) {
    const tick = w.tick + 1;
    // she walks at the share of her speed the reference gives: slower while charging, not at all after a blow
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * SPEED * moveScale(w.arm, P);
    let x = Math.max(8, w.x + move);
    // a boulder that still stands is in the way
    for (const [i, b] of BOULDERS.entries()) if (!w.broken[i] && x > b.x - 13 && w.x <= b.x - 13) x = b.x - 13;
    let broken = w.broken;
    let rounds = w.rounds;
    let waspSent = w.waspSent;
    if (x > W + 6) {
      x = -6;
      broken = fresh();
      rounds++;
      waspSent = false;
    }

    // a wasp comes out when she reaches the middle boulder
    let wasp = w.wasp ? { x: w.wasp.x + (w.wasp.away > 0 ? 2.5 : -1.5), away: w.wasp.away > 0 ? w.wasp.away + 1 : 0 } : null;
    if (wasp && (wasp.away > 60 || wasp.x < -10)) wasp = null;
    if (!waspSent && !broken[1] && Math.abs(x - (BOULDERS[1].x - 13)) < 2) {
      wasp = { x: W + 8, away: 0 };
      waspSent = true;
    }
    const stings = wasp !== null && wasp.away === 0 && Math.abs(wasp.x - x) < 6;
    if (stings && wasp) wasp = { ...wasp, away: 1 };

    const arm = step(w.arm, { pressed: input.pressed.a, held: input.held.a, hit: stings }, P, TICK);
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    let swung = w.swung + 1;
    if (arm.damage > 0) {
      swung = 0;
      // the blow lands on the boulder right in front of her, if there is one
      const target = BOULDERS.findIndex((b, i) => !broken[i] && b.x - x > 0 && b.x - x <= REACH);
      const breaks = target >= 0 && arm.damage >= BOULDERS[target].needs - 1e-9;
      if (breaks) broken = broken.map((d, i) => d || i === target);
      pop = { x: target >= 0 ? BOULDERS[target].x : x + 12, text: String(Math.round(arm.damage)), broke: breaks, left: 40 };
    }
    return { arm, x, walk: stepPhase(w.walk, x - w.x), broken, wasp, waspSent, tick, rounds, pop, swung, aHeld: input.held.a };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    block(s, 0, GROUND, W, 29, "sand");
    draw(s, sprite("tree"), 4, GROUND - 18);
    draw(s, sprite("hive"), 224, GROUND - 10);
    for (const [i, b] of BOULDERS.entries()) {
      if (w.broken[i]) {
        draw(s, sprite("rock"), b.x - 9, GROUND - 6);
        dot(s, b.x + 4, GROUND - 2, "m");
        dot(s, b.x + 6, GROUND - 1, "n");
        continue;
      }
      draw(s, boulder, b.x - 7, GROUND - 10);
      digits(s, b.needs, b.x - Math.floor(digitsWidth(b.needs) / 2), GROUND - 7, "k");
    }

    const now = phase(w.arm);
    const charging = now === "charging" || now === "full";
    // the mallet: held back further the fuller the charge, swung down after a blow, hanging while dazed
    const angle = charging ? -1 - 1.6 * share(w.arm.charge, P) : w.swung < 10 ? 1.4 + w.swung * 0.05 : now === "staggered" ? 1.3 : 0.8;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: 1, pose: now === "staggered" ? "crouch" : "walk", arm: angle });
    mallet(s, w.x, GROUND + (now === "staggered" ? 5 : 0), angle);

    if (charging) {
      const full = now === "full";
      bar(s, Math.round(w.x) - 9, GROUND - 34, 18, 4, share(w.arm.charge, P), full && Math.floor(w.tick / 4) % 2 === 0 ? "w" : full ? "y" : "o");
      const would = Math.round(damageFor(w.arm.charge, P));
      digits(s, would, Math.round(w.x) + 11, GROUND - 35, "k");
    } else if (now === "staggered") {
      for (let i = 0; i < 3; i++) {
        const a = w.tick / 8 + (i * Math.PI * 2) / 3;
        rect(s, w.x + Math.cos(a) * 8, GROUND - 22 + Math.sin(a) * 2, 2, 2, "y");
      }
    } else if (now === "recovery") {
      bar(s, Math.round(w.x) - 9, GROUND - 34, 18, 4, w.arm.timer / P.recoveryTime, "m");
    }

    if (w.wasp) draw(s, sprite("wasp", Math.floor(w.tick / 4)), w.wasp.x - 5, GROUND - 24 - (w.wasp.away > 0 ? w.wasp.away / 2 : Math.sin(w.tick / 6) * 2), { flip: w.wasp.away === 0 });

    if (w.pop.left > 0) {
      const y = GROUND - 26 - Math.floor((40 - w.pop.left) / 5);
      digits(s, w.pop.text, w.pop.x - Math.floor(digitsWidth(w.pop.text) / 2), y, w.pop.broke ? "r" : "m");
      if (w.pop.broke && w.pop.left > 30) for (let i = 0; i < 6; i++) dot(s, w.pop.x + Math.cos(i) * (44 - w.pop.left), GROUND - 6 + Math.sin(i) * (44 - w.pop.left) * 0.6, "n");
    }

    panel(s, 3, 3, 46, 12);
    pips(s, 7, 7, 3, w.broken.filter(Boolean).length, "y");
    digits(s, w.rounds, 30, 7, "k");
    draw(s, sprite("flag"), 38, 3);
    keycap(s, W - 13, 4, w.aHeld);
  },

  state: (w) => phase(w.arm),

  autoplay(_tick, w) {
    const now = phase(w.arm);
    const i = w.broken.findIndex((d) => !d);
    if (i < 0) return ["right"];
    const b = BOULDERS[i];
    const at = w.x >= b.x - 14;
    const held: Button[] = [];
    if (i === 0) {
      // a tap at the small one
      if (!at) return ["right"];
      if (now === "ready" && !w.aHeld) return ["a"];
      return [];
    }
    if (i === 1) {
      if (!at) return ["right"];
      // start a hold as the wasp comes, and get stung; once it is gone, hold up to 25 and let go
      if (w.wasp && w.wasp.away === 0) return w.wasp.x - w.x < 44 && now !== "staggered" ? ["a"] : [];
      if (now === "ready" && w.wasp === null && w.aHeld) return [];
      if (now === "ready" && w.wasp === null) return ["a"];
      if (now === "charging" && damageFor(w.arm.charge, P) < 25) return ["a"];
      return [];
    }
    // the big one: charge while walking up to it, slowly, still holding when the bar is full, and let go there
    if (w.x < b.x - 80 || now === "recovery") return w.x < b.x - 80 ? ["right"] : [];
    if (at && now === "full") return [];
    held.push("a");
    if (!at) held.push("right");
    return held;
  },
};
