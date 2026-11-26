/* Variable jump height, playable: fireflies hover at three heights over a meadow at night, one of
   them right under a thorny branch. A tap gives a hop, a long press a full jump, and anything in
   between lands in between. How high she goes, and when the rise is cut, is this blueprint's
   reference code. Walking, the fireflies, the thorns and the trail of the last jump are the demo's
   own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, dot, draw, keycap, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 16; // pixels for one of the blueprint's units: a full jump rises about 2.35, 38 pixels
const GROUND = 116;
const HEAD = 22; // her height in pixels, hat to boots
const WALK = 1; // pixels a tick, the demo's own
/** The fireflies: where they hover, as pixels above the top of her hat when she stands. */
const FLIES = [
  { x: 64, above: 3 }, // a hop reaches it
  { x: 128, above: 33 }, // only a full jump does
  { x: 190, above: 17 }, // somewhere in between
];
const THORNS = { x: 64, above: 16 }; // the branch over the first firefly: a full jump runs into it
const START = 22;
const LOOP = 465; // the autoplay's round

interface World {
  body: State;
  x: number;
  facing: number;
  phase: number;
  tick: number;
  caught: boolean[];
  /** Fireflies in the jar, and times her hat met the thorns. */
  jar: number;
  pricks: number;
  /** Ticks left to show a prick. */
  ouch: number;
  /** The highest point of the jump in the air now, or of the last one, in units. */
  peak: number;
  /** The arc of the last jump: every second tick's place, in pixels. */
  trail: number[];
  /** How many ticks the button has been held on the ground and in this jump: the autoplay's own count. */
  held: number;
  /** Which station the autoplay is at: 0 thorns and hop, 1 full jump, 2 in between, 3 home. */
  plan: number;
  /** The autoplay has made its mistake at the thorns this round. */
  tried: boolean;
  /** What happened in the jump in the air now: the firefly it caught (or -1), and whether it met the thorns. */
  got: number;
  pricked: boolean;
}

function stateOf(b: State): string {
  if (b.grounded) return "ground";
  if (b.vy > P.cutSpeed) return "full";
  return b.vy > 0 ? "slow" : "falling";
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper catches fireflies at night. Under a thorny branch she first holds the jump and pricks her hat, then taps it and hops just high enough. Further on she holds the button for a full jump to a high firefly, and a shorter press for one in between. A dotted trail shows the arc of each jump.",
      de: "Eine Imkerin als Pixel Art fängt nachts Glühwürmchen. Unter einem dornigen Ast hält sie erst die Sprungtaste und sticht sich den Hut, dann tippt sie nur und hüpft gerade hoch genug. Weiter vorn hält sie die Taste für einen vollen Sprung zu einem hohen Glühwürmchen und kürzer für eines dazwischen. Eine gepunktete Spur zeigt den Bogen jedes Sprungs.",
    },
    caption: {
      en: "She takes off at 12 units a second. While the button is down she keeps rising; the moment it is up, the rise is cut to 4. So the shortest tap hops about half a unit, a full press reaches about 2.35, and every press in between lands in between. The number is the height of the last jump.",
      de: "Sie springt mit 12 Einheiten pro Sekunde ab. Solange die Taste unten ist, steigt sie weiter; sobald sie oben ist, wird das Steigen auf 4 gekappt. Das kürzeste Tippen hüpft also etwa eine halbe Einheit, ein voller Druck erreicht etwa 2,35, und jeder Druck dazwischen landet dazwischen. Die Zahl ist die Höhe des letzten Sprungs.",
    },
    try: {
      en: "Stand under the thorns and tap the button: you hop to the firefly and miss the branch. Hold it and your hat hits the thorns. At the high firefly, let go halfway up and watch the arc flatten out at once.",
      de: "Stell dich unter die Dornen und tipp die Taste nur an: Du hüpfst zum Glühwürmchen und verfehlst den Ast. Halt sie, und dein Hut stößt an die Dornen. Lass beim hohen Glühwürmchen auf halber Höhe los und sieh, wie der Bogen sofort flacher wird.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump: tap or hold", de: "springen: tippen oder halten" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, 0), x: START, facing: 1, phase: 0, tick: 0, caught: [false, false, false], jar: 0, pricks: 0, ouch: 0, peak: 0, trail: [], held: 0, plan: 0, tried: false, got: -1, pricked: false }),

  step(w, input) {
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let x = w.x + dir * WALK;
    // off the right edge, back in from the left: the meadow goes round
    if (x > W + 8) x = -8;
    if (x < -8) x = W + 8;
    const body = step(w.body, { pressed: input.pressed.a, held: input.held.a, floor: 0 }, P, TICK);
    const took = w.body.grounded && !body.grounded;
    const hat = GROUND - Math.round(body.y * UNIT) - HEAD; // the row of the top of her hat
    const caught = w.caught.slice();
    let { jar, pricks, ouch, plan, tried, got, pricked } = w;
    if (took) {
      got = -1;
      pricked = false;
    }
    FLIES.forEach((f, i) => {
      if (!caught[i] && !pricked && Math.abs(x - f.x) < 7 && hat <= GROUND - HEAD - f.above + 2) {
        caught[i] = true;
        jar++;
        got = i;
        if (i === plan) plan++;
      }
    });
    ouch = Math.max(0, ouch - 1);
    if (!pricked && Math.abs(x - THORNS.x) < 8 && hat <= GROUND - HEAD - THORNS.above) {
      // her hat meets the thorns: ouch, and the firefly of this jump gets away
      pricks++;
      ouch = 30;
      pricked = true;
      tried = true;
      if (got >= 0) {
        caught[got] = false;
        jar--;
        if (plan > got) plan = got;
        got = -1;
      }
    }
    // back at the start with the jar full: the fireflies come back
    if (plan === 3 && Math.abs(x - START) < 1) {
      caught.fill(false);
      plan = 0;
      tried = false;
    }
    const trail = took ? [] : !body.grounded && w.tick % 2 === 0 ? [...w.trail, Math.round(x), Math.round(GROUND - body.y * UNIT)] : w.trail;
    return {
      body,
      x,
      facing: dir !== 0 ? dir : w.facing,
      phase: body.grounded ? stepPhase(w.phase, x - w.x) : w.phase,
      tick: w.tick + 1,
      caught,
      jar,
      pricks,
      ouch,
      peak: took ? body.y : body.grounded ? w.peak : Math.max(w.peak, body.y),
      trail,
      held: input.held.a ? w.held + 1 : 0,
      plan,
      tried,
      got,
      pricked,
    };
  },

  draw(w, s) {
    sky(s, "night");
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 220, GROUND - 18);
    draw(s, sprite("bush"), 150, GROUND - 5);
    // the thorny branch over the first firefly
    const branch = GROUND - HEAD - THORNS.above;
    line(s, 0, branch - 9, THORNS.x + 10, branch - 6, "t");
    line(s, 0, branch - 8, THORNS.x + 10, branch - 5, "t");
    rect(s, THORNS.x - 10, branch - 6, 22, 2, "t");
    draw(s, sprite("bush"), 2, branch - 14);
    const thorns = turned(sprite("spikes"), 2);
    draw(s, thorns, THORNS.x - 9, branch - 4);
    draw(s, thorns, THORNS.x - 1, branch - 4);
    // the fireflies, glowing
    FLIES.forEach((f, i) => {
      if (w.caught[i]) return;
      const fy = GROUND - HEAD - f.above + Math.round(Math.sin(w.tick / 9 + i * 2));
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) dot(s, f.x + dx, fy + dy, "o");
      rect(s, f.x - 1, fy - 1, 3, 3, "y");
    });
    // the arc of the last jump
    for (let i = 0; i < w.trail.length; i += 2) dot(s, w.trail[i], w.trail[i + 1] - 1, "q");

    const now = stateOf(w.body);
    const feet = GROUND - Math.round(w.body.y * UNIT);
    keeper(s, w.x, feet, { phase: w.phase, facing: w.facing, pose: now === "ground" ? (w.tick > 0 ? "walk" : "stand") : "air", colors: w.ouch > 0 && Math.floor(w.ouch / 4) % 2 === 0 ? { c: "p" } : undefined });
    if (w.ouch > 0) digits(s, "!", Math.round(w.x) + 7, feet - HEAD - 6, "r");

    // the jar, the pricks, the height of the last jump and the button
    panel(s, 3, 3, 64, 13);
    draw(s, recolor(sprite("jar"), { w: "y" }), 6, 5);
    digits(s, w.jar, 17, 7, "k");
    draw(s, recolor(sprite("spikes"), { e: "m" }), 30, 7);
    digits(s, w.pricks, 41, 7, w.pricks > 0 ? "r" : "k");
    const height = w.peak.toFixed(2);
    panel(s, W - 50, 3, 47, 13);
    digits(s, height, W - 38 - digitsWidth(height) / 2 + 8, 7, "k");
    keycap(s, W - 14, 5, w.held > 0);
  },

  state: (w) => stateOf(w.body),

  autoplay(_tick, w) {
    const target = w.plan < 3 ? FLIES[w.plan].x : START + (START < w.x ? W + 16 : 0);
    if (!w.body.grounded) {
      // in the air: keep the button down for as long as this jump wants it
      const station = FLIES.findIndex((f) => Math.abs(f.x - w.x) < 2);
      const keep = station === 0 ? !w.tried : station === 1 ? true : w.held < 5;
      return keep && w.held > 0 ? ["a"] : [];
    }
    if (w.plan === 3) return Math.abs(w.x - START) < 1 ? [] : ["right"];
    // back at the start: wait for the next round
    if (w.plan === 0 && !w.tried && Math.abs(w.x - START) < 1 && w.tick % LOOP > LOOP - 40) return [];
    if (Math.abs(w.x - target) > 0.5) return [target > w.x ? "right" : "left"];
    // under the firefly: wait a moment, then jump; at the thorns the first press is held too long
    if (w.held > 0) return w.plan === 0 && w.tried ? [] : ["a"];
    return w.tick % 30 === 0 ? ["a"] : [];
  },
};
