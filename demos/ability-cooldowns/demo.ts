/* Ability cooldowns, playable: wasps fly at the hive, and the beekeeper sends a bee after each one.
   She keeps two bees by her hat. Each bee she sends is a charge spent, and the next one comes back
   from the hive after one cooldown, one at a time. How many bees she holds, how far the next one
   is and whether a press goes off are this blueprint's reference code. The wasps, the flights and
   the flowers by the hive, where the bees fly twice as fast, are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dot, draw, panel, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 106;
const HIVE_X = 214;
const DOOR = { x: HIVE_X + 7, y: GROUND - 4 };
const NEAR = 166; // from here to the hive she stands among the flowers: the bees fly back twice as fast
const HASTE = 2;
const WASP_SPEED = 0.8;
const BEE_SPEED = 3;
const HOME = 120;

interface Wasp {
  id: number;
  x: number;
  row: number;
  /** A bee has reached it and it flies off. */
  flee: boolean;
}

interface Bee {
  x: number;
  y: number;
  /** The wasp it is after, or -1 when there was none and it just flies off. */
  target: number;
  dir: number;
}

interface World {
  cd: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  wasps: Wasp[];
  bees: Bee[];
  ids: number;
  chased: number;
  lost: number;
  /** Ticks left to show a press that did nothing, and to show a raised arm. */
  shrug: number;
  arm: number;
}

const hat = (w: World) => ({ x: Math.round(w.x), y: GROUND - 24 });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in a meadow with two bees circling her hat while wasps fly towards the hive on the right. She sends one bee after each wasp; then a single bee flies back from the hive along a dotted line, slowly at first and faster once she stands among the flowers by the hive. When both bees are back, two lit slots show at the top.",
      de: "Eine Imkerin als Pixel Art steht auf einer Wiese, zwei Bienen kreisen um ihren Hut, während Wespen auf den Stock rechts zufliegen. Sie schickt jeder Wespe eine Biene hinterher; dann fliegt eine einzelne Biene auf einer gepunkteten Linie vom Stock zurück, erst langsam, schneller, sobald sie bei den Blumen am Stock steht. Sind beide Bienen zurück, leuchten oben zwei Fächer.",
    },
    caption: {
      en: "She holds 2 bees, and each one takes 4 seconds to come back, one after the other. Sending the second bee leaves the one on its way where it is, and among the flowers the rest of its way runs twice as fast.",
      de: "Sie hat 2 Bienen, und jede braucht 4 Sekunden, bis sie zurück ist, eine nach der anderen. Schickst du die zweite los, bleibt die heimkehrende, wo sie ist, und bei den Blumen läuft der Rest ihres Wegs doppelt so schnell.",
    },
    try: {
      en: "Send one bee, wait until the next is halfway back on the dotted line, then send the second: the one on its way does not jump back to the hive. Press with no bee left and nothing flies. Walk into the flowers mid-way and watch it speed up.",
      de: "Schick eine Biene los, warte, bis die nächste auf der gepunkteten Linie halb zurück ist, und schick dann die zweite: Die heimkehrende springt nicht zum Stock zurück. Drück ohne Biene, und nichts fliegt. Geh mitten im Weg zu den Blumen und sieh, wie sie schneller wird.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "send a bee", de: "Biene losschicken" },
  ],
  posterTicks: 480,

  start: () => ({ cd: initialState(P), x: HOME, facing: -1, walk: 0, tick: 0, wasps: [], bees: [], ids: 0, chased: 0, lost: 0, shrug: 0, arm: 0 }),

  step(w, input) {
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(12, Math.min(HIVE_X - 8, w.x + move));
    const tick = w.tick + 1;
    const near = x >= NEAR;
    const cd = step(w.cd, { use: input.pressed.a, haste: near ? HASTE : 1 }, P, TICK);
    let { ids, chased, lost, shrug, arm } = w;

    // two wasps every eight seconds, from the wood on the left
    let wasps = w.wasps.map((wasp) => ({ ...wasp }));
    const beat = tick % 480;
    if (beat === 1 || beat === 91) wasps.push({ id: ids++, x: -8, row: 46 + Math.round(((ids * 37) % 5) * 6), flee: false });

    let bees = w.bees.map((bee) => ({ ...bee }));
    if (cd.used) {
      // the reference let it go off: a bee leaves her hat for the wasp nearest the hive that nobody chases yet
      const taken = new Set(bees.map((b) => b.target));
      const free = wasps.filter((wasp) => !wasp.flee && !taken.has(wasp.id)).sort((p, q) => q.x - p.x)[0];
      const from = hat({ ...w, x });
      bees.push({ x: from.x, y: from.y, target: free ? free.id : -1, dir: w.facing });
      arm = 12;
    } else if (input.pressed.a) shrug = 24;

    for (const bee of bees) {
      const wasp = wasps.find((v) => v.id === bee.target);
      if (!wasp) {
        bee.x += bee.dir * BEE_SPEED;
        bee.y -= 0.5;
        continue;
      }
      const wy = wasp.row + 2;
      const dx = wasp.x - bee.x;
      const dy = wy - bee.y;
      const far = Math.hypot(dx, dy);
      if (wasp.flee) {
        bee.x = wasp.x + 9;
        bee.y = wy;
        bee.dir = -1;
      } else if (far <= BEE_SPEED + 1) {
        wasp.flee = true;
        chased++;
      } else {
        bee.x += (dx / far) * BEE_SPEED;
        bee.y += (dy / far) * BEE_SPEED;
        bee.dir = dx < 0 ? -1 : 1;
      }
    }
    for (const wasp of wasps) wasp.x += wasp.flee ? -2.5 : WASP_SPEED;
    const reached = wasps.filter((wasp) => !wasp.flee && wasp.x >= HIVE_X - 4);
    lost += reached.length;
    wasps = wasps.filter((wasp) => wasp.x > -16 && !reached.includes(wasp));
    bees = bees.filter((bee) => bee.x > -16 && bee.x < W + 16 && bee.y > -10 && (bee.target < 0 || wasps.some((v) => v.id === bee.target)));

    return { cd, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move), tick, wasps, bees, ids, chased, lost, shrug: Math.max(0, shrug - 1), arm: Math.max(0, arm - 1) };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 50);
    // the wood the wasps come from
    draw(s, sprite("tree"), -6, GROUND - 18);
    draw(s, sprite("tree"), 8, GROUND - 16);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the flowers by the hive: in here the bees fly home twice as fast
    for (let fx = NEAR; fx < HIVE_X - 2; fx += 9) draw(s, sprite("flower"), fx, GROUND - 7 + ((fx / 9) % 2));
    draw(s, sprite("hive"), HIVE_X, GROUND - 10);

    const near = w.x >= NEAR;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, arm: w.arm > 0 ? 2.6 : undefined });
    const h = hat(w);

    // the bee on its way home: a dotted line from the hive to her hat, and the bee at the reference's progress
    if (w.cd.charges < P.maxCharges) {
      const steps = Math.max(2, Math.round(Math.hypot(DOOR.x - h.x, DOOR.y - h.y) / 5));
      for (let i = 1; i < steps; i++) {
        const k = i / steps;
        dot(s, DOOR.x + (h.x - DOOR.x) * k, DOOR.y + (h.y - 6 - DOOR.y) * k - Math.sin(k * Math.PI) * 26, k <= w.cd.progress ? "o" : "m");
      }
      const k = w.cd.progress;
      const bx = DOOR.x + (h.x - DOOR.x) * k;
      const by = DOOR.y + (h.y - 6 - DOOR.y) * k - Math.sin(k * Math.PI) * 26;
      draw(s, sprite("bee", Math.floor(w.tick / 3)), bx - 3, by - 2, { flip: h.x < DOOR.x });
    }
    // the bees she holds, circling her hat
    for (let i = 0; i < w.cd.charges; i++) {
      const a = w.tick / 9 + i * Math.PI;
      draw(s, sprite("bee", Math.floor(w.tick / 4) + i), h.x - 3 + Math.cos(a) * 9, h.y - 5 + Math.sin(a) * 2, { flip: Math.sin(a) > 0 });
    }
    for (const bee of w.bees) draw(s, sprite("bee", Math.floor(w.tick / 3)), bee.x - 3, bee.y - 2, { flip: bee.dir < 0 });
    for (const wasp of w.wasps) draw(s, sprite("wasp", Math.floor(w.tick / 5)), wasp.x - 5, wasp.row + Math.round(Math.sin((w.tick + wasp.id * 40) / 14) * 3), { flip: wasp.flee });
    // a press with no bee left: nothing flies
    if (w.shrug > 0) digits(s, "x", h.x - 1, h.y - 14, "r");

    // the two slots of the ability: a lit bee is a charge; the bar under the next empty one is its way home
    panel(s, 3, 3, 62, 24);
    for (let i = 0; i < P.maxCharges; i++) {
      slot(s, 6 + i * 18, 6, 14, i < w.cd.charges);
      if (i < w.cd.charges) draw(s, sprite("bee"), 10 + i * 18, 11);
      else if (i === w.cd.charges) bar(s, 6 + i * 18, 21, 14, 4, w.cd.progress, "o");
    }
    if (near && w.cd.charges < P.maxCharges) digits(s, "x2", 44, 11, "g");
    // wasps chased off and wasps that reached the hive
    panel(s, W - 50, 3, 47, 13);
    draw(s, sprite("star"), W - 47, 6);
    digits(s, w.chased, W - 38, 7, "k");
    digits(s, "x", W - 24, 7, "r");
    digits(s, w.lost, W - 19, 7, "k");
  },

  state: (w) => phase(w.cd, P),

  autoplay(tick, w) {
    const t = tick % 480;
    const keys: ("left" | "right" | "a")[] = [];
    // first bee early, the second once the next is halfway home, one press with nothing left
    if (t === 40 || t === 150 || t === 196) keys.push("a");
    if (between(t, 160, 400) && w.x < NEAR + 6) keys.push("right");
    if (t >= 400 && w.x > HOME) keys.push("left");
    return keys;
  },
};
