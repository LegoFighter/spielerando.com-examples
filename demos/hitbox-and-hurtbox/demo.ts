/* Hitbox and hurtbox, playable: beetles crawl across the honey cellar towards the beekeeper from
   both sides, and she swings a wooden paddle at them. The boxes are drawn: blue round each beetle's
   body, and the paddle's box, dashed while she winds up and solid while it can hurt. When a swing
   can hurt, where its box is, which side it keeps and that it hits each beetle once are this
   blueprint's reference code. The beetles, their two lives and the cellar are the demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite, turned } from "../../kit/sprites.ts";
import { type Stage, W, block, digits, dither, dot, draw, frame, keycap, line, panel, rect, sky } from "../../kit/stage.ts";
import { type Box, DEFAULT_PARAMS, type State, attackBox, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 12; // pixels for one of the blueprint's units: the reach of 1.4 is about 17 pixels
const GROUND = 106;
const KX = 120; // where the beekeeper stands
const MIDDLE = 0.9; // the height of her middle, in units: where the paddle's box sits
const BODY = { w: 1, h: 0.6 }; // a beetle's body box, in units
const CRAWL = 0.5; // pixels a tick a beetle crawls
const LIVES = 2;

interface Beetle {
  id: number;
  x: number;
  from: 1 | -1;
  lives: number;
  /** Ticks since it was last hit, for the flash and for being knocked over. */
  hit: number;
}

interface World {
  swing: State;
  facing: 1 | -1;
  beetles: Beetle[];
  nextId: number;
  chased: number;
  /** Beetles that got to the honey. */
  reached: number;
  tick: number;
  /** Numbers over the beetles hit this swing: one for each beetle the swing hit. */
  marks: { x: number; left: number }[];
  held: Button[];
}

const toBox = (b: Beetle): Box => ({ id: b.id, x: b.x / UNIT, y: BODY.h / 2, w: BODY.w, h: BODY.h });
const py = (units: number) => Math.round(GROUND - units * UNIT);

/** A box of the blueprint, in units, drawn as an outline; dashed for one that cannot hurt yet. */
function outline(s: Stage, box: Box, ink: "s" | "o" | "r", dashed = false): void {
  const x0 = Math.round(box.x * UNIT - (box.w * UNIT) / 2);
  const y0 = py(box.y + box.h / 2);
  const w = Math.round(box.w * UNIT);
  const h = Math.round(box.h * UNIT);
  if (!dashed) {
    frame(s, x0, y0, w, h, ink);
    return;
  }
  for (let i = 0; i < w; i += 2) {
    dot(s, x0 + i, y0, ink);
    dot(s, x0 + i, y0 + h - 1, ink);
  }
  for (let i = 0; i < h; i += 2) {
    dot(s, x0, y0 + i, ink);
    dot(s, x0 + w - 1, y0 + i, ink);
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in a honey cellar between shelves of jars, and beetles crawl at her from both sides, each with a thin blue box round its body. When she swings her paddle, a dashed amber box shows in front of her first, then turns solid red, and every beetle whose blue box it overlaps loses one of its two lives.",
      de: "Eine Imkerin als Pixel Art steht in einem Honigkeller zwischen Regalen voller Gläser, und Käfer krabbeln von beiden Seiten auf sie zu, jeder mit einem dünnen blauen Kasten um den Körper. Holt sie mit dem Paddel aus, erscheint vor ihr zuerst ein gestrichelter bernsteinfarbener Kasten, dann ein durchgehend roter, und jeder Käfer, dessen blauen Kasten er überdeckt, verliert eins seiner zwei Leben.",
    },
    caption: {
      en: "The paddle's box reaches 1.4 beetle lengths in front of her. For 0.12 seconds she winds up and it cannot hurt, for 0.1 seconds it can, then she is stuck for 0.3. However long a beetle stays in the red box, the swing takes one life, and turning round mid swing does not move the box.",
      de: "Der Kasten des Paddels reicht 1,4 Käferlängen vor sie. 0,12 Sekunden holt sie aus, und er trifft nicht, 0,1 Sekunden lang trifft er, dann steckt sie 0,3 Sekunden fest. Egal wie lange ein Käfer im roten Kasten bleibt, der Schlag nimmt ein Leben, und Umdrehen mitten im Schlag verschiebt den Kasten nicht.",
    },
    try: {
      en: "Swing at a beetle sitting right in the box: one of its two lights goes out, never both, though it sits in the red box the whole time. Swing a moment too early, with the beetle still outside, and it walks in during the dashed part: it still counts. Turn round in the middle of a swing: the box stays where it was.",
      de: "Schlag nach einem Käfer, der mitten im Kasten sitzt: Eines seiner zwei Lichter geht aus, nie beide, obwohl er die ganze Zeit im roten Kasten sitzt. Schlag einen Moment zu früh, solange der Käfer noch draußen ist, und er kommt im gestrichelten Teil herein: Es zählt trotzdem. Dreh dich mitten im Schlag um: Der Kasten bleibt, wo er war.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "turn round", de: "umdrehen" },
    { buttons: ["a"], en: "swing the paddle", de: "Paddel schwingen" },
  ],
  posterTicks: 600,

  start: () => ({ swing: initialState(), facing: 1, beetles: [{ id: 1, x: KX + 40, from: 1, lives: LIVES, hit: 99 }, { id: 2, x: KX - 90, from: -1, lives: LIVES, hit: 99 }], nextId: 3, chased: 0, reached: 0, tick: 0, marks: [], held: [] }),

  step(w, input) {
    const tick = w.tick + 1;
    let facing = w.facing;
    if (input.pressed.left) facing = -1;
    if (input.pressed.right) facing = 1;

    // beetles crawl in from both sides, in turn
    let beetles = w.beetles.map((b) => ({ ...b, x: b.hit < 12 ? b.x : b.x - b.from * CRAWL, hit: b.hit + 1 }));
    let nextId = w.nextId;
    if (tick % 120 === 60) {
      const from: 1 | -1 = nextId % 2 === 0 ? -1 : 1;
      beetles.push({ id: nextId++, x: KX + from * (W / 2 + 10), from, lives: LIVES, hit: 99 });
    }

    // the swing: its box and what it hits are the reference's
    const swing = step(w.swing, { attack: input.pressed.a, x: KX / UNIT, y: MIDDLE, facing, targets: beetles.filter((b) => b.lives > 0).map(toBox) }, P, TICK);
    let marks = w.marks.map((m) => ({ ...m, left: m.left - 1 })).filter((m) => m.left > 0);
    beetles = beetles.map((b) => (swing.landed.includes(b.id) ? { ...b, lives: b.lives - 1, hit: 0 } : b));
    for (const id of swing.landed) {
      const b = beetles.find((one) => one.id === id);
      if (b) marks = [...marks, { x: b.x, left: 30 }];
    }

    let { chased, reached } = w;
    beetles = beetles.filter((b) => {
      if (b.lives <= 0 && b.hit > 40) {
        chased++;
        return false;
      }
      // a beetle that gets to her feet crawls past to the honey
      if (b.lives > 0 && Math.abs(b.x - KX) < 5) {
        reached++;
        return false;
      }
      return true;
    });
    const held = (["left", "right", "a"] as Button[]).filter((b) => input.held[b]);
    return { swing, facing, beetles, nextId, chased, reached, tick, marks, held };
  },

  draw(w, s) {
    // the honey cellar: a wall of planks, shelves of jars, a lamp
    sky(s, "room");
    for (const y of [40, 70]) {
      rect(s, 8, y, 70, 3, "t");
      rect(s, 162, y, 70, 3, "t");
      for (let x = 12; x < 76; x += 11) draw(s, sprite("jar"), x, y - 9);
      for (let x = 166; x < 230; x += 11) draw(s, sprite("jar"), x, y - 9);
    }
    line(s, KX, 0, KX, 12, "k");
    draw(s, sprite("torch", Math.floor(w.tick / 10)), KX - 2, 12);
    block(s, 0, GROUND, W, 29, "wood");

    const now = phase(w.swing, P);
    const swinging = now !== "idle";
    // during a swing she faces the side it began on, whatever is pressed
    const facing = swinging ? w.swing.facing : w.facing;
    const progress = w.swing.time / (P.startupTime + P.activeTime);
    const arm = now === "startup" ? -1.2 - progress * 1.5 : now === "active" ? 1.6 : now === "recovery" ? 1.2 : 0.9;
    keeper(s, KX, GROUND, { pose: "stand", facing, arm });
    const sx = KX + Math.sin(arm) * facing * 4;
    const sy = GROUND - 14 + Math.cos(arm) * 4;
    const ex = KX + Math.sin(arm) * facing * 15;
    const ey = GROUND - 14 + Math.cos(arm) * 15;
    line(s, sx, sy, ex, ey, "t");
    rect(s, Math.round(ex) - 2, Math.round(ey) - 2, 5, 5, "h");

    for (const b of w.beetles) {
      const knocked = b.lives <= 0;
      const picture = knocked ? turned(sprite("beetle"), 2) : sprite("beetle", Math.floor((w.tick + b.id * 3) / 10));
      if (!(b.hit < 8 && b.hit % 2 === 0)) draw(s, picture, b.x - 6, GROUND - 8, { flip: !knocked && b.from > 0 });
      if (!knocked) {
        outline(s, toBox(b), "s");
        for (let i = 0; i < LIVES; i++) rect(s, Math.round(b.x) - 3 + i * 4, GROUND - 13, 2, 2, i < b.lives ? "o" : "m");
      }
    }

    // the paddle's box: dashed while it cannot hurt yet, solid and filled while it can
    if (now === "startup" || now === "active") {
      const box = attackBox(KX / UNIT, MIDDLE, w.swing.facing, P);
      if (now === "active") {
        const x0 = Math.round(box.x * UNIT - (box.w * UNIT) / 2);
        dither(s, x0 + 1, py(box.y + box.h / 2) + 1, Math.round(box.w * UNIT) - 2, Math.round(box.h * UNIT) - 2, "p", true);
      }
      outline(s, box, now === "active" ? "r" : "o", now === "startup");
    }
    for (const m of w.marks) digits(s, "1", Math.round(m.x) - 1, GROUND - 26 - Math.floor((30 - m.left) / 5), "r");

    // what the swing is doing, and how the cellar is holding up
    panel(s, 3, 3, 98, 12);
    const total = P.startupTime + P.activeTime + P.recoveryTime;
    const part = (t: number) => Math.round((t / total) * 90);
    rect(s, 7, 7, part(P.startupTime), 4, now === "startup" ? "o" : "d");
    rect(s, 7 + part(P.startupTime), 7, part(P.activeTime), 4, now === "active" ? "r" : "p");
    rect(s, 7 + part(P.startupTime + P.activeTime), 7, part(P.recoveryTime), 4, now === "recovery" ? "n" : "e");
    if (swinging) rect(s, 7 + part(w.swing.time), 5, 1, 8, "k");
    panel(s, 106, 3, 58, 12);
    draw(s, turned(sprite("beetle"), 2), 109, 5);
    digits(s, w.chased, 124, 6, "k");
    draw(s, sprite("jar"), 138, 4);
    digits(s, w.reached, 150, 6, "r");
    keycap(s, W - 13, 4, w.held.includes("a"));
  },

  state: (w) => phase(w.swing, P),

  autoplay(tick, w) {
    const t = tick % 600;
    const alive = w.beetles.filter((b) => b.lives > 0);
    const near = alive.sort((a, b) => Math.abs(a.x - KX) - Math.abs(b.x - KX))[0];
    if (!near) return [];
    const side: 1 | -1 = near.x > KX ? 1 : -1;
    const gap = Math.abs(near.x - KX);
    // turn to the nearest beetle; once, turn round in the middle of a swing to show the box stays
    if (w.swing.swinging) return t >= 300 && t < 330 && phase(w.swing, P) === "active" ? [side > 0 ? "left" : "right"] : [];
    if (side !== w.facing) return [side > 0 ? "right" : "left"];
    // swing when the beetle is a little short of the box, so that it walks in during the wind-up
    return gap < 26 && !w.held.includes("a") ? ["a"] : [];
  },
};
