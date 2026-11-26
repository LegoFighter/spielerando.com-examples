/* Ledge grab, playable: three stone steps, each higher than a jump, with a gem on the top one. Her
   jump never lifts her feet onto a step: only her hands can catch its corner on the way down. When
   a grab happens, the hang, the climb up and the wait after letting go are this blueprint's
   reference code. Walking, the jump, the steps' walls and the gem are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dither, draw, keycap, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 10; // pixels for one of the blueprint's units: her hands, 1.6 above her boots, sit where the drawing's raised hands are
const GROUND = 124; // the row the ground's top is on: height 0
const HALF = 0.5; // half her width, units
const WALK = 6; // units/s, the demo's own
const JUMP = 10; // units/s up, the demo's own jump: its top lifts the hands above a step's corner, never the boots
/** The steps: where each one's wall is, and the height of its top corner. Each reaches to the right edge. */
const STEPS = [
  { from: 10, top: 2.5 },
  { from: 14, top: 5 },
  { from: 18, top: 7.5 },
];
const GEM = 21.5; // on the top step
const START = 5;
const LOOP = 600; // the autoplay's round, the poster's length

interface World {
  body: State;
  x: number;
  facing: number;
  phase: number;
  tick: number;
  /** Where she was when the climb began, to move her over the corner while the reference lifts her. */
  climbFrom: number;
  /** She carries the gem down. */
  gem: boolean;
  gems: number;
  /** Ledges caught. */
  catches: number;
  /** Ticks she has hung on the ledge she holds now. */
  hung: number;
  /** She has let go once on this way down: the autoplay's own note. */
  dropped: boolean;
  keys: { up: boolean; down: boolean; a: boolean };
}

const px = (units: number) => units * UNIT;
/** The floor under her: the top of the highest step her boots overlap that is not above them, else the ground. */
function floorAt(x: number, y: number): number {
  let floor = 0;
  for (const s of STEPS) if (x + HALF > s.from && s.top <= y + 1e-6) floor = Math.max(floor, s.top);
  return floor;
}
/** The corner beside her hands: the step whose wall she is standing against, or null. */
function ledgeAt(x: number): number | null {
  const s = STEPS.find((s) => Math.abs(x - (s.from - HALF)) < 0.12);
  return s ? s.top : null;
}
/** Walls stop her while her boots are below a step's top. */
function blocked(x: number, y: number): number {
  for (const s of STEPS) if (s.top > y + 1e-6 && x > s.from - HALF) x = s.from - HALF;
  return Math.max(0.6, Math.min(W / UNIT - 0.6, x));
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper at dusk climbs three stone steps, each too high to jump onto. She jumps beside each wall, her hands rise past the corner, and on the way down she catches it, hangs and pulls herself up. At the top she takes a gem, steps back off the edge, catches it once more, lets go and walks down.",
      de: "Eine Imkerin als Pixel Art steigt in der Dämmerung drei Steinstufen hinauf, jede zu hoch, um hinaufzuspringen. Sie springt neben jeder Wand, ihre Hände steigen an der Kante vorbei, und im Fallen fängt sie sie, hängt und zieht sich hoch. Oben nimmt sie einen Edelstein, tritt wieder über die Kante, fängt sie noch einmal, lässt los und geht hinunter.",
    },
    caption: {
      en: "The yellow strip under each corner is where her hands can catch it: from the corner down to 0.6 units below. Hands that pass it rising catch nothing. A climb takes 0.45 seconds, and after letting go her hands ignore every ledge for 0.3 seconds, the bar over her hat.",
      de: "Der gelbe Streifen unter jeder Kante ist die Stelle, an der ihre Hände sie fangen: von der Kante bis 0,6 Einheiten darunter. Hände, die im Steigen daran vorbeikommen, fangen nichts. Hochziehen dauert 0,45 Sekunden, und nach dem Loslassen übergehen ihre Hände 0,3 Sekunden lang jede Kante: der Balken über ihrem Hut.",
    },
    try: {
      en: "Jump beside a wall: on the way up nothing happens, at the top of the jump she drops and catches the corner. Hold still and she hangs for as long as you like. Press down: she lets go and falls without catching the same corner again.",
      de: "Spring neben einer Wand: Auf dem Weg nach oben passiert nichts, oben fällt sie zurück und fängt die Kante. Halt still, und sie hängt, so lange du willst. Drück Runter: Sie lässt los und fällt, ohne dieselbe Kante gleich wieder zu fangen.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump", de: "springen" },
    { buttons: ["up"], en: "climb up", de: "hochziehen" },
    { buttons: ["down"], en: "let go", de: "loslassen" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, 0), x: START, facing: 1, phase: 0, tick: 0, climbFrom: 0, gem: false, gems: 0, catches: 0, hung: 0, dropped: false, keys: { up: false, down: false, a: false } }),

  step(w, input) {
    const before = phase(w.body);
    const holding = before === "hang" || before === "climb";
    const dir = holding ? 0 : (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = blocked(w.x + dir * WALK * TICK, w.body.y);
    // the jump is the demo's own: it only gives the body a speed upward
    const launched = before === "ground" && input.pressed.a ? { ...w.body, vy: JUMP, grounded: false } : w.body;
    const body = step(launched, { up: input.held.up, down: input.held.down, ledge: ledgeAt(x), floor: floorAt(x, w.body.y) }, P, TICK);
    const now = phase(body);
    let { climbFrom, gem, gems, catches, dropped } = w;
    let at = x;
    if (now === "climb" && before !== "climb") climbFrom = x;
    if (now === "climb") at = climbFrom + (1 - body.climbLeft / P.climbTime) * (2 * HALF + 0.1);
    if (now === "ground" && before === "climb") at = climbFrom + 2 * HALF + 0.1;
    if (now === "hang" && before !== "hang") catches++;
    if (before === "hang" && now === "air" && gem) dropped = true;
    if (!gem && now === "ground" && body.y === STEPS[2].top && at >= GEM) gem = true;
    if (gem && now === "ground" && body.y === 0) {
      gem = false;
      gems++;
      dropped = false;
    }
    return {
      body,
      x: at,
      facing: dir !== 0 ? dir : w.facing,
      phase: now === "ground" ? stepPhase(w.phase, (at - w.x) * UNIT) : w.phase + Math.abs(body.y - w.body.y) * UNIT / 20,
      tick: w.tick + 1,
      climbFrom,
      gem,
      gems,
      catches,
      hung: now === "hang" ? w.hung + 1 : 0,
      dropped,
      keys: { up: input.held.up, down: input.held.down, a: input.held.a },
    };
  },

  draw(w, s) {
    sky(s, "dusk");
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("bush"), 22, GROUND - 5);
    draw(s, sprite("rock"), 60, GROUND - 6);
    const now = phase(w.body);
    for (const step of STEPS) {
      const top = GROUND - px(step.top);
      block(s, px(step.from), top, W - px(step.from), GROUND - top, "stone", px(step.from));
      // the catch zone on the wall under the corner: lit while her hands hold it
      const held = (now === "hang" || now === "climb") && w.body.anchor === step.top;
      if (held) rect(s, px(step.from), top, 3, px(P.reach), "y");
      else dither(s, px(step.from), top, 3, px(P.reach), "y");
    }
    if (!w.gem) draw(s, sprite("gem"), px(GEM) - 3, GROUND - px(STEPS[2].top) - 8);

    const feet = GROUND - Math.round(px(w.body.y));
    const x = Math.round(px(w.x));
    const pose = now === "hang" || now === "climb" ? "climb" : now === "air" ? "air" : w.keys.up || w.keys.down ? "stand" : "walk";
    keeper(s, x, feet, { phase: w.phase, facing: now === "hang" || now === "climb" ? 1 : w.facing, pose });
    if (w.gem) draw(s, sprite("gem"), x - 3, feet - 31);
    // after letting go: the wait in which her hands ignore every ledge
    if (now === "air" && w.body.regrabLeft > 0) bar(s, x - 7, feet - (w.gem ? 38 : 30), 14, 4, w.body.regrabLeft / P.regrabTime, "o");

    panel(s, 3, 3, 56, 13);
    draw(s, sprite("star"), 6, 6);
    digits(s, w.catches, 15, 7, "k");
    draw(s, sprite("gem"), 32, 6);
    digits(s, w.gems, 41, 7, "k");
    const white = (p: ReturnType<typeof sprite>) => recolor(p, { k: "w" });
    keycap(s, W - 23, 4, w.keys.up);
    draw(s, white(sprite("arrow")), W - 21, 5);
    keycap(s, W - 12, 4, w.keys.down);
    draw(s, white(turned(sprite("arrow"), 2)), W - 10, 5);
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    const now = phase(w.body);
    if (now === "climb") return [];
    if (now === "hang") return w.hung < 24 ? [] : w.gem ? ["down"] : ["up"];
    const next = STEPS.find((s) => s.top > w.body.y + 1e-6);
    if (!w.gem) {
      if (now === "air") return ["right"];
      // the gem is home: back to where she began, for the next round
      if (w.body.y === 0 && w.tick % LOOP >= LOOP - 60) return w.x > START + 0.05 ? ["left"] : [];
      if (!next) return ["right"]; // on the top step: on to the gem
      // walk to the wall, then jump beside it
      return w.x >= next.from - HALF - 0.01 && !w.keys.a ? ["right", "a"] : ["right"];
    }
    // with the gem: off the top step's edge, back against its wall so the hands catch its corner once
    if (now === "air") {
      if (w.dropped) return ["left"]; // after that one catch, away from the walls on the way down
      return w.body.y > STEPS[1].top && w.body.y < STEPS[2].top - 0.05 ? ["right"] : [];
    }
    if (w.body.y === 0) return w.x > START ? ["left"] : [];
    return ["left"];
  },
};
