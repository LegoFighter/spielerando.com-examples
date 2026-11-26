/* Dash, playable: the beekeeper crosses two stone ledges high over a gorge at dusk and comes down
   to the meadow below. The gap between the ledges is too wide to walk across, so she dashes: flat,
   with no fall while it lasts. Where the dash takes her, that it stays level, the wait after it and
   that the one dash she has in the air comes back only on landing are this blueprint's reference
   code. The ledges, the walls of the ledges and the walk round again are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 10; // pixels for one unit: a dash of 3.24 units is about a seventh of the picture
const BASE = 126; // the row of height 0, the meadow
const PIT = -12; // the bottom of the gorge, far below the picture
/** The ground: [from, to, height] in units. Between the first two ledges the gorge goes down. */
const LEDGES = [[-2, 7, 7], [9.6, 13, 6], [13, 26, 0]] as const;
const START = 1;
const AROUND = 24.6; // past this on the meadow she walks out of the picture and starts again at the top
const GHOSTS = { c: "e", y: "e", o: "e", s: "e", b: "e", u: "e", k: "e", d: "e", n: "e", w: "e" } as const;

interface World {
  body: State;
  walk: number;
  tick: number;
  /** Where she was on the last few ticks of a dash, for the trail. */
  trail: number[];
  /** Ticks left to show a press that did nothing. */
  shrug: number;
  rounds: number;
  falls: number;
  again: boolean;
}

const floorAt = (x: number) => {
  for (const [a, b, h] of LEDGES) if (x >= a && x < b) return h;
  return PIT;
};

const begin = (): State => ({ ...initialState(P, LEDGES[0][2]), x: START });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands on a high stone ledge at dusk. She dashes across a gap to a second ledge in a flat line, leaving a faint trail, then dashes off the end of that ledge and falls a long way to a meadow below. A single square at the top goes dark when her dash is used and lights again when she lands.",
      de: "Eine Imkerin als Pixel Art steht in der Abenddämmerung auf einem hohen Felsvorsprung. Sie sprintet in gerader Linie über eine Lücke zu einem zweiten Vorsprung und zieht eine blasse Spur hinter sich her, dann sprintet sie vom Ende dieses Vorsprungs und fällt tief auf eine Wiese. Ein einzelnes Kästchen oben wird dunkel, wenn ihr Sprint verbraucht ist, und leuchtet wieder, wenn sie landet.",
    },
    caption: {
      en: "A dash goes 18 units a second for 0.18 seconds, so it always covers the same distance, and she does not fall while it lasts. After it she waits 0.4 seconds, and in the air she has 1 dash until she touches the ground again.",
      de: "Ein Sprint läuft 0,18 Sekunden lang mit 18 Einheiten pro Sekunde, deckt also immer dieselbe Strecke ab, und solange er dauert, fällt sie nicht. Danach wartet sie 0,4 Sekunden, und in der Luft hat sie 1 Sprint, bis sie wieder den Boden berührt.",
    },
    try: {
      en: "Walk off the first ledge and dash right away while falling: she flies level and makes it. Dash, then press again at once: the red cross shows the press did nothing. Dash off the second ledge and press while you fall: the square is dark and nothing happens until you land.",
      de: "Lauf über die Kante des ersten Vorsprungs und sprinte gleich im Fallen: Sie fliegt waagrecht und schafft es. Sprinte und drück sofort noch einmal: Das rote Kreuz zeigt, dass der Druck nichts bewirkt hat. Sprinte vom zweiten Vorsprung und drück im Fallen: Das Kästchen ist dunkel, und bis zur Landung passiert nichts.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, aim", de: "gehen, zielen" },
    { buttons: ["b"], en: "dash", de: "sprinten" },
  ],
  posterTicks: 591,

  start: () => ({ body: begin(), walk: 0, tick: 0, trail: [], shrug: 0, rounds: 0, falls: 0, again: false }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    let body = step(before, { pressed: input.pressed.b, move, floor: floorAt(before.x) }, P, TICK);
    // the side of a higher ledge is a wall: the demo's own, the dash knows nothing of walls
    if (floorAt(body.x) > body.y + 1e-6) {
      for (const [a, b] of LEDGES) {
        if (before.x < a && body.x >= a) body = { ...body, x: a - 0.01 };
        if (before.x >= b && body.x < b) body = { ...body, x: b };
      }
    }
    if (body.x < 0.4) body = { ...body, x: 0.4 };
    const ignored = input.pressed.b && !body.dashing ? 1 : 0;
    const trail = body.dashing ? [...w.trail, before.x].slice(-4) : [];
    const next: World = { ...w, body, walk: body.grounded && !body.dashing ? stepPhase(w.walk, move * P.runSpeed * TICK * UNIT) : w.walk, tick, trail, shrug: ignored ? 24 : Math.max(0, w.shrug - 1), again: false };
    // into the gorge, or out of the picture on the meadow: back to the top ledge
    if (body.y < -1 && body.x < LEDGES[2][0]) return { ...next, body: begin(), trail: [], falls: w.falls + 1, again: true };
    if (body.x > AROUND) return { ...next, body: begin(), trail: [], rounds: w.rounds + 1, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "dusk");
    const px = (u: number) => Math.round(u * UNIT);
    const row = (h: number) => Math.round(BASE - h * UNIT);
    // the meadow below, and the two stone ledges with their pillars going down into the gorge
    block(s, px(LEDGES[2][0]), row(0), px(LEDGES[2][1] - LEDGES[2][0]), H - row(0), "grass");
    draw(s, sprite("tree"), 160, row(0) - 18);
    draw(s, sprite("hive"), 204, row(0) - 10);
    draw(s, sprite("flower"), 184, row(0) - 7);
    draw(s, sprite("bush"), 224, row(0) - 5);
    for (const [a, b, h] of LEDGES.slice(0, 2)) block(s, px(a), row(h), px(b - a), H - row(h), "stone", px(a));
    const mode = phase(w.body);
    const feet = row(w.body.y);
    // where she was four ticks ago, as a pale shadow
    if (w.trail.length === 4) keeper(s, px(w.trail[0]), feet, { pose: "air", facing: w.body.dashDir, colors: GHOSTS });
    keeper(s, px(w.body.x), feet, { phase: w.walk, facing: w.body.facing, pose: !w.body.grounded || w.body.dashing ? "air" : "walk" });
    if (w.body.dashing) for (let k = 0; k < 3; k++) rect(s, px(w.body.x) - w.body.dashDir * (8 + k * 4) - 1, feet - 6 - k * 5, 4, 1, "w");
    if (w.shrug > 0) digits(s, "x", px(w.body.x) - 1, feet - 31, "r");

    // the dash she has, and the wait before the next one
    panel(s, W - 52, 3, 49, 13);
    pips(s, W - 47, 7, P.dashes, w.body.dashesLeft, "y", "n", 5);
    bar(s, W - 37, 7, 30, 5, w.body.cooldownLeft / P.cooldownTime, "m", "c");
    // rounds made, and falls into the gorge
    panel(s, 3, 3, 50, 13);
    draw(s, sprite("flower"), 6, 6);
    digits(s, w.rounds, 13, 7, "k");
    draw(s, sprite("drop"), 30, 6);
    digits(s, w.falls, 37, 7, "k");
  },

  state: (w) => phase(w.body),

  restarted: (w) => w.again,

  autoplay(_tick, w) {
    const b = w.body;
    const x = b.x;
    // first time round: dash from the edge; second: walk off and dash in the air, a moment into the fall
    const fromEdge = w.rounds % 2 === 0;
    if (x < 6.4) return w.tick % 600 < 30 && w.rounds === 0 ? [] : ["right"];
    if (x < LEDGES[1][0] && b.dashesLeft > 0 && !b.dashing) {
      if (fromEdge && b.grounded) return ["right", "b"];
      if (!fromEdge && !b.grounded && b.y < LEDGES[0][2] - 0.25) return ["right", "b"];
      return ["right"];
    }
    // on the second ledge: once a press while it still cools down, then off the far end in a dash
    if (b.grounded && x < LEDGES[1][1] - 0.6) return phase(b) === "cooling" && w.shrug === 0 && b.cooldownLeft < 0.3 ? ["right", "b"] : ["right"];
    if (b.grounded && x < LEDGES[1][1]) return b.dashesLeft > 0 && phase(b) === "ready" ? ["right", "b"] : ["right"];
    return b.grounded ? ["right"] : [];
  },
};
