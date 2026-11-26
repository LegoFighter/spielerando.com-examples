/* Ability gates, playable: a cracked stone wall stands between the beekeeper and a hidden hive. She
   bumps it with her bare hands, and after two bumps a bubble over the wall shows what is missing: a
   mallet. The mallet on the stump is a power that wears off. Whether a try is refused, ignored or
   starts the crumbling, when the bubble shows and what it names, how long the crumbling takes and
   whether she may pass are this blueprint's reference code. The walk, the stump, the mallet's
   timer and the honey are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import type { Ink } from "../../kit/palette.ts";
import { H, W, bar, block, bubble, digits, dot, draw, frame, line, panel, pips, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, EXAMPLE_GATE, type State, initialState, passable, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 104;
const WALL = 148; // the wall's left face
const WALL_W = 14;
const WALL_H = 40;
const STOP = WALL - 6; // the furthest she gets while the wall stands: her body is 5 pixels to each side
const STUMP = 26;
const HIVE = 206;
const START = 96;
const POWER = 240; // ticks the mallet's power lasts once picked up: the demo's own, 4 seconds
const REGROW = 60; // ticks until a new mallet lies on the stump

const MALLET = make(`
kkkkkkk
kemmmmk
kmmmmnk
kkkkkkk
...t...
...t...
...t...
...h...
`)[0];
const MALLET_FORWARD = turned(MALLET, 1);

const STUMP_PICTURE = make(`
..hhhhhhh..
.htttttttth
htdtttttdth
httdddddtth
.htttttttht
.htttttttht
hhtttttttth
`)[0];

const ICON: Record<string, typeof MALLET> = { smash: MALLET };
/** How high the heap of stones stands where the wall was, two pixels a column. */
const RUBBLE = [1, 2, 3, 3, 4, 5, 4, 5, 4, 3, 3, 2, 1];

interface World {
  gate: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  tick: number;
  /** Where the mallet is: on the stump, in her hands, or gone until a new one lies there. */
  mallet: "stump" | "held" | "gone";
  /** Ticks left of the mallet's power while she holds it, or until a new one lies on the stump. */
  timer: number;
  /** Ticks she is still pushed back after a bump, and the wall still shakes. */
  recoil: number;
  shake: number;
  /** Ticks left of a push or a swing of her arm. */
  swing: number;
  honey: number;
  /** Whether she took the honey behind this wall already, and when. */
  collected: boolean;
  collectedAt: number;
  lastBump: number;
  /** Ticks since the wall started to crumble, for the dust. */
  crumble: number;
  screen: number;
  /** True on the tick she walked on to the next wall: the demo's own new start. */
  fresh: boolean;
}

const owns = (w: World) => w.gate.owned.includes("smash");

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper pushes against a cracked stone wall with a hidden hive behind it. After her second bump a bubble with a mallet appears over the wall. She fetches the mallet from a stump, strikes, the wall crumbles, and she walks through to the hive while the mallet's power runs out.",
      de: "Eine Imkerin als Pixel Art drückt gegen eine rissige Steinwand, hinter der ein versteckter Bienenstock steht. Nach ihrem zweiten Anstoßen erscheint über der Wand eine Blase mit einem Hammer. Sie holt den Hammer von einem Baumstumpf, schlägt zu, die Wand zerfällt, und sie geht zum Stock durch, während die Kraft des Hammers abläuft.",
    },
    caption: {
      en: "The wall asks for one ability, smashing. Two failed tries and it shows what is missing. A good try starts 0.6 seconds of crumbling, she can pass only once it is done, and the open wall stays open after the mallet wears off.",
      de: "Die Wand verlangt eine Fähigkeit: Zerschlagen. Nach zwei vergeblichen Versuchen zeigt sie, was fehlt. Ein guter Versuch startet 0,6 Sekunden Zerfallen, durch darf sie erst danach, und die offene Wand bleibt offen, wenn die Kraft des Hammers vorbei ist.",
    },
    try: {
      en: "Push the wall twice with bare hands: the second bump brings the bubble. Take the mallet and the bubble goes, because nothing is missing now. Strike, then keep pressing while it crumbles: it does not start over. Let the mallet run out on the far side: the wall stays rubble.",
      de: "Drück zweimal mit bloßen Händen gegen die Wand: Beim zweiten Mal kommt die Blase. Nimm den Hammer, und die Blase verschwindet, weil jetzt nichts mehr fehlt. Schlag zu und drück weiter, während sie zerfällt: Es fängt nicht von vorn an. Lass den Hammer drüben ablaufen: Die Wand bleibt Schutt.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "take, push, strike", de: "nehmen, drücken, schlagen" },
  ],
  posterTicks: 642,

  start: () => ({
    gate: initialState(P, EXAMPLE_GATE),
    x: START,
    facing: 1,
    walk: 0,
    moving: false,
    tick: 0,
    mallet: "stump",
    timer: 0,
    recoil: 0,
    shake: 0,
    swing: 0,
    honey: 0,
    collected: false,
    collectedAt: -999,
    lastBump: -999,
    crumble: 0,
    screen: 0,
    fresh: false,
  }),

  step(w, input) {
    const tick = w.tick + 1;
    let { gate, mallet, timer, recoil, shake, swing, honey, collected, collectedAt, lastBump, crumble, screen } = w;
    // the opening runs on the blueprint's clock
    gate = reduce(gate, { type: "tick", dt: TICK }, P);
    crumble = gate.status === "closed" ? 0 : crumble + 1;

    const move = recoil > 0 ? -1 : (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let x = Math.max(6, w.x + move);
    // the wall holds her back until the reference says it is fully open, not while it crumbles
    if (!passable(gate) && x > STOP) x = STOP;

    // the mallet's power wears off, and a new one grows back on the stump
    if (mallet === "held") {
      timer--;
      if (timer <= 0) {
        gate = reduce(gate, { type: "lose", ability: "smash" }, P);
        mallet = "gone";
        timer = REGROW;
      }
    } else if (mallet === "gone") {
      timer--;
      if (timer <= 0) mallet = "stump";
    }

    if (input.pressed.a) {
      swing = 12;
      if (mallet === "stump" && Math.abs(x - STUMP) < 6) {
        // at the stump, a press takes the mallet
        gate = reduce(gate, { type: "gain", ability: "smash" }, P);
        mallet = "held";
        timer = POWER;
      } else if (x >= STOP - 2 && x <= WALL + WALL_W) {
        // at the wall, a press is a try: the reference says whether it is refused, ignored or works
        gate = reduce(gate, { type: "try" }, P);
        if (gate.outcome === "refused") {
          recoil = 7;
          shake = 12;
          lastBump = tick;
        }
      }
    }

    // the honey behind the wall
    if (!collected && x >= HIVE - 8) {
      collected = true;
      honey++;
      collectedAt = tick;
    }

    let fresh = false;
    // walking off to the right leads to the next wall, shut again
    if (x > W + 8) {
      x = -6;
      gate = initialState(P, EXAMPLE_GATE, mallet === "held" ? ["smash"] : []);
      collected = false;
      crumble = 0;
      screen++;
      fresh = true;
    }
    return {
      gate,
      x,
      facing: recoil > 0 ? w.facing : move !== 0 ? Math.sign(move) : w.facing,
      walk: stepPhase(w.walk, x - w.x),
      moving: x !== w.x && recoil === 0,
      tick,
      mallet,
      timer,
      recoil: Math.max(0, recoil - 1),
      shake: Math.max(0, shake - 1),
      swing: Math.max(0, swing - 1),
      honey,
      collected,
      collectedAt,
      lastBump,
      crumble,
      screen,
      fresh,
    };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    const now = phase(w.gate);

    // the hidden garden behind the wall, seen from the start
    draw(s, sprite("tree"), 214, GROUND - 18);
    draw(s, sprite("hive"), HIVE - 7, GROUND - 10);
    for (const fx of [172, 186, 228]) draw(s, sprite("flower"), fx, GROUND - 7);
    for (let i = 0; i < 3; i++) {
      const a = w.tick / 30 + i * 2.1;
      draw(s, sprite("bee", Math.floor(w.tick / 4) + i), HIVE - 3 + Math.cos(a) * 12, GROUND - 24 + Math.sin(a * 1.3) * 6, { flip: Math.sin(a) > 0 });
    }
    if (w.collected && w.tick - w.collectedAt < 50) draw(s, sprite("jar"), HIVE - 4, GROUND - 26 - Math.floor((w.tick - w.collectedAt) / 5));

    // the stump, with a mallet on it or not
    draw(s, STUMP_PICTURE, STUMP - 5, GROUND - 7);
    if (w.mallet === "stump") draw(s, MALLET, STUMP - 3, GROUND - 15);

    // the wall: whole, glinting when she can break it, crumbling, or rubble for good
    const jitter = w.shake > 0 ? (w.shake % 2 === 0 ? 1 : -1) : 0;
    if (w.gate.status === "open") {
      // a low heap of stones she walks over, there for good
      RUBBLE.forEach((high, i) => {
        const rx = WALL - 5 + i * 2;
        rect(s, rx, GROUND - high, 2, high, scatter(i + 90) < 0.3 ? "n" : "m");
        rect(s, rx, GROUND - high - 1, 2, 1, "k");
        if (high > 2 && scatter(i + 40) < 0.5) dot(s, rx, GROUND - high, "e");
      });
    } else {
      const share = w.gate.status === "opening" ? w.gate.left / P.openTime : 1;
      const high = Math.max(2, Math.round(WALL_H * share));
      const top = GROUND - high;
      const x0 = WALL + jitter;
      rect(s, x0, top, WALL_W, high, "m");
      for (let y = GROUND - 6; y > top - 6; y -= 6) {
        rect(s, x0, Math.max(top, y), WALL_W, 1, "n");
        const offset = Math.floor((GROUND - y) / 6) % 2 === 0 ? 4 : 10;
        if (y + 1 < GROUND) rect(s, x0 + offset, Math.max(top, y), 1, Math.min(6, GROUND - Math.max(top, y)), "n");
      }
      rect(s, x0, top, WALL_W, 1, "e");
      frame(s, x0 - 1, top - 1, WALL_W + 2, high + 1, "k");
      // the crack: dark while she lacks the mallet, a glint of honey when she has it
      const crack: Ink = now === "ready" ? (Math.floor(w.tick / 8) % 2 === 0 ? "y" : "o") : "k";
      const points = [[6, 3], [4, 9], [8, 15], [5, 21], [9, 27], [6, 33], [8, 38]];
      for (let i = 0; i + 1 < points.length; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[i + 1];
        if (GROUND - WALL_H + by < top) continue;
        line(s, x0 + ax, GROUND - WALL_H + ay, x0 + bx, GROUND - WALL_H + by, crack);
      }
      if (w.gate.status === "opening") {
        // stones fall off the top while it crumbles
        for (let i = 0; i < 4; i++) {
          const fall = (w.crumble * 2 + i * 9) % 26;
          rect(s, WALL + 2 + i * 3, top - 22 + fall, 2, 2, "m");
        }
        draw(s, sprite("puff", Math.floor(w.crumble / 6)), WALL + 4, top - 5);
      }
      // the bumps so far, and after two the bubble with what is missing
      if (w.gate.status === "closed") pips(s, WALL + WALL_W / 2 - 4, GROUND - WALL_H - 7, Math.max(1, Math.floor(P.hintAfter)), Math.min(w.gate.bumps, Math.floor(P.hintAfter)), "r");
      if (w.gate.hint.length > 0) {
        const width = 6 + w.gate.hint.length * 11;
        const bx = WALL + WALL_W / 2 - Math.floor(width / 2);
        bubble(s, bx, GROUND - WALL_H - 28, width, 15, WALL + WALL_W / 2);
        w.gate.hint.forEach((name, i) => draw(s, ICON[name] ?? sprite("puff"), bx + 4 + i * 11, GROUND - WALL_H - 25));
      }
    }

    // the beekeeper, with or without the mallet
    const holding = w.mallet === "held";
    const pose = w.recoil > 0 ? "stand" : w.moving ? "walk" : "stand";
    const arm = holding ? (w.swing > 6 ? 3.0 : w.swing > 0 ? 1.5 : 2.5) : w.swing > 0 || w.recoil > 0 ? 1.6 : undefined;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose, arm });
    if (holding) {
      const angle = arm ?? 2.5;
      const gx = Math.round(w.x - 0.5 + w.facing * Math.sin(angle) * 4);
      const gy = Math.round(GROUND - (pose === "stand" ? 14 : 13) + Math.cos(angle) * 4);
      if (w.swing > 0 && w.swing <= 6) draw(s, MALLET_FORWARD, w.facing > 0 ? gx : gx - MALLET_FORWARD.width + 1, gy - 3, { flip: w.facing < 0 });
      else draw(s, MALLET, gx - 3, gy - MALLET.height + 1);
    }

    // what she carries and what she found
    panel(s, 3, 3, 72, 14);
    rect(s, 6, 5, 10, 10, owns(w) ? "a" : "d");
    if (owns(w)) draw(s, MALLET, 7, 6);
    bar(s, 19, 7, 26, 5, holding ? w.timer / POWER : 0, "o");
    draw(s, sprite("jar"), 50, 5);
    digits(s, w.honey, 61, 7, "k");
  },

  state: (w) => phase(w.gate),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    const tap = tick % 10 === 0 ? ["a" as const] : [];
    const now = phase(w.gate);
    if (now === "locked") {
      // bump twice, look at the bubble for a moment, then fetch the mallet
      if (w.gate.bumps < P.hintAfter) return w.x < STOP ? ["right"] : w.recoil > 0 ? [] : tap;
      if (w.tick - w.lastBump < 50 || w.mallet !== "stump") return [];
      return w.x > STUMP + 2 ? ["left"] : tap;
    }
    if (now === "ready") return w.x < STOP ? ["right"] : tap;
    // keep pressing while it crumbles: the reference ignores it
    if (now === "opening") return tap;
    // open: through to the hive, a moment there, then on to the next wall and to where it began
    if (!w.collected) return ["right"];
    return w.tick - w.collectedAt < 45 ? [] : ["right"];
  },
};
