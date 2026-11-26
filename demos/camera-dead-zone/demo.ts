/* Camera dead zone, playable: the beekeeper walks a long meadow and gathers honey jars on the way to
   the shed. The frame in the middle of the picture is the box: inside it the camera does not move.
   Where the camera stands, whether it follows and when the red line at the screen edge holds it is
   this blueprint's reference code. Walking, the hop, the dash, the jars and the shed are the demo's
   own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, dot, draw, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 14; // pixels for one of the blueprint's units: the hard edge, 7 units out, sits just inside the stage
const GROUND = 104; // the ground's top row while the camera is at its starting height
const LIFT = 0.8; // the camera looks at her middle, this far above her boots, units: the demo's own
const FX = W / 2; // the camera's point on the stage
const FY = GROUND - LIFT * UNIT;
const WALK = 4; // units a second: the demo's own
const DASH = 36; // units a second, faster than the camera can catch up: the demo's own
const DASH_TICKS = 30;
const DASH_REST = 40;
const HOP = 8.5; // a hop of about 0.9 units, so it stays inside the box's 1.2: the demo's own
const FALL = 40;
const START = 4;
const SHED = 36; // where the shed's door is, units
const JARS = [8.5, 11, 17, 22, 27, 31.5];

interface World {
  cam: State;
  /** Where she is, units, and how high her boots are above the ground. */
  x: number;
  y: number;
  vy: number;
  facing: number;
  walk: number;
  /** Ticks left of a dash, and ticks before the next one. */
  dash: number;
  rest: number;
  /** Which jars of this round are still in the grass. */
  out: boolean[];
  carried: number;
  tick: number;
  /** She stepped through the shed's door on this tick and the camera was cut to her on purpose. */
  through: boolean;
}

const fresh = (): World => ({ cam: initialState(START, LIFT), x: START, y: 0, vy: 0, facing: 1, walk: 0, dash: 0, rest: 0, out: JARS.map(() => true), carried: 0, tick: 0, through: false });

/** Where a place of the world lands on the stage, for this camera. */
const sx = (w: World, u: number) => FX + (u - w.cam.x) * UNIT;
const sy = (w: World, u: number) => FY - (u - w.cam.y) * UNIT;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks along a long meadow towards a shed, picking up honey jars. Four corner marks frame a box in the middle of the picture: while she moves inside it the meadow stands still, once she steps past its edge the meadow scrolls with her. During a fast dash she reaches a red line near the edge of the picture and is held there.",
      de: "Eine Imkerin als Pixel Art geht über eine lange Wiese auf einen Schuppen zu und sammelt Honiggläser ein. Vier Eckmarken rahmen eine Box in der Bildmitte: Solange sie sich darin bewegt, steht die Wiese still; tritt sie über den Rand, scrollt die Wiese mit. Bei einem schnellen Sprint erreicht sie eine rote Linie nahe am Bildrand und wird dort gehalten.",
    },
    caption: {
      en: "The box reaches 2 units to each side of the middle and 1.2 up and down. The camera only moves by the part of her that sticks out of it, and the red lines 7 units out are as far as she can ever get from the middle.",
      de: "Die Box reicht 2 Einheiten zu jeder Seite der Mitte und 1,2 nach oben und unten. Die Kamera bewegt sich nur um den Teil, der aus ihr herausragt, und die roten Linien 7 Einheiten weiter draußen sind das Weiteste, was sie je von der Mitte weg sein kann.",
    },
    try: {
      en: "Step back and forth and hop inside the box: the meadow does not move at all. Walk on until it scrolls, then stop: she stays on the edge of the box, not in the middle. Dash: she runs ahead of the camera but never past the red line.",
      de: "Geh ein paar Schritte hin und her und hüpf in der Box: Die Wiese bewegt sich überhaupt nicht. Geh weiter, bis sie scrollt, und bleib stehen: Sie bleibt am Rand der Box, nicht in der Mitte. Sprinte: Sie läuft der Kamera davon, aber nie über die rote Linie.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "hop", de: "hüpfen" },
    { buttons: ["b"], en: "dash", de: "sprinten" },
  ],
  posterTicks: 600,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let { y, vy, facing, dash, rest } = w;
    if (dash === 0 && move !== 0) facing = move;
    if (dash === 0 && rest === 0 && input.pressed.b) dash = DASH_TICKS;
    let speed = 0;
    if (dash > 0) {
      speed = facing * DASH;
      dash--;
      if (dash === 0) rest = DASH_REST;
    } else {
      speed = move * WALK;
      rest = Math.max(0, rest - 1);
    }
    const x = Math.max(1, w.x + speed * TICK);
    if (y === 0 && input.pressed.a) vy = HOP;
    if (y > 0 || vy > 0) {
      y += vy * TICK;
      vy -= FALL * TICK;
      if (y <= 0) {
        y = 0;
        vy = 0;
      }
    }
    let { carried } = w;
    const out = w.out.map((left, i) => {
      if (left && y < 1 && Math.abs(JARS[i] - x) < 0.6) {
        carried++;
        return false;
      }
      return left;
    });
    const walk = y === 0 ? stepPhase(w.walk, (x - w.x) * UNIT) : w.walk;
    // through the shed's door and out at the start: a real cut, so the camera is put on her on purpose
    if (x >= SHED) return { ...fresh(), facing: 1, carried, tick, through: true };
    const cam = step(w.cam, { targetX: x, targetY: y + LIFT }, P, TICK);
    return { cam, x, y, vy, facing, walk, dash, rest, out, carried, tick, through: false };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    const left = w.cam.x * UNIT - FX; // the world's pixel at the stage's left edge
    const ground = Math.round(sy(w, 0));
    // the far row of hives, trees and bushes, each always in the same place
    for (let i = Math.floor(left / 46) - 1; i <= Math.floor((left + W) / 46) + 1; i++) {
      const at = i * 46 + Math.floor(scatter(i + 910) * 24) - left;
      const kind = scatter(i + 960);
      if (i < -2) continue;
      if (kind < 0.3) draw(s, sprite("tree"), at, ground - 18);
      else if (kind < 0.5) draw(s, sprite("hive"), at, ground - 10);
      else if (kind < 0.8) draw(s, sprite("bush"), at, ground - 5);
      else draw(s, sprite("flower"), at, ground - 7);
    }
    for (let c = Math.floor(left / 60) - 1; c <= Math.floor((left + W) / 60) + 1; c++) block(s, c * 60 - left, ground, 60, H - ground + 40, "grass", c * 60);
    // the fence where the meadow begins
    for (let post = -2; post <= 0; post++) rect(s, Math.round(sx(w, post * 0.8)), ground - 9, 2, 9, "t");
    rect(s, Math.round(sx(w, -1.6)), ground - 7, Math.round(1.6 * UNIT) + 2, 1, "h");
    // the shed at the far end
    const shed = Math.round(sx(w, SHED));
    rect(s, shed - 10, ground - 26, 26, 26, "d");
    rect(s, shed - 12, ground - 30, 30, 4, "h");
    draw(s, sprite("door", Math.abs(w.x - SHED) < 3 ? 1 : 0), shed - 4, ground - 18);
    w.out.forEach((left, i) => left && draw(s, sprite("jar"), Math.round(sx(w, JARS[i])) - 4, ground - 9));

    keeper(s, sx(w, w.x), sy(w, w.y), { phase: w.walk, facing: w.facing, pose: w.y > 0 ? "air" : w.dash > 0 || w.walk !== 0 ? "walk" : "stand" });
    if (w.dash > 0) for (let k = 1; k <= 3; k++) rect(s, Math.round(sx(w, w.x) - w.facing * (6 + k * 5)), Math.round(sy(w, w.y)) - 8 - k * 3, 3, 1, "e");

    // the box: four corner marks, blue while the camera follows
    const mode = phase(w.cam);
    const bx0 = Math.round(FX - P.deadHalfX * UNIT);
    const bx1 = Math.round(FX + P.deadHalfX * UNIT);
    const by0 = Math.round(FY - P.deadHalfY * UNIT);
    const by1 = Math.round(FY + P.deadHalfY * UNIT);
    const ink = mode === "resting" ? "k" : "b";
    for (const [cx, cy, dx, dy] of [[bx0, by0, 1, 1], [bx1, by0, -1, 1], [bx0, by1, 1, -1], [bx1, by1, -1, -1]]) {
      rect(s, dx > 0 ? cx : cx - 5, cy, 6, 1, ink);
      rect(s, cx, dy > 0 ? cy : cy - 5, 1, 6, ink);
    }
    // the part of her that sticks out of the box, which is all the camera moves by
    const her = Math.round(sx(w, w.x));
    const middle = Math.round(sy(w, w.y + LIFT));
    if (mode !== "resting" && (her > bx1 || her < bx0)) {
      const from = her > bx1 ? bx1 : her;
      rect(s, from, middle, Math.abs(her - (her > bx1 ? bx1 : bx0)) + 1, 2, mode === "pinned" ? "r" : "o");
    }
    // the hard edges: a dotted line each, red and solid while the camera is held there
    for (const side of [-1, 1]) {
      const lx = Math.round(FX + side * P.hardHalfX * UNIT);
      const held = mode === "pinned" && Math.sign(w.x - w.cam.x) === side;
      for (let ly = 20; ly < ground; ly += held ? 1 : 3) dot(s, lx, ly, held ? "r" : "p");
    }

    panel(s, 3, 3, 34, 13);
    draw(s, sprite("jar"), 6, 5);
    digits(s, w.carried, 17, 7, "k");
  },

  state: (w) => phase(w.cam),

  restarted: (w) => w.through,

  autoplay(tick, w) {
    const t = tick % 600;
    if (between(t, 40, 65)) return ["right"]; // a few steps inside the box
    if (between(t, 66, 69)) return ["a"]; // a hop, still inside
    if (between(t, 95, 120)) return ["left"];
    if (between(t, 140, 260)) return ["right"]; // out of the box: the meadow scrolls
    if (between(t, 340, 343)) return ["b"]; // a dash: the red line holds her in the picture
    if (t >= 470 && w.x > START + 1) return ["right"]; // on to the shed, and through it back to the start
    return [];
  },
};
