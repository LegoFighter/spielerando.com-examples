/* Charge jump, playable: the beekeeper crosses a pond on stepping stones. Each gap wants its own
   jump: hold the button longer and she jumps higher, so she stays in the air longer and lands further.
   Too short and she drops into the water, too strong and she sails past the stone. One stone is a
   lily pad that sinks if she stands on it too long. How the charge builds, how fast she takes off and
   that the charge is lost when the pad goes under are this blueprint's reference code. The pond, the
   sideways speed of a jump and the pad are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dither, draw, panel, rect, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, launchSpeed, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 12; // pixels for one unit: the full jump of 4 units fits under the top of the picture
const TOP = 104; // the row the stones' tops are on
const WALK = 3; // units a second on the ground: the demo's own
const AIR = 4.5; // units a second sideways in a jump: the demo's own, so a longer charge lands further
const BED = -2.5; // the floor of the pond, under the water
const PAD_TICKS = 70; // how long the lily pad carries her before it goes under: the demo's own
const START = 1;
/** The ground: the near bank, the stones, the lily pad and the far bank, as [from, to] in units. */
const BANK = [-2, 2.4] as const;
const STONES = [[4.6, 6], [12.7, 13.9], [14.9, 16.1]] as const;
const PAD = [7.4, 9] as const;
const FAR = [18.7, 24] as const;
/** For the poster: where she jumps from on each piece of ground, and how long she charges there, s. */
const PLAN = [
  { from: 2.1, charge: 0.22 },
  { from: 5.7, charge: 0.07 },
  { from: 8.7, charge: 0.6 },
  { from: 13.6, charge: 0 },
  { from: 15.9, charge: 0.3 },
];

const lily = make(`
...gggggggg...
.ggllllllllgg.
gllllllllll.lg
.ggllllllllgg.
...gggggggg...
`)[0];

interface World {
  body: State;
  x: number;
  /** Sideways speed in the air, fixed at take-off. */
  vx: number;
  facing: number;
  walk: number;
  tick: number;
  /** Ticks she has stood on the lily pad, and whether it went under. */
  pad: number;
  sunk: boolean;
  /** The piece of ground she last stood on, to start from after a splash. */
  safe: number;
  /** Where she went into the water, and for how long the splash still shows. */
  splash: { x: number; left: number };
  /** The take-off speed the reference gave the last jump, and for how long it still shows. */
  shown: { speed: number; left: number };
  crossed: number;
  splashes: number;
  /** For the poster: the charge she means to let go at; a crossing with a deliberate overshoot first. */
  rounds: number;
  /** The demo itself put her back on this tick: after a splash, or round again from the far bank. */
  again: boolean;
  held: boolean;
}

const on = (x: number, [a, b]: readonly [number, number]) => x >= a && x <= b;
const ground = (w: World, x: number) => on(x, BANK) || on(x, FAR) || STONES.some((s) => on(x, s)) || (!w.sunk && on(x, PAD));
/** Which piece of ground she is over, by the order of the plan, or -1. */
const piece = (x: number) => (on(x, BANK) ? 0 : on(x, STONES[0]) ? 1 : on(x, PAD) ? 2 : on(x, STONES[1]) ? 3 : on(x, STONES[2]) ? 4 : on(x, FAR) ? 5 : -1);
const middle = (i: number) => {
  const r = [BANK, STONES[0], PAD, STONES[1], STONES[2], FAR][i];
  return i === 0 ? START : (r[0] + r[1]) / 2;
};

const fresh = (): World => ({ body: initialState(P, 0), x: START, vx: 0, facing: 1, walk: 0, tick: 0, pad: 0, sunk: false, safe: 0, splash: { x: 0, left: 0 }, shown: { speed: 0, left: 0 }, crossed: 0, splashes: 0, rounds: 0, again: false, held: false });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper crosses a pond on grey stepping stones and a lily pad. Before each jump she crouches while a yellow bar over her hat fills up, and the longer it fills the higher and further she jumps. Once she charges too long, sails past a stone and drops into the water.",
      de: "Eine Imkerin als Pixel Art überquert einen Teich auf grauen Trittsteinen und einem Seerosenblatt. Vor jedem Sprung geht sie in die Hocke, während ein gelber Balken über ihrem Hut volläuft, und je länger er läuft, desto höher und weiter springt sie. Einmal lädt sie zu lang, fliegt über einen Stein hinaus und fällt ins Wasser.",
    },
    caption: {
      en: "A tap takes off at 6, a full charge after 0.6 seconds at 16, and every hold in between gets a speed on the straight line between them. Holding longer than full adds nothing. The number over her hat is the speed the blueprint's code gave this jump.",
      de: "Ein Tipp springt mit 6 ab, eine volle Ladung nach 0,6 Sekunden mit 16, und jedes Halten dazwischen bekommt eine Geschwindigkeit auf der geraden Linie zwischen beiden. Länger als voll halten bringt nichts. Die Zahl über ihrem Hut ist die Geschwindigkeit, die der Code des Blueprints diesem Sprung gab.",
    },
    try: {
      en: "Tap to hop onto the near stone, hold a little longer for the far ones. Stand on the lily pad and keep charging: when it goes under, the charge is gone and no jump comes out of the water. Hold through a landing: nothing charges until you press again.",
      de: "Tipp für einen Hüpfer auf den nahen Stein, halt etwas länger für die weiten. Stell dich aufs Seerosenblatt und lade weiter: Geht es unter, ist die Ladung weg, und aus dem Wasser kommt kein Sprung. Halt durch eine Landung: Nichts lädt, bis du neu drückst.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, aim", de: "gehen, zielen" },
    { buttons: ["a"], en: "hold to charge, let go", de: "halten lädt, loslassen" },
  ],
  posterTicks: 471,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    const walking = before.grounded && !before.charging;
    let x = walking ? w.x + move * WALK * TICK : w.x + w.vx * TICK;
    x = Math.max(-1, x);
    const sunk = w.sunk || w.pad >= PAD_TICKS;
    const world = { ...w, sunk };
    const body = step(before, { pressed: input.pressed.a, held: input.held.a, cancel: false, floor: ground(world, x) ? 0 : BED }, P, TICK);
    let { vx, shown } = w;
    if (before.grounded && !body.grounded) {
      // took off: a jump flies forward at a fixed speed, a step off an edge keeps the walk
      const jumped = body.vy > 0;
      vx = jumped ? w.facing * AIR : move * WALK;
      if (jumped) shown = { speed: launchSpeed(before.charge, P), left: 60 };
    } else if (body.grounded) vx = 0;
    shown = { speed: shown.speed, left: Math.max(0, shown.left - 1) };
    const here = body.grounded ? piece(x) : -1;
    const next: World = {
      ...w,
      body,
      x,
      vx,
      facing: move !== 0 ? move : w.facing,
      walk: walking ? stepPhase(w.walk, move * WALK * TICK * UNIT) : w.walk,
      tick,
      pad: here === 2 ? w.pad + 1 : 0,
      sunk,
      safe: here >= 0 && here < 5 ? here : w.safe,
      shown,
      splash: before.y >= 0 && body.y < 0 ? { x, left: 30 } : { x: w.splash.x, left: Math.max(0, w.splash.left - 1) },
      again: false,
      held: input.held.a,
    };
    // in the water: back onto the last stone, the pad afloat again
    if (body.y < -1) return { ...next, body: initialState(P, 0), x: middle(next.safe === 2 ? 1 : next.safe), vx: 0, pad: 0, sunk: false, splashes: w.splashes + 1, again: true };
    // over the far bank and out of the picture: round again from the near bank
    if (x > 21) return { ...next, body: initialState(P, 0), x: START, vx: 0, safe: 0, crossed: w.crossed + 1, rounds: w.rounds + 1, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    const px = (u: number) => Math.round(u * UNIT);
    draw(s, sprite("tree"), px(FAR[0]) - 4, TOP - 18);
    draw(s, sprite("hive"), 228, TOP - 10);
    draw(s, sprite("bush"), 2, TOP - 5);
    const feet = Math.round(TOP - w.body.y * UNIT);
    // the keeper before the water, so the pond can swallow her
    const pose = !w.body.grounded ? "air" : w.body.charging ? "crouch" : "walk";
    keeper(s, px(w.x), feet, { phase: w.walk, facing: w.facing, pose });
    water(s, 0, TOP + 3, W, H - TOP - 3, w.tick);
    block(s, px(BANK[0]), TOP, px(BANK[1] - BANK[0]), H - TOP, "grass");
    block(s, px(FAR[0]), TOP, px(FAR[1] - FAR[0]), H - TOP, "grass");
    for (const [a, b] of STONES) {
      rect(s, px(a) + 1, TOP + 1, px(b - a) - 2, H - TOP, "n");
      rect(s, px(a), TOP, px(b - a), 3, "m");
      rect(s, px(a) + 2, TOP, px(b - a) - 6, 1, "e");
      dither(s, px(a), TOP + 4, px(b - a), H - TOP - 4, "b");
    }
    // the lily pad sinks a little lower the longer she stands on it
    if (!w.sunk) draw(s, lily, px((PAD[0] + PAD[1]) / 2) - 7, TOP - 1 + Math.floor((w.pad / PAD_TICKS) * 4));
    // the charge over her hat, orange once it is full
    if (w.body.charging) bar(s, px(w.x) - 9, feet - 32, 18, 5, w.body.charge / P.chargeTime, w.body.full ? "o" : "y");
    if (w.shown.left > 0) {
      const text = String(Math.round(w.shown.speed));
      digits(s, text, px(w.x) - Math.floor(digitsWidth(text) / 2), feet - 32, "k");
    }
    if (w.splash.left > 0) {
      const up = 30 - w.splash.left;
      for (const d of [-1, 1]) draw(s, sprite("drop"), px(w.splash.x) - 2 + d * (3 + up), TOP - 4 - Math.round(up * 0.9 - up * up * 0.03));
      rect(s, px(w.splash.x) - 6, TOP + 3, 13, 1, "w");
    }
    // crossings and splashes
    panel(s, 3, 3, 50, 13);
    draw(s, sprite("flower"), 6, 6);
    digits(s, w.crossed, 13, 7, "k");
    draw(s, sprite("drop"), 30, 6);
    digits(s, w.splashes, 37, 7, "k");
  },

  state: (w) => phase(w.body),

  restarted: (w) => w.again,

  autoplay(_tick, w) {
    if (!w.body.grounded) return [];
    const i = piece(w.x);
    if (i < 0) return [];
    if (i === 5) return ["right"];
    const plan = PLAN[i];
    // on every other crossing she charges too long at the fourth stone once, sails past the next one and splashes
    const charge = i === 3 && w.rounds % 2 === 0 && w.splashes === w.rounds / 2 ? 0.4 : plan.charge;
    if (w.body.charging) return w.body.charge < charge - 1e-6 ? ["a"] : [];
    if (Math.abs(w.x - plan.from) > 0.06) return [w.x < plan.from ? "right" : "left"];
    if (w.held) return [];
    return ["a"];
  },
};
