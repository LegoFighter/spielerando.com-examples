/* Moving platforms, playable: a plank runs on a rail over a pond, from the low bank on the left up to
   the hive's bank on the right, waits at each end and goes back. Where the plank is, how it carries
   her, how she lands on it and what speed a jump or a step off keeps are this blueprint's reference
   code. The banks, the pond, the coin over the rail and the splash are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, disc, dot, draw, panel, rect, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 12; // pixels for one of the blueprint's units
const ORIGIN = 60; // the column of the plank's middle at the start of its path
const BASE = 100; // the row of height 0, the plank's top at the start of its path
const LEFT_BANK = { to: -1.8, height: -0.5 }; // a little below the path, as the blueprint asks
const RIGHT_BANK = { from: 7.7, height: 1.5 };
const POND = -2.5; // the pond's floor: whoever lands there has fallen in
const FEET = 0.4; // half the width of her boots, units
const COIN = { x: 3.9, y: 4.6 }; // over the rail, where a jump from the moving plank reaches
const LOOP = 348; // one whole round of the plank: there, wait, back, wait

interface World {
  body: State;
  facing: number;
  phase: number;
  tick: number;
  coins: number;
  /** Ticks until the coin is back, 0 while it hangs there. */
  coinGone: number;
  splashes: number;
  /** Ticks left to show the splash, and where it was. */
  splash: { left: number; x: number };
  /** True on the tick she was put back on the bank after falling in. */
  fresh: boolean;
}

const sx = (x: number) => ORIGIN + x * UNIT;
const sy = (y: number) => BASE - y * UNIT;

function floorAt(x: number): number {
  if (x - FEET < LEFT_BANK.to) return LEFT_BANK.height;
  if (x + FEET > RIGHT_BANK.from) return RIGHT_BANK.height;
  return POND;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper rides a wooden plank that runs on a rail over a pond, from a low bank up to a bank with a hive. Halfway she jumps straight up for a coin and lands back on the same spot of the plank. At the far end she steps off, then jumps after the plank as it leaves and rides back.",
      de: "Eine Imkerin als Pixel Art fährt auf einer Holzplanke, die an einer Schiene über einen Teich läuft, von einem niedrigen Ufer hinauf zu einem Ufer mit Bienenstock. Auf halbem Weg springt sie gerade nach oben nach einer Münze und landet wieder auf derselben Stelle der Planke. Am anderen Ende steigt sie ab, springt der abfahrenden Planke hinterher und fährt zurück.",
    },
    caption: {
      en: "The plank runs at 3 units a second and waits 0.8 seconds at each end, the bar above it. Standing on it, she is moved by exactly as far as it moved, and a jump keeps the plank's speed, so she comes down where she took off.",
      de: "Die Planke fährt 3 Einheiten pro Sekunde und wartet an jedem Ende 0,8 Sekunden: der Balken darüber. Wer darauf steht, wird genau so weit bewegt wie sie, und ein Sprung behält das Tempo der Planke, also landet sie dort, wo sie abgesprungen ist.",
    },
    try: {
      en: "Ride along and jump without pressing left or right: you land on the plank again, not in the pond behind it. Step off at the high end, then try to jump back on while it moves away: it catches you even though it is sinking.",
      de: "Fahr mit und spring, ohne links oder rechts zu drücken: Du landest wieder auf der Planke, nicht im Teich dahinter. Steig am oberen Ende ab und versuch dann, auf die wegfahrende Planke zurückzuspringen: Sie fängt dich, obwohl sie sinkt.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P), facing: 1, phase: 0, tick: 0, coins: 0, coinGone: 0, splashes: 0, splash: { left: 0, x: 0 }, fresh: false }),

  step(w, input) {
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let body = step(w.body, { pressed: input.pressed.a, move, floor: floorAt(w.body.x) }, P, TICK);
    // the right bank's side is a wall below its top, and the stage has edges: the demo's own
    let x = body.x;
    if (body.y < RIGHT_BANK.height - 1e-6 && x + FEET > RIGHT_BANK.from) x = RIGHT_BANK.from - FEET;
    x = Math.max((4 - ORIGIN) / UNIT, Math.min((W - 4 - ORIGIN) / UNIT, x));
    if (x !== body.x) body = { ...body, x };
    let { coins, coinGone, splashes, splash } = w;
    let fresh = false;
    if (coinGone > 0) coinGone--;
    else if (Math.abs(body.x - COIN.x) < 0.6 && body.y < COIN.y && body.y + 1.8 > COIN.y) {
      coins++;
      coinGone = 120;
    }
    // fallen into the pond: back onto the left bank, the plank goes on as it was
    if (body.grounded && !body.onPlatform && body.y === POND) {
      splashes++;
      splash = { left: 30, x: body.x };
      body = { ...body, x: LEFT_BANK.to - 1.2, y: LEFT_BANK.height, vx: 0, vy: 0 };
      fresh = true;
    } else splash = { left: Math.max(0, splash.left - 1), x: splash.x };
    const walked = body.grounded ? move * P.walkSpeed * TICK * UNIT : 0;
    return { body, facing: move !== 0 ? move : w.facing, phase: stepPhase(w.phase, walked), tick: w.tick + 1, coins, coinGone, splashes, splash, fresh };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    water(s, 0, sy(-2) , W, H - sy(-2), w.tick);
    block(s, 0, sy(LEFT_BANK.height), sx(LEFT_BANK.to), H - sy(LEFT_BANK.height), "grass");
    block(s, sx(RIGHT_BANK.from), sy(RIGHT_BANK.height), W - sx(RIGHT_BANK.from), H - sy(RIGHT_BANK.height), "grass", sx(RIGHT_BANK.from));
    draw(s, sprite("flower"), 10, sy(LEFT_BANK.height) - 7);
    draw(s, sprite("tree"), 214, sy(RIGHT_BANK.height) - 18);
    draw(s, sprite("hive"), 190, sy(RIGHT_BANK.height) - 10);
    for (let i = 0; i < 2; i++) draw(s, sprite("bee", Math.floor(w.tick / 4) + i), 196 + Math.round(Math.sin(w.tick / 18 + i * 3) * 10), sy(RIGHT_BANK.height) - 20 - i * 6);

    // the rail the plank runs on, under it: its whole path, with a stop at each end
    const rail = { x0: sx(0), y0: sy(0) + 9, x1: sx(P.travelX), y1: sy(P.travelY) + 9 };
    for (let i = 0; i <= 40; i++) if (i % 2 === 0) dot(s, rail.x0 + ((rail.x1 - rail.x0) * i) / 40, rail.y0 + ((rail.y1 - rail.y0) * i) / 40, "n");
    rect(s, rail.x0 - 1, rail.y0 - 2, 3, 4, "k");
    rect(s, rail.x1 - 1, rail.y1 - 2, 3, 4, "k");

    // the plank on two wheels that run along the rail
    const b = w.body;
    const left = sx(b.px - P.halfWidth);
    const top = sy(b.py);
    const width = P.halfWidth * 2 * UNIT;
    const slope = P.travelY / P.travelX;
    for (const off of [-6, 6]) disc(s, sx(b.px) + off, top + 7 - off * slope, 2, "k");
    block(s, left, top, width, 5, "wood", 0);
    // while it waits at an end: the wait that is left, under the plank
    if (b.pause > 0) bar(s, sx(b.px) - 10, top - 32, 20, 4, b.pause / P.pauseTime, "y");

    if (w.coinGone === 0) draw(s, sprite("coin", Math.floor(w.tick / 12)), sx(COIN.x) - 4, sy(COIN.y) - 4);

    const now = phase(b);
    const pose = now === "air" ? "air" : (w.tick > 0 && w.phase !== 0) || now === "ground" ? "walk" : "stand";
    keeper(s, sx(b.x), sy(b.y), { phase: w.phase, facing: w.facing, pose });
    if (w.splash.left > 0) draw(s, sprite("puff", w.splash.left < 15 ? 1 : 0), sx(w.splash.x) - 3, sy(-2) - 5 - Math.floor((30 - w.splash.left) / 6));

    panel(s, 3, 3, 52, 13);
    draw(s, sprite("coin"), 6, 5);
    digits(s, w.coins, 16, 7, "k");
    draw(s, sprite("drop"), 30, 6);
    digits(s, w.splashes, 38, 7, "k");
  },

  state: (w) => phase(w.body),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const b = w.body;
    const now = phase(b);
    const going = b.pvx > 0;
    // in the air after the plank that is going back: steer onto it
    if (now === "air") return b.pvx < 0 && b.x > b.px + 0.3 ? ["left"] : b.x > b.px + P.halfWidth && b.pvx === 0 ? ["right"] : [];
    if (b.onPlatform) {
      // out: jump straight up for the coin while the plank rises under it
      if (going && Math.abs(b.px - 2.6) < 0.03) return ["a"];
      // at the high end: step off onto the hive's bank
      if (b.pause > 0 && b.s > 1) return ["right"];
      // on the way back: walk to the plank's middle and ride along
      if (b.pvx <= 0 && b.s < 5 && Math.abs(b.x - b.px) > 0.07) return [b.x > b.px ? "left" : "right"];
      return [];
    }
    // on the hive's bank: a step in, back to the edge, and jump after the plank as soon as it sets off back
    if (b.pvx < 0) return ["left", "a"];
    if (b.pause > 0.3) return ["right"];
    return b.x > RIGHT_BANK.from + 0.1 ? ["left"] : [];
  },
};
