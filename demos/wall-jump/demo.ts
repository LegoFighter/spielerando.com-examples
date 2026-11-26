/* Wall jump, playable: a narrow gorge between a tall cliff and a lower one, with a jar of honey on
   top of the lower one. The only way up is from wall to wall. When a press kicks her off a wall,
   how hard, for how long holding back cannot stop it, and how late a press may come are this
   blueprint's reference code. The gorge, its walls and the honey are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, keycap, panel, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 12; // pixels for one of the blueprint's units
const GROUND = 128; // the row of height 0, the gorge's floor
const LEFT = 5; // the tall cliff's face, units
const RIGHT = 8.5; // the lower cliff's face
const TOP = 6; // the lower cliff's top, where the honey is
const HALF = 0.35; // half her width
const JAR = 12;
const START = 6.2;
const LOOP = 246; // the autoplay's round

interface World {
  body: State;
  x: number;
  facing: number;
  phase: number;
  tick: number;
  jars: number;
  /** The jar on the cliff is taken; it is back when she is down in the gorge again. */
  taken: boolean;
  /** Back in the gorge with the honey: the autoplay's round is over until the next one starts. */
  done: boolean;
  /** Ticks she has touched the wall she touches now, and kicks since she left the floor: the autoplay's own counts. */
  stuck: number;
  kicks: number;
  move: number;
  /** Where the last kick left the wall, in pixels, and for how long the puff still shows. */
  puff: { x: number; y: number; left: number };
}

const floorAt = (x: number, y: number) => (x - HALF > RIGHT - 1e-9 && y >= TOP - 1e-9 ? TOP : x + HALF > RIGHT && y >= TOP - 1e-9 ? TOP : 0);
/** Which side a wall touches her on: the tall cliff on the left, the lower cliff on the right while she is below its top. */
function wallAt(x: number, y: number): -1 | 0 | 1 {
  if (x - HALF <= LEFT + 1e-6) return -1;
  if (y < TOP - 1e-9 && x + HALF >= RIGHT - 1e-6) return 1;
  return 0;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper climbs a narrow gorge between two stone cliffs by jumping from wall to wall, a short bar under her boots after each kick. She reaches the top of the lower cliff, takes a jar of honey and drops back into the gorge.",
      de: "Eine Imkerin als Pixel Art klettert eine enge Schlucht zwischen zwei Felswänden hinauf, indem sie von Wand zu Wand springt, nach jedem Absprung ein kurzer Balken unter ihren Stiefeln. Sie erreicht die Oberkante der niedrigeren Wand, nimmt ein Glas Honig und lässt sich zurück in die Schlucht fallen.",
    },
    caption: {
      en: "A kick sends her up at 12 and away from the wall at 8 units a second. For 0.18 seconds, the bar under her boots, her sideways speed cannot be changed, so holding back toward the wall does not stop the kick. A press up to 0.1 seconds after leaving a wall still counts.",
      de: "Ein Absprung schickt sie mit 12 nach oben und mit 8 Einheiten pro Sekunde von der Wand weg. 0,18 Sekunden lang, der Balken unter ihren Stiefeln, lässt sich ihr Tempo zur Seite nicht ändern, also hält Zurückdrücken zur Wand den Absprung nicht auf. Ein Druck bis 0,1 Sekunden nach dem Verlassen einer Wand zählt noch.",
    },
    try: {
      en: "Jump against the tall cliff and press jump again while you touch it: you fly off the other way. Kick off and hold straight back toward the wall: you still leave it until the bar is gone. Jump on the floor right next to a wall: just a normal jump, no kick.",
      de: "Spring gegen die hohe Wand und drück noch einmal, während du sie berührst: Du fliegst in die andere Richtung. Stoß dich ab und halt sofort zurück zur Wand: Du verlässt sie trotzdem, bis der Balken weg ist. Spring auf dem Boden direkt neben einer Wand: nur ein normaler Sprung, kein Absprung.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "move", de: "bewegen" },
    { buttons: ["a"], en: "jump, kick off a wall", de: "springen, abstoßen" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, 0), x: START, facing: -1, phase: 0, tick: 0, jars: 0, taken: false, done: false, stuck: 0, kicks: 0, move: 0, puff: { x: 0, y: 0, left: 0 } }),

  step(w, input) {
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) as -1 | 0 | 1;
    const body = step(w.body, { pressed: input.pressed.a, wall: wallAt(w.x, w.body.y), move, floor: floorAt(w.x, w.body.y) }, P, TICK);
    // the world moves her as far as the cliffs let her: the demo's own
    let x = w.x + body.vx * TICK;
    x = Math.max(LEFT + HALF, Math.min(W / UNIT - HALF, x));
    if (body.y < TOP - 1e-9 && w.x + HALF <= RIGHT + 1e-9) x = Math.min(RIGHT - HALF, x);
    const now = phase(body);
    let { jars, taken } = w;
    if (!taken && now === "ground" && body.y === TOP && x >= JAR - 0.5) {
      taken = true;
      jars++;
    }
    let done = (w.tick + 1) % LOOP !== 0 && w.done;
    if (taken && now === "ground" && body.y === 0) {
      taken = false;
      done = true;
    }
    const kicked = now === "kicked" && phase(w.body) !== "kicked";
    return {
      body,
      x,
      facing: kicked ? Math.sign(body.vx) : move !== 0 && now !== "kicked" ? move : w.facing,
      phase: now === "ground" ? stepPhase(w.phase, (x - w.x) * UNIT) : w.phase,
      tick: w.tick + 1,
      jars,
      taken,
      done,
      stuck: wallAt(x, body.y) !== 0 && now === "wall" ? w.stuck + 1 : 0,
      kicks: now === "ground" ? 0 : w.kicks + (kicked ? 1 : 0),
      move,
      puff: kicked ? { x: Math.round((body.wallSide < 0 ? LEFT : RIGHT) * UNIT), y: GROUND - Math.round(body.y * UNIT) - 8, left: 18 } : { ...w.puff, left: Math.max(0, w.puff.left - 1) },
    };
  },

  draw(w, s) {
    sky(s, "dusk");
    const row = (y: number) => GROUND - Math.round(y * UNIT);
    block(s, RIGHT * UNIT, row(TOP), W - RIGHT * UNIT, H - row(TOP), "stone", RIGHT * UNIT);
    block(s, LEFT * UNIT, GROUND, (RIGHT - LEFT) * UNIT, H - GROUND, "sand", LEFT * UNIT);
    block(s, 0, 0, LEFT * UNIT, H, "stone", 0);
    // moss on the tall cliff and stones in the lower one, so they read as rock and not as the wall of a house
    for (const [mx, my] of [[18, 30], [44, 70], [10, 104], [52, 18]]) draw(s, sprite("bush"), mx, my);
    for (const [mx, my] of [[RIGHT * UNIT + 30, row(TOP) + 24], [RIGHT * UNIT + 80, row(TOP) + 46]]) draw(s, sprite("rock"), mx, my);
    draw(s, sprite("hive"), 206, row(TOP) - 10);
    draw(s, sprite("flower"), 150, row(TOP) - 7);
    for (let i = 0; i < 2; i++) draw(s, sprite("bee", Math.floor(w.tick / 4) + i), 212 + Math.round(Math.sin(w.tick / 15 + i * 3) * 9), row(TOP) - 20 - i * 6);
    if (!w.taken) draw(s, sprite("jar"), JAR * UNIT - 4, row(TOP) - 9);
    if (w.puff.left > 0) draw(s, sprite("puff", w.puff.left < 9 ? 1 : 0), w.puff.x - 3, w.puff.y);

    const now = phase(w.body);
    const feet = row(w.body.y);
    const x = Math.round(w.x * UNIT);
    const side = wallAt(w.x, w.body.y);
    keeper(s, x, feet, { phase: w.phase, facing: now === "wall" && side !== 0 ? -side : w.facing, pose: now === "ground" ? (w.move !== 0 ? "walk" : "stand") : now === "wall" ? "climb" : "air" });
    // after a kick: the time in which her sideways speed is fixed
    if (now === "kicked") bar(s, x - 7, feet + 2, 14, 4, w.body.lockLeft / P.lockTime, "o");

    panel(s, 3, 3, 30, 13);
    draw(s, sprite("jar"), 6, 5);
    digits(s, w.jars, 18, 7, "k");
    // what the player holds sideways, and which way she really goes
    const white = (p: ReturnType<typeof sprite>) => recolor(p, { k: "w" });
    keycap(s, W - 23, 4, w.move < 0);
    draw(s, white(turned(sprite("arrow"), 3)), W - 21, 5);
    keycap(s, W - 12, 4, w.move > 0);
    draw(s, white(turned(sprite("arrow"), 1)), W - 10, 5);
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    const b = w.body;
    const now = phase(b);
    const away = b.wallSide < 0 ? "right" : "left";
    const toward = b.wallSide < 0 ? "left" : "right";
    if (now === "ground") {
      if (b.y === TOP) return w.taken ? ["left"] : ["right"]; // on the cliff: to the honey, then back into the gorge
      // on the floor of the gorge: a moment, then a jump up against the tall cliff; at the end of a round, back to the start
      if (w.done) return Math.abs(w.x - START) > 0.1 ? [w.x > START ? "left" : "right"] : [];
      if (w.tick % LOOP < 24) return [];
      return w.x > LEFT + HALF + 0.05 ? ["left"] : ["left", "a"];
    }
    // dropping back into the gorge with the honey: straight down
    if (w.taken) return [];
    // the second kick: hold straight back toward the wall it left, which changes nothing
    if (now === "kicked") return w.kicks === 2 ? [toward] : [away];
    if (now === "wall") {
      if (wallAt(w.x, b.y) !== 0 && w.stuck < 5) return [toward];
      // the third kick: let go of the wall first, and press a moment late
      return w.kicks === 2 ? [away] : [toward, "a"];
    }
    if (w.kicks === 0) return ["left"];
    if (w.kicks === 2 && b.graceLeft > 0) return b.graceLeft < P.graceTime - 0.03 ? [away, "a"] : [away];
    if (b.y >= TOP) return ["right"];
    return [away];
  },
};
