/* Crouch slide, playable: the beekeeper runs through a workshop from the step at the back to the
   door, and two workbenches are too low to pass standing. She can crawl under them or slide. The
   speed the slide starts at, how it slows, when it ends, the wait before the next one and that she
   stays low under a bench are this blueprint's reference code. The floor, the step, the benches, the
   bump against a bench and the clock are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, isLow, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 14; // pixels for one unit
const FLOOR = 112; // the row the workshop floor's top is on
const STEP = 5; // the raised floor at the back ends here, units
const STEP_HIGH = 1; // and is this much higher
const FALL = 40;
const START = 1;
const DOOR = 16.6;
/** The workbenches, [from, to] in units. Their boards are lower than she is tall when she stands. */
const BENCHES = [[8.4, 10.9], [12.9, 14.7]] as const;
const BOARD = 18; // pixels from the floor to the underside of a board
const HALF = 0.35; // half her width, units

interface World {
  body: State;
  y: number;
  vy: number;
  facing: number;
  walk: number;
  tick: number;
  /** Ticks since this run began, or -1 before she has moved; the last and the best time, in ticks. */
  run: number;
  last: number;
  best: number;
  rounds: number;
  /** The speed the last slide started at, as the reference gave it, and for how long it still shows. */
  pop: { value: number; left: number };
  /** The tick this run began on, so each run starts with a short pause. */
  began: number;
  again: boolean;
}

const floorAt = (x: number) => (x < STEP ? STEP_HIGH : 0);
const under = (x: number) => BENCHES.some(([a, b]) => x + HALF > a && x - HALF < b);

const fresh = (): World => ({ body: initialState(P, START), y: STEP_HIGH, vy: 0, facing: 1, walk: 0, tick: 0, run: -1, last: 0, best: 0, rounds: 0, pop: { value: 0, left: 0 }, began: 0, again: false });

const seconds = (ticks: number) => (ticks / 60).toFixed(1);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper runs through a workshop towards a door, past two low workbenches. In one run she stops at each bench and crawls under it; in the next she runs at it and slides under on her boots, with a puff of dust, and the clock at the top shows the faster time. A number next to it shows her speed jump up when a slide starts.",
      de: "Eine Imkerin als Pixel Art rennt durch eine Werkstatt auf eine Tür zu, an zwei niedrigen Werkbänken vorbei. In einem Lauf bleibt sie vor jeder Bank stehen und kriecht darunter durch; im nächsten rennt sie darauf zu und rutscht mit einer Staubwolke darunter, und die Uhr oben zeigt die schnellere Zeit. Eine Zahl daneben zeigt, wie ihre Geschwindigkeit beim Rutschen hochspringt.",
    },
    caption: {
      en: "Crouch at a run of 4 or more and she slides off at 1.25 times her speed, never above 9: from a full run of 6 that is 7.5. Then only friction acts, nothing steers, and after a slide she has to wait 0.5 seconds for the next one. Under a bench she stays low until there is room.",
      de: "Duckt sie sich bei 4 oder mehr, rutscht sie mit dem 1,25-fachen ihrer Geschwindigkeit los, nie über 9: aus vollem Lauf mit 6 sind das 7,5. Danach bremst nur die Reibung, nichts lenkt, und nach einer Rutschpartie wartet sie 0,5 Sekunden auf die nächste. Unter einer Bank bleibt sie unten, bis Platz ist.",
    },
    try: {
      en: "Run and press down: she slides off at 7.5, the red number over her hat. Walk up slowly and press down: she only crouches. Let go of down under a bench: she stays low and only stands up past its end. Tap down again and again: the speed never climbs above 9.",
      de: "Renn und drück nach unten: Sie rutscht mit 7,5 los, der roten Zahl über ihrem Hut. Geh langsam heran und drück nach unten: Sie duckt sich nur. Lass unter einer Bank los: Sie bleibt unten und steht erst hinter ihrem Ende auf. Tipp immer wieder nach unten: Die Geschwindigkeit steigt nie über 9.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "run", de: "rennen" },
    { buttons: ["down"], en: "crouch, slide", de: "ducken, rutschen" },
  ],
  posterTicks: 558,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    const grounded = w.y <= floorAt(before.x) && w.vy <= 0;
    let body = step(before, { dir, crouch: input.held.down, grounded, ceilingLow: under(before.x) }, P, TICK);
    // a bench stops her if she comes at it standing: the demo's own wall, not part of the slide
    if (!isLow(body)) {
      for (const [a, b] of BENCHES) {
        if (before.x + HALF <= a && body.x + HALF > a) body = { ...body, x: a - HALF, vx: 0 };
        if (before.x - HALF >= b && body.x - HALF < b) body = { ...body, x: b + HALF, vx: 0 };
      }
    }
    if (body.x < 0.4) body = { ...body, x: 0.4, vx: Math.max(0, body.vx) };
    // up and down are the demo's own: a step down at the back, nothing else
    let { y, vy } = w;
    const floor = floorAt(body.x);
    if (y > floor || vy > 0) {
      vy -= FALL * TICK;
      y += vy * TICK;
      if (y <= floor) {
        y = floor;
        vy = 0;
      }
    } else y = floor;
    const run = w.run < 0 ? (body.x !== START ? 0 : -1) : w.run + 1;
    const slid = phase(body) === "sliding" && phase(before) !== "sliding";
    const pop = slid ? { value: Math.abs(body.vx), left: 50 } : { value: w.pop.value, left: Math.max(0, w.pop.left - 1) };
    const next: World = { ...w, body, y, vy, facing: dir !== 0 ? dir : w.facing, walk: stepPhase(w.walk, body.vx * TICK * UNIT), tick, run, pop, again: false };
    // through the door: the time is taken, and the next run starts at the back
    if (body.x >= DOOR) return { ...fresh(), tick, last: run, best: w.best === 0 ? run : Math.min(w.best, run), rounds: w.rounds + 1, began: tick, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "room");
    const px = (u: number) => Math.round(u * UNIT);
    // shelves on the wall, the door, the raised floor at the back
    for (const [x, y] of [[90, 38], [170, 30]]) {
      rect(s, x, y, 40, 3, "h");
      draw(s, sprite("jar"), x + 4, y - 9);
      draw(s, sprite("potion"), x + 20, y - 9);
    }
    draw(s, sprite("door", Math.abs(w.body.x - DOOR) < 2 ? 1 : 0), px(DOOR) - 2, FLOOR - 18);
    block(s, 0, FLOOR, W, H - FLOOR, "wood");
    block(s, 0, FLOOR - STEP_HIGH * UNIT, px(STEP), STEP_HIGH * UNIT + 2, "wood");
    // the benches' legs behind her, their boards in front
    for (const [a, b] of BENCHES) {
      rect(s, px(a), FLOOR - BOARD, 2, BOARD, "h");
      rect(s, px(b) - 2, FLOOR - BOARD, 2, BOARD, "h");
    }
    const mode = phase(w.body);
    const feet = Math.round(FLOOR - w.y * UNIT);
    const x = px(w.body.x);
    keeper(s, x, feet, { phase: w.walk, facing: w.facing, pose: mode === "air" ? "air" : isLow(w.body) ? "crouch" : Math.abs(w.body.vx) > 0.05 ? "walk" : "stand" });
    if (mode === "sliding") {
      draw(s, sprite("puff", Math.floor(w.tick / 4)), x - Math.sign(w.body.vx) * 12 - 3, feet - 4);
      for (let k = 0; k < 3; k++) rect(s, x - Math.sign(w.body.vx) * (8 + k * 5) - 1, feet - 6 - k * 3, 3, 1, "d");
    }
    for (const [a, b] of BENCHES) {
      rect(s, px(a) - 2, FLOOR - BOARD - 3, px(b - a) + 4, 3, "t");
      rect(s, px(a) - 2, FLOOR - BOARD - 1, px(b - a) + 4, 1, "h");
    }
    // the speed the slide started at, and the wait before the next slide, over her hat
    const top = feet - (isLow(w.body) ? 26 : 31);
    if (w.pop.left > 0) {
      const text = (Math.round(w.pop.value * 10) / 10).toFixed(1);
      digits(s, text, x - Math.floor(digitsWidth(text) / 2), top - 8 - Math.floor((50 - w.pop.left) / 10), "r");
    }
    if (w.body.cooldownLeft > 0) bar(s, x - 7, top, 14, 4, w.body.cooldownLeft / P.slideCooldown, "m");

    // speed now, the clock of this run, and the best run
    panel(s, 3, 3, 116, 13);
    const speed = (Math.round(Math.abs(w.body.vx) * 10) / 10).toFixed(1);
    rect(s, 7, 8, 7, 3, "b");
    rect(s, 10, 6, 1, 7, "b");
    rect(s, 11, 7, 1, 5, "b");
    rect(s, 12, 8, 1, 3, "b");
    digits(s, speed, 17, 7, mode === "sliding" ? "r" : "k");
    const clock = w.run < 0 ? (w.last > 0 ? seconds(w.last) : "0.0") : seconds(w.run);
    rect(s, 42, 6, 7, 7, "k");
    rect(s, 43, 7, 5, 5, "w");
    rect(s, 45, 8, 1, 2, "k");
    rect(s, 46, 9, 1, 1, "k");
    digits(s, clock, 53, 7, "k");
    if (w.best > 0) {
      draw(s, sprite("star"), 82, 6);
      digits(s, seconds(w.best), 92, 7, "k");
    }
  },

  state: (w) => phase(w.body),

  restarted: (w) => w.again,

  autoplay(_tick, w) {
    const x = w.body.x;
    const slow = w.rounds % 2 === 0; // one run crawls under the benches, the next slides
    if (w.run < 0 && w.tick - w.began < 20) return [];
    // off the step at the back
    if (x < STEP + 0.5) return ["right"];
    for (const [a, b] of BENCHES) {
      if (x > b + HALF + 0.05 || x < a - 2.6) continue;
      if (slow) {
        // run up, stop in front of the bench, crouch, crawl through
        if (x < a - 1.3) return ["right"];
        if (x < a - HALF - 0.1 && !isLow(w.body)) return Math.abs(w.body.vx) > 0.01 ? [] : ["down"];
        return x < b + HALF + 0.05 ? ["right", "down"] : ["right"];
      }
      // run at it and slide, keep down until the slide is done, then crawl out
      if (x < a - 1.1) return ["right"];
      return phase(w.body) === "sliding" || x < b + HALF ? ["right", "down"] : ["right"];
    }
    return between(x, 0, DOOR + 1) ? ["right"] : [];
  },
};
