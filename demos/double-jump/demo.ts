/* Double jump, playable: the beekeeper catches fireflies in a garden at night. Some hang low enough
   for one jump, some only a second jump in the air reaches, and that second jump goes highest from
   the top of the first, because it sets her speed instead of adding to it. How high each jump takes
   her, when she still has the air jump and that landing gives it back are this blueprint's reference
   code. Walking, the garden wall and the fireflies are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, dot, draw, panel, pips, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 14; // pixels for one unit: the highest double jump, about 3.8 units, fits under the top
const GROUND = 118;
const WALK = 4; // units a second, on the ground and in the air: the demo's own
const HAT = 22 / UNIT; // how far her hat is above her boots, units
const WALL = [10, 13, 2] as const; // the garden wall: from, to, height
const START = 1.5;
const AROUND = 17.6;
/** The fireflies: where they hover, and the height her hat must reach to catch one, units. */
const FLIES = [
  { x: 4, h: 3.4 },
  { x: 7.6, h: 5.1 },
  { x: 15, h: 4.7 },
];
const BACK = 240; // ticks before a caught firefly is back

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** For each firefly: the tick it was caught, or -1 while it hovers. */
  caught: number[];
  jar: number;
  /** Where the last air jump kicked off, and for how long the puff still shows. */
  kick: { x: number; y: number; left: number };
  /** The highest her hat got in this airtime, units, for the mark on the post. */
  peak: number;
  rounds: number;
  /** Where her last jump from the ground took off, so the poster tries each firefly once a round. */
  tookOff: number;
  held: boolean;
}

const floorAt = (x: number) => (x > WALL[0] - 0.3 && x < WALL[1] + 0.3 ? WALL[2] : 0);

function stateOf(w: World): string {
  if (w.body.grounded) return "ground";
  return w.body.airJumpsLeft > 0 ? "ready" : "spent";
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper catches glowing fireflies in a garden at night. A low one she reaches with one jump; for a high one she jumps again at the top of her arc, with a puff under her boots. Then she walks off a garden wall and still has her second jump in the air.",
      de: "Eine Imkerin als Pixel Art fängt nachts in einem Garten leuchtende Glühwürmchen. Ein tiefes erreicht sie mit einem Sprung; für ein hohes springt sie oben im Bogen noch einmal, mit einer Wolke unter den Stiefeln. Dann geht sie über den Rand einer Gartenmauer und hat ihren zweiten Sprung in der Luft immer noch.",
    },
    caption: {
      en: "The jump from the ground starts at 12, the jump in the air sets her speed to 10, whatever it was, and she has 1 of those until she lands. So the second jump lifts her the same from anywhere, and it goes highest from the top of the first.",
      de: "Der Sprung vom Boden startet mit 12, der Sprung in der Luft setzt ihre Geschwindigkeit auf 10, egal was sie vorher war, und davon hat sie 1, bis sie landet. Deshalb hebt der zweite Sprung sie überall gleich an, und am höchsten kommt sie aus dem oberen Punkt des ersten.",
    },
    try: {
      en: "Under the high firefly, jump and press again at the top: you reach it. Press twice quickly instead: the second jump starts lower and you fall short, and a third press does nothing. Walk off the wall without jumping: the square at the top is still lit and your jump in the air still works.",
      de: "Spring unter dem hohen Glühwürmchen und drück oben noch einmal: Du erreichst es. Drück stattdessen zweimal schnell: Der zweite Sprung beginnt tiefer, und du kommst nicht hin, und ein dritter Druck bewirkt nichts. Geh ohne Sprung über den Rand der Mauer: Das Kästchen oben leuchtet noch, und dein Sprung in der Luft klappt.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: 720,

  start: () => ({ body: initialState(P, 0), x: START, facing: 1, walk: 0, tick: 0, caught: FLIES.map(() => -1), jar: 0, kick: { x: 0, y: 0, left: 0 }, peak: 0, rounds: 0, tookOff: -1, held: false }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    // the side of the wall stops her below its top: the demo's own
    let x = Math.max(0.4, w.x + move * WALK * TICK);
    if (floorAt(x) > before.y + 1e-6) x = w.x;
    let rounds = w.rounds;
    if (x > AROUND) {
      x = -0.4;
      rounds++;
    }
    const body = step(before, { pressed: input.pressed.a, floor: floorAt(x) }, P, TICK);
    const airJump = !before.grounded || floorAt(x) < before.y ? body.airJumpsLeft < before.airJumpsLeft : false;
    const hat = body.y + HAT;
    let jar = w.jar;
    const caught = w.caught.map((at, i) => {
      if (at < 0 && Math.abs(FLIES[i].x - x) < 0.6 && hat >= FLIES[i].h - 0.25 && body.y <= FLIES[i].h) {
        jar++;
        return tick;
      }
      return at >= 0 && tick - at > BACK ? -1 : at;
    });
    return {
      body,
      x,
      facing: move !== 0 ? move : w.facing,
      walk: body.grounded ? stepPhase(w.walk, move * WALK * TICK * UNIT) : w.walk,
      tick,
      caught,
      jar,
      kick: airJump ? { x, y: before.y, left: 14 } : { ...w.kick, left: Math.max(0, w.kick.left - 1) },
      peak: body.grounded ? (before.grounded ? w.peak : Math.max(w.peak, hat)) : before.grounded ? hat : Math.max(w.peak, hat),
      rounds,
      tookOff: before.grounded && floorAt(x) >= before.y && !body.grounded ? x : w.tookOff,
      held: input.held.a,
    };
  },

  draw(w, s) {
    sky(s, "night");
    const px = (u: number) => Math.round(u * UNIT);
    const row = (h: number) => Math.round(GROUND - h * UNIT);
    // a post with a mark at each unit of height, and the highest her hat got on the last jump
    rect(s, 226, row(5.6), 3, row(0) - row(5.6), "t");
    for (let h = 1; h <= 5; h++) rect(s, 223, row(h), 3, 1, "e");
    if (w.peak > 0) rect(s, 220, row(w.peak), 12, 1, "y");
    draw(s, sprite("bush"), 160, GROUND - 5);
    draw(s, sprite("flower"), 26, GROUND - 7);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    block(s, px(WALL[0]), row(WALL[2]), px(WALL[1] - WALL[0]), row(0) - row(WALL[2]) + 2, "stone", px(WALL[0]));
    draw(s, sprite("torch", Math.floor(w.tick / 10)), px(WALL[0]) + 4, row(WALL[2]) - 10);
    // fireflies: a soft light that blinks a little
    FLIES.forEach((f, i) => {
      if (w.caught[i] >= 0) return;
      const fx = px(f.x) + Math.round(Math.sin(w.tick / 17 + i * 2) * 2);
      const fy = row(f.h) + Math.round(Math.cos(w.tick / 13 + i) * 2);
      const bright = Math.floor(w.tick / 6 + scatter(i) * 8) % 8 !== 0;
      if (bright) for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2]]) dot(s, fx + dx, fy + dy, "o");
      rect(s, fx - 1, fy - 1, 3, 3, bright ? "y" : "o");
      dot(s, fx, fy, "w");
    });
    if (w.kick.left > 0) draw(s, sprite("puff", w.kick.left < 7 ? 1 : 0), px(w.kick.x) - 3, row(w.kick.y) - 2);
    keeper(s, px(w.x), row(w.body.y), { phase: w.walk, facing: w.facing, pose: w.body.grounded ? "walk" : "air" });

    // fireflies in the jar, and the jump she still has in the air
    panel(s, 3, 3, 34, 14);
    draw(s, sprite("jar"), 6, 5);
    digits(s, w.jar, 18, 8, "k");
    panel(s, W - 22, 3, 19, 14);
    pips(s, W - 15, 7, P.airJumps, w.body.airJumpsLeft, "y", "n", 5);
  },

  state: stateOf,

  autoplay(_tick, w) {
    const b = w.body;
    const x = w.x;
    const HIGH = FLIES[1].x - 0.1;
    if (!b.grounded) {
      // straight up under the high firefly: a second jump at the top of the first, or, every other round, two quick presses
      if (Math.abs(w.tookOff - HIGH) < 0.2 && Math.abs(x - HIGH) < 0.3) {
        if (w.held) return [];
        if (w.rounds % 2 === 1) return (b.vy > 9 && b.vy < 10.5) || (b.vy < 0 && b.vy > -2) ? ["a"] : [];
        return b.vy <= 0.3 && b.airJumpsLeft > 0 ? ["a"] : [];
      }
      // falling from the wall without a jump: the air jump is still there
      if (x > WALL[1] && b.airJumpsLeft > 0 && b.y < WALL[2] - 0.3) return ["right", "a"];
      return ["right"];
    }
    const fresh = (at: number) => Math.abs(w.tookOff - at) >= 0.2;
    if (x < 3.4) return ["right"];
    if (x < 3.5 && fresh(x)) return ["right", "a"]; // the low one: one jump on the way
    if (x < HIGH) return ["right"];
    if (x < HIGH + 0.1 && fresh(x)) return ["a"];
    if (x < 8.55) return ["right"];
    if (x < WALL[0]) return ["right", "a"]; // up onto the wall, then along it and off the far end
    return ["right"];
  },
};
