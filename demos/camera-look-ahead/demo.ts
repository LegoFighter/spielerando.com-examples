/* Camera look-ahead, playable: the beekeeper walks through a long cave, picks up gems and hops over
   beetles that come out of the dark. The camera looks ahead the way she goes, so she sees a beetle
   sooner. How far the camera looks, when the look turns round, how long it is kept after a stop and
   where the cave's walls stop it are this blueprint's reference code. The walking, the hop, the
   beetles and the gems are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dot, draw, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 16; // pixels for one unit: the look of 3 units is a fifth of the picture
const GROUND = 106;
const HALF = W / 2 / UNIT; // half the view, units
const LENGTH = 44; // the cave from wall to wall, units
const WALL = 1; // how thick each end wall is, units
const LIMIT_LEFT = HALF; // the camera may show the walls, never what lies behind them
const LIMIT_RIGHT = LENGTH - HALF;
const WALK = 5; // units a second: the demo's own
const HOP = 9;
const FALL = 40;
const START = 4;
const LOOP = 690;
/** Beetles: where each one's walk is centred, how far it goes each way, and its own beat. */
const BEETLES = [
  { home: 9.5, reach: 1.5, period: 230, offset: 60 },
  { home: 16, reach: 1.5, period: 345, offset: 0 },
  { home: 30, reach: 2.5, period: 230, offset: 100 },
];
const GEMS = [7, 12, 13.5, 18.5, 26, 34];

interface World {
  cam: State;
  x: number;
  y: number;
  vy: number;
  facing: number;
  walk: number;
  tick: number;
  gems: number;
  /** For each gem in the cave: the tick it was taken, or -1 while it lies there. */
  taken: number[];
  /** For each beetle: ticks before it can bump her again. */
  bumped: number[];
  /** A puff where a gem was lost, and how long it still shows. */
  puff: { x: number; left: number };
}

const beetleX = (i: number, tick: number) => {
  const b = BEETLES[i];
  const t = ((tick + b.offset) % b.period) / b.period;
  return b.home + b.reach * (t < 0.5 ? 4 * t - 1 : 3 - 4 * t);
};
const beetleDir = (i: number, tick: number) => (((tick + BEETLES[i].offset) % BEETLES[i].period) / BEETLES[i].period < 0.5 ? 1 : -1);

const limits = { limitLeft: LIMIT_LEFT, limitRight: LIMIT_RIGHT };

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks through a dark cave with a stone floor, picking up gems and hopping over red beetles. While she walks, a yellow line reaches from her hat to the middle of the picture: the camera looks 3 units ahead of her, so she sits off to one side and the way ahead is in view. When she stops, the line stays for a moment and then shrinks back to her.",
      de: "Eine Imkerin als Pixel Art geht durch eine dunkle Höhle mit Steinboden, sammelt Edelsteine und hüpft über rote Käfer. Beim Gehen reicht eine gelbe Linie von ihrem Hut zur Bildmitte: Die Kamera schaut 3 Einheiten vor ihr, deshalb steht sie seitlich und der Weg voraus ist im Bild. Bleibt sie stehen, bleibt die Linie einen Moment und schrumpft dann zu ihr zurück.",
    },
    caption: {
      en: "The camera looks 3 units ahead the way she walks. A turn counts only after 0.15 seconds, a stop keeps the look for 0.6 seconds before it slides back, and at the cave's walls the camera stops so it never shows the rock behind them.",
      de: "Die Kamera schaut 3 Einheiten voraus in die Richtung, in die sie geht. Eine Umkehr zählt erst nach 0,15 Sekunden, ein Halt behält den Blick 0,6 Sekunden, bevor er zurückgleitet, und an den Wänden der Höhle hält die Kamera an, damit sie nie den Fels dahinter zeigt.",
    },
    try: {
      en: "Walk right and watch the beetles come into view early. Tap left for an instant: the camera does not swing. Walk left for real and it turns round. Stop and count: the look stays a little over half a second, then glides back to the middle.",
      de: "Geh nach rechts und sieh, wie die Käfer früh ins Bild kommen. Tipp kurz nach links: Die Kamera schwenkt nicht. Geh wirklich nach links, und sie dreht sich um. Bleib stehen und zähl mit: Der Blick bleibt gut eine halbe Sekunde, dann gleitet er zurück zur Mitte.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "hop", de: "hüpfen" },
  ],
  posterTicks: LOOP,

  // the camera starts where the reference puts it for her, which is as close to the wall as it may go
  start: () => ({ cam: step(initialState(START), { target: START, speed: 0, ...limits }, P, TICK), x: START, y: 0, vy: 0, facing: 1, walk: 0, tick: 0, gems: 0, taken: GEMS.map(() => -1), bumped: BEETLES.map(() => 0), puff: { x: 0, left: 0 } }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.min(LENGTH - WALL - 0.6, Math.max(WALL + 0.6, w.x + move * WALK * TICK));
    let { y, vy, gems } = w;
    if (y === 0 && input.pressed.a) vy = HOP;
    if (y > 0 || vy > 0) {
      y += vy * TICK;
      vy -= FALL * TICK;
      if (y <= 0) {
        y = 0;
        vy = 0;
      }
    }
    // a gem under her boots is hers; one that was taken a while ago lies there again
    const taken = w.taken.map((at, i) => {
      if (at < 0 && y < 1 && Math.abs(GEMS[i] - x) < 0.5) {
        gems++;
        return tick;
      }
      return at >= 0 && tick - at > 420 && Math.abs(GEMS[i] - x) > HALF ? -1 : at;
    });
    // a beetle that reaches her boots knocks a gem out of her hands
    let puff = { x: w.puff.x, left: Math.max(0, w.puff.left - 1) };
    const bumped = w.bumped.map((left, i) => {
      if (left === 0 && y < 0.5 && Math.abs(beetleX(i, tick) - x) < 0.6) {
        if (gems > 0) gems--;
        puff = { x, left: 24 };
        return 60;
      }
      return Math.max(0, left - 1);
    });
    // the camera hears how fast she really went, not what the stick says: at a wall that is nothing
    const cam = step(w.cam, { target: x, speed: (x - w.x) / TICK, ...limits }, P, TICK);
    return { cam, x, y, vy, facing: move !== 0 ? move : w.facing, walk: y === 0 ? stepPhase(w.walk, (x - w.x) * UNIT) : w.walk, tick, gems, taken, bumped, puff };
  },

  draw(w, s) {
    sky(s, "cave");
    const left = w.cam.camera * UNIT - W / 2;
    const at = (u: number) => u * UNIT - left;
    // pillars far back, the floor, and the walls at both ends of the cave
    for (let i = 0; i < LENGTH / 2; i++) {
      const px = Math.round(at(i * 2 + scatter(i + 40) * 1.5));
      if (px < -12 || px > W + 12) continue;
      const long = 8 + Math.floor(scatter(i + 60) * 22);
      for (let k = 0; k < 4; k++) rect(s, px + k, 0, 7 - 2 * k, Math.round(long * (0.4 + k * 0.2)), "x");
    }
    for (let c = Math.floor(left / 48) - 1; c <= Math.floor((left + W) / 48) + 1; c++) block(s, Math.round(c * 48 - left), GROUND, 48, H - GROUND, "stone", c * 48);
    for (const face of [WALL, LENGTH - WALL]) {
      const px = Math.round(at(face));
      const x0 = face < LENGTH / 2 ? px - 300 : px;
      rect(s, x0, 0, 300, H, "n");
      rect(s, face < LENGTH / 2 ? px - 2 : px, 0, 2, H, "m");
      for (let k = 0; k < 9; k++) rect(s, (face < LENGTH / 2 ? px - 14 : px + 4) + Math.floor(scatter(k + face) * 9), 10 + k * 13, 4, 1, "k");
    }
    draw(s, sprite("torch", Math.floor(w.tick / 12)), Math.round(at(WALL + 0.6)), GROUND - 34);
    draw(s, sprite("torch", Math.floor(w.tick / 12) + 1), Math.round(at(LENGTH - WALL - 0.6)) - 4, GROUND - 34);
    w.taken.forEach((t, i) => t < 0 && draw(s, sprite("gem"), Math.round(at(GEMS[i])) - 3, GROUND - 8));
    BEETLES.forEach((_, i) => draw(s, sprite("beetle", Math.floor(w.tick / 8)), Math.round(at(beetleX(i, w.tick))) - 6, GROUND - 8, { flip: beetleDir(i, w.tick) < 0 }));

    const her = Math.round(at(w.x));
    const feet = Math.round(GROUND - w.y * UNIT);
    keeper(s, her, feet, { phase: w.walk, facing: w.facing, pose: w.y > 0 ? "air" : "walk" });
    if (w.puff.left > 0) draw(s, sprite("puff", w.puff.left < 12 ? 1 : 0), Math.round(at(w.puff.x)) - 3, GROUND - 30 + Math.floor(w.puff.left / 4));

    // the middle of the picture, where the camera points
    for (let ly = 18; ly < GROUND; ly += 4) dot(s, W / 2, ly, "n");
    // the look: from her hat towards where the camera points
    const mode = phase(w.cam);
    const look = Math.round(w.cam.offset * UNIT);
    const row = feet - 30;
    if (Math.abs(look) >= 1) {
      rect(s, look > 0 ? her : her + look, row, Math.abs(look) + 1, 2, mode === "returning" ? "m" : "y");
      const tip = her + look;
      rect(s, tip - (look > 0 ? 1 : 0), row - 2, 2, 6, mode === "returning" ? "m" : "y");
    }
    // while she stands, how much of the hold is left; while she turns, how far the turn has come
    if (mode === "holding") bar(s, her - 8, row - 7, 16, 4, 1 - w.cam.stillFor / P.holdTime, "o");
    if (w.cam.turnFor > 0) bar(s, her - 8, row - 7, 16, 4, w.cam.turnFor / P.flipDelay, "r");

    panel(s, 3, 3, 30, 13);
    draw(s, sprite("gem"), 6, 6);
    digits(s, w.gems, 16, 7, "k");
  },

  state: (w) => phase(w.cam),

  autoplay(tick, w) {
    const t = tick % LOOP;
    let go: "left" | "right" | null = null;
    if (between(t, 30, 150) || between(t, 156, 230)) go = "right";
    if (between(t, 150, 156)) go = "left"; // a tap back: the camera keeps looking right
    if (t >= 330 && w.x > START) go = "left"; // a real turn, back to the wall where she began
    if (!go) return [];
    // a beetle just ahead: hop
    const dir = go === "right" ? 1 : -1;
    const near = BEETLES.some((_, i) => {
      const ahead = (beetleX(i, tick + 1) - w.x) * dir;
      return ahead > 0.3 && ahead < 1.3;
    });
    return near && w.y === 0 ? [go, "a"] : [go];
  },
};
