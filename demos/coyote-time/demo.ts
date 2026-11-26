/* Coyote time, playable: walk off the ledge and press jump a moment late. The height of the figure,
   whether a press still counts and how long the extra moment lasts all come from this blueprint's
   reference code. The walk to the right, the gap and the pictures are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, keycap, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, coyoteOpen, initialState, step } from "./reference.ts";

const UNIT = 10; // pixels for one of the blueprint's units of height
const SPEED = 1; // pixels a tick along the ground: the demo's own, not part of the blueprint
const GROUND = 100; // the row the ledges' top is on
const GAP_FROM = 96;
const GAP_TO = 132;
const START = 18;
const PIT = -60; // the height of the ground under the gap, far below

interface World {
  body: State;
  x: number;
  facing: number;
  phase: number;
  tick: number;
  /** Ticks since the figure left the ground, or -1 on the ground. */
  airTicks: number;
  /** Whether the jump of this airtime was made after the edge, in the extra moment. */
  late: boolean;
  /** Jumps that still worked after the edge, and presses that came too late. */
  saved: number;
  missed: number;
  /** How many times the figure has started from the left. */
  rounds: number;
  jumpHeld: boolean;
  /** Ticks left to show a press that did nothing. */
  shrug: number;
}

const floorAt = (x: number) => (x > GAP_FROM && x < GAP_TO ? PIT : 0);

function stateOf(w: World): string {
  if (w.body.grounded) return "ground";
  if (w.body.vy > 0) return "rising";
  return coyoteOpen(w.body.coyoteLeft) ? "grace" : "falling";
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks along a grassy ledge towards a gap. Past the edge a small bar above her hat runs down. In one pass she jumps while the bar still has some left and lands on the far ledge; in the next she presses too late and falls.",
      de: "Eine Imkerin als Pixel Art geht auf einem grasbewachsenen Vorsprung auf eine Lücke zu. Hinter der Kante läuft ein kleiner Balken über ihrem Hut ab. In einem Durchgang springt sie, solange der Balken noch nicht leer ist, und landet gegenüber; im nächsten drückt sie zu spät und fällt.",
    },
    caption: {
      en: "The bar over her hat is the extra moment: 0.09 seconds after the edge in which a jump still counts. The blueprint's tested code decides every frame whether a press works.",
      de: "Der Balken über ihrem Hut ist der zusätzliche Moment: 0,09 Sekunden nach der Kante, in denen ein Sprung noch zählt. Der getestete Code des Blueprints entscheidet in jedem Bild, ob ein Druck wirkt.",
    },
    try: {
      en: "Walk off the left ledge without jumping and press jump just after the edge. While the bar is there you still jump, and the star counts it. Wait until the bar is gone and the same press does nothing.",
      de: "Lauf ohne Sprung über die linke Kante und drück Springen kurz dahinter. Solange der Balken da ist, springst du noch, und der Stern zählt es. Warte, bis der Balken weg ist, und derselbe Druck bewirkt nichts.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: 432,

  start: () => ({ body: initialState(DEFAULT_PARAMS, 0), x: START, facing: 1, phase: 0, tick: 0, airTicks: -1, late: false, saved: 0, missed: 0, rounds: 0, jumpHeld: false, shrug: 0 }),

  step(w, input) {
    const move = (input.held.right ? SPEED : 0) - (input.held.left ? SPEED : 0);
    let x = Math.max(6, w.x + move);
    let rounds = w.rounds;
    // the far ledge leads back to the start, so the walk never ends
    if (x > W + 8) {
      x = -6 + (x - W - 8);
      rounds++;
    }
    const before = w.body;
    const body = step(before, { pressed: input.pressed.a, floor: floorAt(x) }, DEFAULT_PARAMS, TICK);
    const jumped = input.pressed.a && body.vy > 0 && !(before.vy > 0);
    const leftGround = before.grounded && !body.grounded;
    let { saved, missed, late, shrug } = w;
    if (jumped) {
      late = !before.grounded;
      if (late) saved++;
    } else if (input.pressed.a && !before.grounded && !coyoteOpen(before.coyoteLeft) && before.vy <= 0) {
      missed++;
      shrug = 24;
    }
    const next: World = {
      body,
      x,
      facing: move !== 0 ? Math.sign(move) : w.facing,
      phase: body.grounded ? stepPhase(w.phase, move) : w.phase,
      tick: w.tick + 1,
      airTicks: body.grounded ? -1 : leftGround ? 0 : w.airTicks + 1,
      late: body.grounded ? false : late,
      saved,
      missed,
      rounds,
      jumpHeld: input.held.a,
      shrug: Math.max(0, shrug - 1),
    };
    // fallen into the gap: back to the start
    if (body.y < -5) return { ...next, body: initialState(DEFAULT_PARAMS, 0), x: START, facing: 1, airTicks: -1, late: false, rounds: rounds + 1 };
    return next;
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    draw(s, sprite("tree"), 196, GROUND - 18);
    draw(s, sprite("hive"), 168, GROUND - 10);
    draw(s, sprite("bush"), 40, GROUND - 5);
    block(s, 0, GROUND, GAP_FROM, H - GROUND, "grass");
    block(s, GAP_TO, GROUND, W - GAP_TO, H - GROUND, "grass");
    const y = GROUND - Math.round(w.body.y * UNIT);
    const state = stateOf(w);
    keeper(s, w.x, y, { phase: w.phase, facing: w.facing, pose: state === "ground" ? "walk" : "air" });
    // the extra moment as a bar over her hat that runs down
    if (state === "grace") bar(s, Math.round(w.x) - 7, y - 30, 14, 4, w.body.coyoteLeft / DEFAULT_PARAMS.coyoteTime, "y");
    // a press that came too late: the key shows, crossed out
    if (w.shrug > 0) digits(s, "x", Math.round(w.x) - 1, y - 31, "r");
    // what happened so far: jumps the extra moment saved, presses that came too late
    rect(s, 3, 3, 52, 11, "k");
    rect(s, 4, 4, 50, 9, "c");
    draw(s, sprite("star"), 6, 5);
    digits(s, w.saved, 15, 6, "k");
    digits(s, "x", 32, 6, "r");
    digits(s, w.missed, 37, 6, "k");
    keycap(s, W - 13, 4, w.jumpHeld);
  },

  state: stateOf,

  autoplay(_tick, w) {
    // walk right all the time; in even rounds jump 3 ticks after the edge, in odd rounds 9 ticks after it
    const press = w.airTicks === (w.rounds % 2 === 0 ? 2 : 8) && !(w.body.vy > 0) && !w.late;
    return press || (w.jumpHeld && between(w.airTicks, 3, 9) && w.rounds % 2 === 0) ? ["right", "a"] : ["right"];
  },
};
