/* Ladder climbing, playable: a wooden loft with a hive on it, a ladder up to it, and a crate on the
   ground for the honey. Whether a press grabs the ladder, the slide onto its middle, the steady
   climb, stepping off at the ends and the wait after a jump off are this blueprint's reference
   code. Walking, falling, the small hop on the ground and the honey are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, keycap, ladder, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Ladder, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 10; // pixels for one of the blueprint's units
const GROUND = 122; // the row the ground's top is on: height 0
const LADDER: Ladder = { x: 10, bottom: 0, top: 6 };
const LOFT = { from: 9.2, to: 18, height: 6 }; // the loft the ladder leads up to, in units
const WALK = 6; // units/s along the ground, twice the climbing speed: the demo's own
const GRAVITY = 20; // units/s², the demo's own fall
const HOP = 7; // units/s, the demo's own jump from the ground: far too low to reach the loft
const REACH = 0.8; // how far from the ladder's middle the body still touches it, units
const HIVE = 15; // standing on the loft from here on, she takes a jar from the hive
const CRATE = 3.4; // standing on the ground up to here, she puts it in the crate
const START = 6;
const LOOP = 540; // the autoplay's round, the poster's length

interface World {
  body: State;
  /** Where the body is, in units: x along the ground, y the height of her boots. */
  x: number;
  y: number;
  /** The demo's own speed for walking, hopping and falling, units/s. */
  vx: number;
  vy: number;
  facing: number;
  phase: number;
  tick: number;
  carrying: boolean;
  jars: number;
  axis: number;
  /** Ticks she has hung still since she got on the ladder: for the autoplay's pauses. */
  hung: number;
}

const touching = (x: number, y: number) => Math.abs(x - LADDER.x) < REACH && y >= LADDER.bottom - 0.05 && y <= LADDER.top + 0.05;
const onLoft = (x: number) => x >= LOFT.from && x <= LOFT.to;
/** The floor she would land on from height y: the loft if she is above it, else the ground. */
const floorUnder = (x: number, y: number) => (onLoft(x) && y >= LOFT.height - 1e-6 ? LOFT.height : 0);
const px = (units: number) => units * UNIT;
const onLadder = (now: string) => now === "climbing" || now === "hanging";

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks across a meadow past the foot of a wooden ladder, then turns back and climbs it, stops halfway and hangs still, and steps off onto a loft with a hive. She fetches a jar of honey, climbs down a little, hops off the ladder to the side and carries the jar to a crate.",
      de: "Eine Imkerin als Pixel Art geht über eine Wiese am Fuß einer Holzleiter vorbei, kehrt um und klettert hinauf, hält auf halber Höhe an und hängt still, und steigt oben auf einen Dachboden mit einem Bienenstock. Sie holt ein Glas Honig, klettert ein Stück hinunter, springt seitlich von der Leiter und trägt das Glas zu einer Kiste.",
    },
    caption: {
      en: "Touching the ladder does nothing; only up or down grabs it, and she slides onto its middle. She climbs at a steady 3 units a second, stops dead when you let go, and after a jump off the ladder cannot catch her for 0.25 seconds, the bar over her hat.",
      de: "Die Leiter zu berühren bewirkt nichts; erst Hoch oder Runter greift sie, und sie rutscht auf ihre Mitte. Sie klettert gleichmäßig 3 Einheiten pro Sekunde, bleibt stehen, sobald du loslässt, und nach einem Absprung kann die Leiter sie 0,25 Sekunden lang nicht fangen: der Balken über ihrem Hut.",
    },
    try: {
      en: "Walk past the ladder without pressing up: you stay on the ground. Climb halfway and let go: she hangs and does not slide down. Then jump to the side while you keep holding up: she does not land back on the ladder.",
      de: "Lauf an der Leiter vorbei, ohne Hoch zu drücken: Du bleibst am Boden. Klettere bis zur Hälfte und lass los: Sie hängt und rutscht nicht ab. Dann spring zur Seite und halt dabei Hoch gedrückt: Sie landet nicht wieder an der Leiter.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["up", "down"], en: "climb", de: "klettern" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, START, 0), x: START, y: 0, vx: 0, vy: 0, facing: 1, phase: 0, tick: 0, carrying: false, jars: 0, axis: 0, hung: 0 }),

  step(w, input) {
    const axis = (input.held.up ? 1 : 0) - (input.held.down ? 1 : 0);
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    const body = step(before, { x: w.x, y: w.y, ladder: touching(w.x, w.y) ? LADDER : null, axis, dir, jump: input.pressed.a }, P, TICK);
    let { x, y } = body;
    let { vx, vy, facing } = w;
    const now = phase(body);
    if (onLadder(now)) {
      vx = 0;
      vy = 0;
    } else {
      const grounded = vy <= 0 && y <= floorUnder(x, y) + 1e-6;
      if (now === "leaping" && phase(before) !== "leaping") {
        // the push of the jump off comes from the reference, on this one tick
        vx = body.launchVx;
        vy = body.launchVy;
      } else if (grounded) {
        vx = dir * WALK;
        vy = input.pressed.a && now === "free" ? HOP : 0;
      }
      const from = y;
      vy -= GRAVITY * TICK;
      x = Math.max(0.6, Math.min(W / UNIT - 0.6, x + vx * TICK));
      y += vy * TICK;
      const floor = floorUnder(x, from);
      if (y <= floor) {
        y = floor;
        vy = 0;
      }
    }
    if (dir !== 0 && !onLadder(now)) facing = dir;
    const moved = Math.abs(x - w.x) + Math.abs(y - w.y);
    let { carrying, jars } = w;
    const standing = now === "free" && vy === 0;
    if (!carrying && standing && y === LOFT.height && x >= HIVE) carrying = true;
    if (carrying && standing && y === 0 && x <= CRATE) {
      carrying = false;
      jars++;
    }
    return { body, x, y, vx, vy, facing, phase: now === "free" && vy === 0 ? stepPhase(w.phase, moved * UNIT) : w.phase + (moved * UNIT) / 24, tick: w.tick + 1, carrying, jars, axis, hung: now === "hanging" ? w.hung + 1 : onLadder(now) ? w.hung : 0 };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    draw(s, sprite("tree"), 204, GROUND - 18);
    draw(s, sprite("bush"), 48, GROUND - 5);
    // the loft on two posts, and the ladder leaning on it
    const loftY = GROUND - px(LOFT.height);
    rect(s, px(LOFT.from) + 4, loftY, 3, GROUND - loftY, "h");
    rect(s, px(LOFT.to) - 7, loftY, 3, GROUND - loftY, "h");
    block(s, px(LOFT.from), loftY, px(LOFT.to - LOFT.from), 6, "wood");
    block(s, 0, GROUND, W, H - GROUND, "grass");
    ladder(s, px(LADDER.x) - 4, loftY - 7, GROUND - loftY + 7);
    draw(s, sprite("hive"), px(LOFT.to) - 20, loftY - 10);
    for (let i = 0; i < 3; i++) {
      const t = w.tick / 20 + i * 2.1;
      draw(s, sprite("bee", Math.floor(w.tick / 4) + i), px(LOFT.to) - 14 + Math.round(Math.sin(t) * 12), loftY - 22 + Math.round(Math.cos(t * 1.3) * 5));
    }
    // the crate for the honey, with the jars already in it
    draw(s, sprite("crate"), 10, GROUND - 10);
    for (let i = 0; i < Math.min(w.jars, 3); i++) draw(s, sprite("jar"), 8 + i * 5, GROUND - 18 - (i % 2) * 2);

    const now = phase(w.body);
    const feet = GROUND - Math.round(px(w.y));
    const x = Math.round(px(w.x));
    const climbing = onLadder(now);
    const pose = climbing ? "climb" : w.vy !== 0 || now === "leaping" ? "air" : w.vx === 0 ? "stand" : "walk";
    keeper(s, x, feet, { phase: w.phase, facing: w.facing, pose });
    if (w.carrying) draw(s, sprite("jar"), x + (climbing ? -4 : w.facing > 0 ? 2 : -10), feet - (climbing ? 30 : 16));
    // free and touching the ladder: an arrow shows which way a press would grab it
    if (now === "free" && touching(w.x, w.y) && w.vy === 0) {
      const arrow = w.y < LADDER.top ? sprite("arrow") : turned(sprite("arrow"), 2);
      draw(s, arrow, x - 2, feet - 32);
    }
    // after a jump off: the wait before the ladder can catch her again
    if (now === "leaping") bar(s, x - 7, feet - 31, 14, 4, w.body.lockLeft / P.regrabLock, "o");

    panel(s, 3, 3, 30, 13);
    draw(s, sprite("jar"), 6, 5);
    digits(s, w.jars, 18, 7, "k");
    keycap(s, W - 23, 4, w.axis > 0);
    keycap(s, W - 12, 4, w.axis < 0);
    draw(s, recolor(sprite("arrow"), { k: "w" }), W - 21, 5);
    draw(s, recolor(turned(sprite("arrow"), 2), { k: "w" }), W - 10, 5);
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    const now = phase(w.body);
    const standing = now === "free" && w.vy === 0;
    if (!w.carrying) {
      // on the ground: walk right past the ladder's foot, come back to it and press up
      if (standing && w.y === 0) {
        const t = w.tick % LOOP;
        if (t < 66) return ["right"];
        // the jar is in the crate: back to where she began
        if (t > 400) return w.x < START ? ["right"] : [];
        return w.x > LADDER.x + 0.7 ? ["left"] : ["up"];
      }
      // halfway up, let go for a moment: she hangs still
      if (onLadder(now)) return w.y >= 3 && w.hung < 36 ? [] : ["up"];
      // on the loft: to the hive for a jar
      return standing ? ["right"] : [];
    }
    // with the jar on the loft: back to the ladder's top and press down
    if (standing && w.y === LOFT.height) return w.x > LADDER.x + 0.4 ? ["left"] : ["down"];
    if (onLadder(now)) {
      if (w.y > 3) return ["down"];
      // hang a moment, then jump off to the left while still holding up: the ladder must not catch her
      return w.hung < 30 ? [] : ["left", "a", "up"];
    }
    if (now === "leaping") return ["left", "up"];
    // on the ground with the jar: to the crate, then back to where she began
    return standing ? ["left"] : [];
  },
};
