/* Vehicle drift, playable: a honey cart seen from above on a sandy oval around a pond. How the cart
   turns, how fast its sideways slide dies, when a drift starts and ends and how the grip comes back
   are this blueprint's reference code. The track, the fence at the edge, the skid marks and the lap
   clock are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, bar, digits, dot, draw, keycap, line, newStage, panel, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 3; // pixels for one of the blueprint's units: top speed, 22, is 66 pixels a second
const BENDS = [{ x: 78, y: 74 }, { x: 162, y: 74 }]; // the middles of the two bends, pixels
const RADIUS = 38; // of the track's middle line, pixels
const TRACK = 13; // half the track's width, pixels
const START = { x: 96, y: BENDS[0].y - RADIUS }; // on the top straight, nose to the right
const MARKS = 160;
const ENTRY = 6; // how far before a bend the autoplay pulls the handbrake, pixels
const SWING = 1.6; // how far the nose turns before the autoplay lets go, radians // how many skid marks stay on the sand (pairs of numbers)

interface World {
  cart: State;
  tick: number;
  /** Skid marks: x, y pairs in pixels, oldest first. */
  marks: number[];
  laps: number;
  /** Ticks into this lap, and the time of the last lap in ticks. */
  lapTicks: number;
  last: number;
  /** Past the far bend on this lap: the next pass over the start line counts. */
  half: boolean;
  keys: { up: boolean; b: boolean };
}

/** How far a point is from the track's middle line, in pixels: negative inside, positive outside. */
function offTrack(px: number, py: number): number {
  const cx = Math.max(BENDS[0].x, Math.min(BENDS[1].x, px));
  return Math.hypot(px - cx, py - BENDS[0].y) - RADIUS;
}

/** The ground, drawn once: meadow, the sand of the track, the pond in the middle. */
const GROUND: Stage = (() => {
  const s = newStage();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = offTrack(x, y);
      const grain = scatter(x * 977 + y * 131);
      const island = Math.hypot(x - (BENDS[0].x + BENDS[1].x) / 2, (y - BENDS[0].y) * 1.6) < 14;
      const ink = Math.abs(d) <= TRACK ? (grain < 0.025 ? "o" : "d") : island ? (grain < 0.08 ? "g" : "l") : d < -TRACK - 3 ? (grain < 0.03 ? "s" : "b") : d < -TRACK ? "y" : grain < 0.045 ? "g" : "l";
      dot(s, x, y, ink);
    }
  }
  // the start line across the top straight
  for (let y = START.y - TRACK; y <= START.y + TRACK; y++) dot(s, START.x, y, (y & 1) === 0 ? "w" : "k");
  return s;
})();

/** The cart from above: a box turned to its heading, with a light nose and four wheels. */
function cart(s: Stage, cx: number, cy: number, heading: number): void {
  const c = Math.cos(heading);
  const n = Math.sin(heading);
  for (let y = Math.floor(cy - 9); y <= cy + 9; y++) {
    for (let x = Math.floor(cx - 9); x <= cx + 9; x++) {
      const u = (x - cx) * c + (y - cy) * n; // along the nose
      const v = -(x - cx) * n + (y - cy) * c; // across it
      if (Math.abs(u) > 6.5 || Math.abs(v) > 4) continue;
      const wheel = Math.abs(u) > 3.5 && Math.abs(v) > 2.8;
      dot(s, x, y, wheel ? "k" : u > 4.2 ? "y" : Math.abs(v) > 3 ? "h" : u < -3.8 ? "r" : "o");
    }
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A small honey cart seen from above races round a sandy oval around a pond. On each bend its nose swings into the turn while the cart keeps sliding outwards, leaving dark skid marks, and a white line from the cart shows where it is really going. A bar at the top drops while the handbrake is held and climbs back after.",
      de: "Ein kleiner Honigwagen, von oben gesehen, fährt auf einem Sandoval um einen Teich. In jeder Kurve schwenkt seine Nase in die Kurve, während er weiter nach außen rutscht und dunkle Bremsspuren hinterlässt, und eine weiße Linie zeigt, wohin er wirklich fährt. Ein Balken oben sinkt, solange die Handbremse gezogen ist, und steigt danach wieder.",
    },
    caption: {
      en: "Grip is a number, not a switch: 12 while the tyres hold, 1.6 in a drift, and it moves between the two step by step. The handbrake only starts a drift at 8 units a second or more, and a drift ends below 4. With grip back, a sideways slide is gone in about a quarter second.",
      de: "Griff ist eine Zahl, kein Schalter: 12, solange die Reifen halten, 1,6 im Drift, und dazwischen wandert er Schritt für Schritt. Die Handbremse startet einen Drift erst ab 8 Einheiten pro Sekunde, und unter 4 endet er. Mit vollem Griff ist ein seitliches Rutschen in etwa einer Viertelsekunde vorbei.",
    },
    try: {
      en: "Pull the handbrake while you stand still or roll slowly: nothing happens. At speed, hold it and steer into a bend: the nose swings round and the white line lags behind it. Let go and the line snaps back in line with the nose, not at once but within a few frames.",
      de: "Zieh die Handbremse im Stand oder bei langsamer Fahrt: Nichts passiert. Halt sie bei Tempo und lenk in eine Kurve: Die Nase schwenkt herum, und die weiße Linie hinkt hinterher. Lass los, und die Linie kehrt zur Nase zurück, nicht auf einmal, sondern in ein paar Bildern.",
    },
  },
  controls: [
    { buttons: ["up", "down"], en: "throttle, brake", de: "Gas, Bremse" },
    { buttons: ["left", "right"], en: "steer", de: "lenken" },
    { buttons: ["b"], en: "handbrake (hold)", de: "Handbremse (halten)" },
  ],
  posterTicks: 558,

  start: () => ({ cart: initialState(P, START.x / UNIT, START.y / UNIT, 0), tick: 0, marks: [], laps: 0, lapTicks: 0, last: 0, half: false, keys: { up: false, b: false } }),

  step(w, input) {
    const throttle = (input.held.up ? 1 : 0) - (input.held.down ? 1 : 0);
    const steer = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let cart = step(w.cart, { throttle, steer, handbrake: input.held.b }, P, TICK);
    // a fence round the edge of the yard: the demo's own
    const minX = 6 / UNIT;
    const maxX = (W - 6) / UNIT;
    const minY = 22 / UNIT;
    const maxY = (H - 6) / UNIT;
    if (cart.x < minX || cart.x > maxX) cart = { ...cart, x: Math.max(minX, Math.min(maxX, cart.x)), vx: 0 };
    if (cart.y < minY || cart.y > maxY) cart = { ...cart, y: Math.max(minY, Math.min(maxY, cart.y)), vy: 0 };
    // skid marks under the back wheels while it slides
    const side = -cart.vx * Math.sin(cart.heading) + cart.vy * Math.cos(cart.heading);
    let marks = w.marks;
    if (Math.abs(side) > 2.5 && w.tick % 2 === 0) {
      const bx = cart.x * UNIT - Math.cos(cart.heading) * 5;
      const by = cart.y * UNIT - Math.sin(cart.heading) * 5;
      const ox = -Math.sin(cart.heading) * 3;
      const oy = Math.cos(cart.heading) * 3;
      marks = [...marks, Math.round(bx + ox), Math.round(by + oy), Math.round(bx - ox), Math.round(by - oy)].slice(-MARKS * 2);
    }
    // the lap clock: at the start line again, after the far bend
    const px = cart.x * UNIT;
    const py = cart.y * UNIT;
    let { laps, lapTicks, last, half } = w;
    lapTicks++;
    if (py > BENDS[0].y + 10) half = true;
    if (half && py < BENDS[0].y && px >= START.x - 2 && px < START.x + 20) {
      laps++;
      last = lapTicks;
      lapTicks = 0;
      half = false;
    }
    return { cart, tick: w.tick + 1, marks, laps, lapTicks, last, half, keys: { up: input.held.up, b: input.held.b } };
  },

  draw(w, s) {
    s.data.set(GROUND.data);
    // a few things round the yard
    draw(s, sprite("hive"), (BENDS[0].x + BENDS[1].x) / 2 - 7, BENDS[0].y - 6);
    draw(s, sprite("tree"), 4, 96);
    draw(s, sprite("tree"), 220, 100);
    for (let i = 0; i < 5; i++) draw(s, sprite("flower"), 10 + Math.floor(scatter(i + 3) * 220), 124 - Math.floor(scatter(i + 9) * 4));
    for (let i = 0; i < w.marks.length; i += 2) dot(s, w.marks[i], w.marks[i + 1], "h");

    const c = w.cart;
    const cx = c.x * UNIT;
    const cy = c.y * UNIT;
    cart(s, cx, cy, c.heading);
    // where it is really going: a line along its speed
    const speed = Math.hypot(c.vx, c.vy);
    if (speed > 1) line(s, cx, cy, cx + (c.vx / speed) * (8 + speed * 0.7), cy + (c.vy / speed) * (8 + speed * 0.7), "w");

    // grip, as a bar from drift grip to full grip, and the speed
    const now = phase(c);
    panel(s, 3, 3, 96, 14);
    bar(s, 6, 6, 70, 8, (c.grip - P.gripDrift) / (P.gripNormal - P.gripDrift), now === "drift" ? "o" : now === "regain" ? "y" : "g");
    digits(s, c.grip.toFixed(1), 80, 8, "k");
    panel(s, 102, 3, 20, 14);
    digits(s, Math.round(speed), 106, 8, speed >= P.driftStartSpeed ? "k" : "m");
    panel(s, 125, 3, 58, 14);
    draw(s, sprite("flag"), 128, 4);
    digits(s, w.laps, 136, 8, "k");
    digits(s, w.last > 0 ? (w.last / 60).toFixed(1) : "-", 152, 8, "k");
    keycap(s, W - 12, 5, w.keys.b);
  },

  state: (w) => phase(w.cart),

  autoplay(_tick, w) {
    const c = w.cart;
    const px = c.x * UNIT;
    const py = c.y * UNIT;
    const speed = Math.hypot(c.vx, c.vy);
    // round the oval once, then brake so as to stop on the start line
    const forward = c.vx * Math.cos(c.heading) + c.vy * Math.sin(c.heading);
    if (w.laps > 0 && w.lapTicks < 30) return forward > 0.4 ? ["down"] : [];
    if (w.half && py < BENDS[0].y && px < START.x && px > BENDS[0].x - 10) {
      const left = Math.max(0, (START.x - px) / UNIT);
      return forward > Math.sqrt(2 * P.accel * 0.8 * left) ? ["down"] : [];
    }
    // aim at a point a little way ahead on the track's middle line, going round clockwise
    const ahead = 22;
    let tx: number;
    let ty: number;
    if (py < BENDS[0].y && px >= BENDS[0].x && px <= BENDS[1].x) {
      tx = px + ahead;
      ty = BENDS[0].y - RADIUS;
    } else if (py >= BENDS[0].y && px >= BENDS[0].x && px <= BENDS[1].x) {
      tx = px - ahead;
      ty = BENDS[0].y + RADIUS;
    } else {
      const bend = px > (BENDS[0].x + BENDS[1].x) / 2 ? BENDS[1] : BENDS[0];
      const a = Math.atan2(py - bend.y, px - bend.x) + ahead / RADIUS;
      tx = bend.x + Math.cos(a) * RADIUS;
      ty = bend.y + Math.sin(a) * RADIUS;
    }
    let error = Math.atan2(ty - py, tx - px) - c.heading;
    error = Math.atan2(Math.sin(error), Math.cos(error));
    const keys: ("up" | "left" | "right" | "b")[] = ["up"];
    if (error > 0.06) keys.push("right");
    if (error < -0.06) keys.push("left");
    // into a bend at speed: pull the handbrake and hold it while the nose swings round, then let go
    const right = px > (BENDS[0].x + BENDS[1].x) / 2;
    const inBend = right ? px > BENDS[1].x - ENTRY : px < BENDS[0].x + ENTRY;
    const turned = (((c.heading - (right ? 0 : Math.PI)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (inBend && speed > P.driftStartSpeed + 2 && turned < SWING) keys.push("b");
    return keys;
  },
};
