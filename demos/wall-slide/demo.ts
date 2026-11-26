/* Wall slide, playable: a high ledge next to a tall cliff, a hole in the cliff halfway down where
   wild bees live, and a rope lift back up. Whether she slides, how fast she may fall while she does,
   and how long a slide outlasts a let-go are this blueprint's reference code. The ledge, the lift,
   the hole in the cliff and what a hard landing does to her are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 8; // pixels for one of the blueprint's units
const GROUND = 128; // the row of height 0
const LEDGE = { from: 11, to: 15, top: 12 };
const LIFT = { from: 7.5, to: 11, speed: 6 }; // the rope lift: the demo's own, a floor that rises
const CLIFF = 16.3; // the cliff's face
const HOLE = { from: 4.5, to: 7.5 }; // where the cliff has a hole, so there is no wall to slide on
const HALF = 0.6; // half her width
const MIDDLE = 1.4; // the height on her body the wall has to be at to count: about her hands
const HARD = 10; // landing faster than this, units/s, knocks her down for a moment: the demo's own
const START = 13;
const LOOP = 444;

interface World {
  body: State;
  x: number;
  lift: number;
  facing: number;
  phase: number;
  tick: number;
  soft: number;
  hard: number;
  /** Ticks she still sits after a hard landing. */
  stunned: number;
  /** Ticks to show a landing, and whether it was hard. */
  landed: { left: number; hard: boolean };
  push: boolean;
  /** The autoplay's own: ticks since she stepped off the ledge. */
  down: number;
}

const over = (x: number, from: number, to: number) => x + HALF > from && x - HALF < to;
/** The floor under her: the ledge, the lift (where it was, moved to where it is now) or the ground. */
function floorAt(x: number, y: number, liftWas: number, lift: number): number {
  let floor = 0;
  if (over(x, LEDGE.from, LEDGE.to) && y >= LEDGE.top - 1e-6) floor = LEDGE.top;
  if (over(x, LIFT.from, LIFT.to) && y >= liftWas - 1e-6) floor = Math.max(floor, lift);
  return floor;
}
/** The cliff touches her on the right, where it is there at the height of her hands. */
function wallAt(x: number, y: number): boolean {
  const at = y + MIDDLE;
  return x + HALF >= CLIFF - 1e-6 && !(at > HOLE.from && at < HOLE.to);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper steps off a high ledge beside a tall cliff and slides slowly down its face, a bar at the top showing her fall speed at the slide mark. Where the cliff has a hole with wild bees in it she drops faster, slows again as soon as the rock is back, and lands softly. A rope lift takes her back up.",
      de: "Eine Imkerin als Pixel Art tritt von einem hohen Vorsprung neben einer hohen Felswand und rutscht langsam an ihr hinunter, ein Balken oben zeigt ihr Falltempo an der Rutschmarke. Wo die Wand ein Loch mit wilden Bienen hat, fällt sie schneller, wird wieder langsam, sobald der Fels zurück ist, und landet sanft. Ein Seilaufzug bringt sie wieder nach oben.",
    },
    caption: {
      en: "Pressing toward the wall caps her fall at 4 units a second instead of 20. It only caps: a slower fall stays slower. A tap away shorter than 0.12 seconds keeps the slide going; where the wall stops, the slide stops on that very tick.",
      de: "Gegen die Wand drücken begrenzt ihren Fall auf 4 Einheiten pro Sekunde statt 20. Es begrenzt nur: Ein langsamerer Fall bleibt langsamer. Ein Antippen weg von der Wand, kürzer als 0,12 Sekunden, hält das Rutschen; wo die Wand aufhört, hört es im selben Moment auf.",
    },
    try: {
      en: "Step off the ledge and keep pressing toward the cliff: you land softly and get a star. Step off again and let go: you fall at full speed and land hard. Mid-slide, flick the other way for an instant: you keep sliding.",
      de: "Tritt vom Vorsprung und drück weiter zur Felswand: Du landest sanft und bekommst einen Stern. Tritt noch einmal ab und lass los: Du fällst mit vollem Tempo und landest hart. Tipp mitten im Rutschen ganz kurz in die andere Richtung: Du rutschst weiter.",
    },
  },
  controls: [{ buttons: ["left", "right"], en: "walk, press on the wall", de: "gehen, an die Wand drücken" }],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, LEDGE.top), x: START, lift: 0, facing: 1, phase: 0, tick: 0, soft: 0, hard: 0, stunned: 0, landed: { left: 0, hard: false }, push: false, down: 0 }),

  step(w, input) {
    const move = w.stunned > 0 ? 0 : (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const walk = 6 * TICK; // units a tick along the ground and in the air: the demo's own
    // while she slides she sticks to the rock: a push away only takes her off once the slide is over
    const stuck = w.body.sliding && move < 0;
    const x = stuck ? w.x : Math.max(HALF + 0.5, Math.min(CLIFF - HALF, w.x + move * walk));
    // the lift rises while she stands on it and sinks back when she is off
    const onLift = w.body.grounded && Math.abs(w.body.y - w.lift) < 1e-9 && over(w.x, LIFT.from, LIFT.to);
    const lift = onLift ? Math.min(LEDGE.top, w.lift + LIFT.speed * TICK) : Math.max(0, w.lift - LIFT.speed * TICK);
    const push = move > 0;
    const body = step(w.body, { wall: wallAt(x, w.body.y), push, floor: floorAt(x, w.body.y, w.lift, lift) }, P, TICK);
    let { soft, hard, stunned } = w;
    let landed = { left: Math.max(0, w.landed.left - 1), hard: w.landed.hard };
    stunned = Math.max(0, stunned - 1);
    if (body.grounded && !w.body.grounded) {
      const fast = -w.body.vy >= HARD;
      if (fast) {
        hard++;
        stunned = 45;
      } else soft++;
      landed = { left: 30, hard: fast };
    }
    return {
      body,
      x,
      lift,
      facing: move !== 0 ? move : w.facing,
      phase: body.grounded ? stepPhase(w.phase, (x - w.x) * UNIT) : w.phase + Math.abs(body.y - w.body.y) * UNIT / 24,
      tick: w.tick + 1,
      soft,
      hard,
      stunned,
      landed,
      push,
      down: body.grounded ? 0 : w.down + 1,
    };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    const row = (y: number) => GROUND - Math.round(y * UNIT);
    const px = (x: number) => Math.round(x * UNIT);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the cliff, with its hole and the wild bees in it
    block(s, px(CLIFF), 0, W - px(CLIFF), GROUND, "stone", px(CLIFF));
    rect(s, px(CLIFF), row(HOLE.to), 26, row(HOLE.from) - row(HOLE.to), "z");
    rect(s, px(CLIFF) + 26, row(HOLE.to) + 2, 4, row(HOLE.from) - row(HOLE.to) - 4, "z");
    draw(s, sprite("hive"), px(CLIFF) + 8, row(HOLE.from) - 10);
    for (let i = 0; i < 3; i++) draw(s, sprite("bee", Math.floor(w.tick / 4) + i), px(CLIFF) + 6 + Math.round(Math.sin(w.tick / 13 + i * 2.1) * 10), row(HOLE.to) + 5 + i * 5);
    // the ledge on its post, and the lift on its ropes
    block(s, px(LEDGE.from), row(LEDGE.top), px(LEDGE.to - LEDGE.from), 6, "wood", px(LEDGE.from));
    rect(s, px(LEDGE.from) + 12, row(LEDGE.top) + 6, 4, GROUND - row(LEDGE.top) - 6, "h");
    rect(s, px(LIFT.from) - 2, row(LEDGE.top) - 26, px(LIFT.to - LIFT.from) + 4, 2, "h");
    line(s, px(LIFT.from) + 2, row(LEDGE.top) - 24, px(LIFT.from) + 2, row(w.lift), "t");
    line(s, px(LIFT.to) - 3, row(LEDGE.top) - 24, px(LIFT.to) - 3, row(w.lift), "t");
    block(s, px(LIFT.from), row(w.lift), px(LIFT.to - LIFT.from), 3, "wood", px(LIFT.from));
    draw(s, sprite("flower"), 30, GROUND - 7);

    const now = phase(w.body);
    const feet = row(w.body.y);
    const x = px(w.x);
    const pose = w.stunned > 0 ? "crouch" : now === "slide" ? "climb" : now === "air" ? "air" : w.push || w.x !== START ? "walk" : "stand";
    keeper(s, x, feet, { phase: w.phase, facing: now === "slide" ? 1 : w.facing, pose });
    // a slide scrapes a little dust off the rock
    if (now === "slide" && w.tick % 6 < 3) draw(s, sprite("puff", 1), x + 3, feet - 4);
    if (w.landed.left > 0) draw(s, sprite(w.landed.hard ? "puff" : "star", 0), x - 3, feet - 30);

    // her fall speed, with a mark at the slide's cap; landings, soft and hard
    panel(s, W - 98, 3, 95, 13);
    const fall = Math.max(0, -w.body.vy);
    bar(s, W - 95, 6, 60, 7, fall / P.maxFallSpeed, now === "slide" ? "b" : "r");
    rect(s, W - 94 + Math.round(58 * (P.slideSpeed / P.maxFallSpeed)), 4, 1, 11, "k");
    draw(s, sprite("star"), W - 32, 6);
    digits(s, w.soft, W - 23, 7, "k");
    digits(s, "x", W - 16, 7, "r");
    digits(s, w.hard, W - 11, 7, "k");
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    const b = w.body;
    if (!b.grounded) {
      // sliding down: once, a flick away shorter than the let-go time; otherwise keep pressing
      if (w.down > 40 && w.down < 45) return ["left"];
      return ["right"];
    }
    if (b.y === LEDGE.top && !over(w.x, LIFT.from, LIFT.to)) {
      // on the ledge: at the end of a round back to the start, then off beside the cliff
      const t = w.tick % LOOP;
      if (t < 20 || t > LOOP - 70) return Math.abs(w.x - START) > 0.05 ? [w.x > START ? "left" : "right"] : [];
      return ["right"];
    }
    // up on the lift: step over onto the ledge
    if (b.y === LEDGE.top) return ["right"];
    if (w.stunned > 0) return [];
    // at the bottom: onto the lift and ride it up
    const middle = (LIFT.from + LIFT.to) / 2;
    if (b.y < LEDGE.top && Math.abs(w.x - middle) > 0.06) return [w.x > middle ? "left" : "right"];
    return [];
  },
};
