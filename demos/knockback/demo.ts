/* Knockback, playable: a walled garden seen from above. The beekeeper gathers honey jars while
   beetles patrol the paths, and a beetle that runs into her knocks her back. Which way she flies,
   how fast, that she cannot steer until it fades, and the moment after it in which nothing can hit
   her again are this blueprint's reference code. The garden, the beetles' rounds and the jars are
   the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, digits, dither, draw, line, panel, rect, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Hit, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 16; // pixels for one unit: a normal push carries her a little over one unit
const LEFT = 10; // the garden inside its hedge, in pixels
const TOP = 26;
const RIGHT = W - 10;
const BOTTOM = H - 6;
const REACH = 0.7; // a beetle touches her when it is this close, units
const BLINK = { c: "a", y: "w", o: "y", b: "s", u: "s" } as const;

/** The beetles' rounds: back and forth on a line, each with its own beat. Power 2 is the big one. */
const BEETLES = [
  { x0: 1.5, y0: 2.2, x1: 12.5, y1: 2.2, period: 360, shift: 0, power: 1 },
  { x0: 1.5, y0: 2.2, x1: 12.5, y1: 2.2, period: 360, shift: -14, power: 1 },
  { x0: 10.5, y0: 2, x1: 10.5, y1: 6, period: 300, shift: 60, power: 2 },
];
const JARS = [
  { x: 3, y: 2.2 },
  { x: 5.5, y: 5.5 },
  { x: 9.2, y: 3.8 },
  { x: 12.5, y: 5.5 },
  { x: 7.5, y: 1.6 },
];

const big = make(`
....kkkkkkkk....
...krrrrrrrrk.kk
..krrprrrrrrrkwk
.krrrrrrrrkrrrrk
.krrrrrrrrkrrrrk
..krrrrrrrrrrrk.
...kkkkkkkkkkk..
...k..k..k..k...
..k..k..k..k....
`);

interface World {
  body: State;
  facing: number;
  walk: number;
  tick: number;
  /** For each beetle, whether it touched her on the last tick: a new touch is a new hit. */
  touching: boolean[];
  jar: number;
  jars: number;
  hurt: number;
  /** Hits that came while she was still protected, and how long the shield still shows. */
  shrugged: number;
  shield: number;
  /** Which way the last push went, for the arrow. */
  push: { x: number; y: number };
}

function beetleAt(i: number, tick: number) {
  const b = BEETLES[i];
  const t = ((((tick + b.shift) % b.period) + b.period) % b.period) / b.period;
  const share = t < 0.5 ? t * 2 : 2 - t * 2;
  return { x: b.x0 + (b.x1 - b.x0) * share, y: b.y0 + (b.y1 - b.y0) * share, dir: t < 0.5 ? 1 : -1 };
}

const sx = (u: number) => Math.round(LEFT + u * UNIT);
const sy = (u: number) => Math.round(TOP + u * UNIT);
const MAX_X = (RIGHT - LEFT) / UNIT - 0.4;
const MAX_Y = (BOTTOM - TOP) / UNIT;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A walled garden seen from above, with a pixel art beekeeper gathering honey jars while red beetles patrol the paths. A beetle runs into her and she is thrown back the way it pushed, sliding without control, then blinks for a moment. The second beetle of a pair bumps into her while she blinks and nothing happens; a big beetle throws her twice as fast.",
      de: "Ein ummauerter Garten von oben, in dem eine Imkerin als Pixel Art Honiggläser sammelt, während rote Käfer die Wege ablaufen. Ein Käfer rennt in sie hinein, und sie wird in seine Stoßrichtung zurückgeworfen, rutscht ohne Kontrolle und blinkt dann einen Moment. Der zweite Käfer eines Paars stößt sie an, während sie blinkt, und nichts passiert; ein großer Käfer wirft sie doppelt so schnell.",
    },
    caption: {
      en: "A hit sets her speed to 9 away from the beetle, never adds to it. For 0.25 seconds she cannot steer while the push fades to nothing, and for 0.5 seconds after that she blinks and no hit counts. The big beetle hits with twice the power, 18.",
      de: "Ein Treffer setzt ihre Geschwindigkeit auf 9 vom Käfer weg und addiert nie dazu. 0,25 Sekunden lang kann sie nicht lenken, während der Stoß auf null abklingt, und 0,5 Sekunden danach blinkt sie, und kein Treffer zählt. Der große Käfer trifft mit doppelter Kraft, 18.",
    },
    try: {
      en: "Step into the path of the pair of beetles: the first throws you back, the second runs into you while you blink and the shield shows it did nothing. Hold the arrows against the push: you slide the same. Let the big beetle hit you: you fly twice as fast and twice as far.",
      de: "Stell dich dem Käferpaar in den Weg: Der erste wirft dich zurück, der zweite läuft in dich hinein, während du blinkst, und der Schild zeigt, dass es nichts bewirkt hat. Drück gegen den Stoß: Du rutschst genauso. Lass dich vom großen Käfer treffen: Du fliegst doppelt so schnell und doppelt so weit.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "walk", de: "gehen" },
  ],
  posterTicks: 660,

  start: () => ({ body: initialState(P, 2, 4.5), facing: 1, walk: 0, tick: 0, touching: BEETLES.map(() => false), jar: 0, jars: 0, hurt: 0, shrugged: 0, shield: 0, push: { x: 0, y: 0 } }),

  step(w, input) {
    const tick = w.tick + 1;
    const moveX = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const moveY = (input.held.down ? 1 : 0) - (input.held.up ? 1 : 0);
    // a beetle that has just run into her is a hit from where it stands
    let hit: Hit | null = null;
    const touching = BEETLES.map((b, i) => {
      const at = beetleAt(i, tick);
      const touch = Math.hypot(at.x - w.body.x, at.y - w.body.y) < REACH;
      if (touch && !w.touching[i] && (!hit || b.power > hit.power)) hit = { fromX: at.x, fromY: at.y, power: b.power };
      return touch;
    });
    const before = w.body;
    let body = step(before, { moveX, moveY, hit }, P, TICK);
    // the hedge holds her in: the demo's own
    body = { ...body, x: Math.min(MAX_X, Math.max(0.4, body.x)), y: Math.min(MAX_Y, Math.max(0.6, body.y)) };
    const landed = body.stunLeft > before.stunLeft;
    const ignored = hit !== null && !landed;
    let { jar, jars } = w;
    if (Math.hypot(JARS[jar].x - body.x, JARS[jar].y - body.y) < 0.6) {
      jars++;
      jar = (jar + 1) % JARS.length;
    }
    const moved = Math.hypot(body.x - before.x, body.y - before.y) * UNIT;
    return {
      body,
      facing: body.vx > 0.01 ? 1 : body.vx < -0.01 ? -1 : w.facing,
      walk: stepPhase(w.walk, moved),
      tick,
      touching,
      jar,
      jars,
      hurt: w.hurt + (landed ? 1 : 0),
      shrugged: w.shrugged + (ignored ? 1 : 0),
      shield: ignored ? 30 : Math.max(0, w.shield - 1),
      push: landed ? { x: body.vx, y: body.vy } : w.push,
    };
  },

  draw(w, s) {
    // grass seen from above, a path the beetles keep to, the hedge all round
    rect(s, 0, 0, W, H, "l");
    for (let i = 0; i < 90; i++) rect(s, Math.floor(scatter(i + 30) * W), Math.floor(scatter(i + 130) * H), 2, 1, "g");
    dither(s, LEFT, sy(2.2) - 6, RIGHT - LEFT, 10, "d", true);
    dither(s, sx(10.5) - 6, sy(2) - 6, 12, sy(6) - sy(2) + 10, "d", true);
    rect(s, 0, 0, W, TOP - 4, "g");
    rect(s, 0, BOTTOM + 2, W, H - BOTTOM - 2, "g");
    rect(s, 0, 0, LEFT - 2, H, "g");
    rect(s, RIGHT + 2, 0, W - RIGHT - 2, H, "g");
    for (let x = 0; x < W; x += 11) {
      draw(s, sprite("bush"), x, TOP - 9);
      draw(s, sprite("bush"), x + 4, BOTTOM);
    }
    draw(s, sprite("hive"), RIGHT - 18, TOP - 14);
    draw(s, sprite("jar"), sx(JARS[w.jar].x) - 4, sy(JARS[w.jar].y) - 8);

    // things further up the garden first, so that nearer ones stand in front
    const mode = phase(w.body);
    const shown = mode !== "recovering" || Math.floor(w.tick / 4) % 2 === 0;
    const things: [number, () => void][] = BEETLES.map((b, i) => {
      const at = beetleAt(i, w.tick);
      return [at.y, () => (b.power > 1 ? draw(s, big[0], sx(at.x) - 8, sy(at.y) - 8, { flip: at.dir < 0 && b.x1 !== b.x0 }) : draw(s, sprite("beetle", Math.floor(w.tick / 6)), sx(at.x) - 6, sy(at.y) - 7, { flip: at.dir < 0 }))];
    });
    things.push([w.body.y, () => {
      const x = sx(w.body.x);
      const y = sy(w.body.y);
      keeper(s, x, y, { phase: w.walk, facing: w.facing, pose: mode === "launched" ? "air" : "walk", colors: shown ? {} : BLINK });
      if (mode === "launched") {
        // which way the push goes, and dust where it started
        const len = Math.hypot(w.push.x, w.push.y) || 1;
        line(s, x - (w.push.x / len) * 10, y - 8 - (w.push.y / len) * 10, x - (w.push.x / len) * 18, y - 8 - (w.push.y / len) * 18, "w");
        draw(s, sprite("puff", Math.floor(w.tick / 5)), x - (w.push.x / len) * 14 - 3, y - 4);
      }
      // the stun and the protection after it, over her hat: red while she cannot steer, blue while she blinks
      if (mode !== "free") {
        const whole = P.stunTime + P.protectionTime;
        bar(s, x - 10, y - 31, 20, 4, w.body.protectLeft / whole, mode === "launched" ? "r" : "b");
      }
      if (w.shield > 0) draw(s, sprite("shield"), x + 8, y - 30);
    }]);
    things.sort((a, b) => a[0] - b[0]).forEach(([, paint]) => paint());

    // jars gathered, hits that threw her, hits that came while she blinked
    panel(s, 3, 3, 84, 14);
    draw(s, sprite("jar"), 6, 5);
    digits(s, w.jars, 16, 8, "k");
    draw(s, sprite("heart", 1), 30, 7);
    digits(s, w.hurt, 40, 8, "k");
    draw(s, sprite("shield"), 54, 5);
    digits(s, w.shrugged, 66, 8, "k");
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    if (phase(w.body) === "launched") return ["left"]; // pushing against it does nothing
    if (phase(w.body) === "recovering") return []; // she gets her bearings while she blinks
    const jar = JARS[w.jar];
    const dx = jar.x - w.body.x;
    const dy = jar.y - w.body.y;
    const out: ("left" | "right" | "up" | "down")[] = [];
    if (Math.abs(dx) > 0.15) out.push(dx > 0 ? "right" : "left");
    if (Math.abs(dy) > 0.15) out.push(dy > 0 ? "down" : "up");
    return out;
  },
};
