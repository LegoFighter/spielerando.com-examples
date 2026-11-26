/* Projectiles, playable: the beekeeper with a sling at the left of a meadow, three wasps hovering at
   different heights and distances. Where the pebble flies, which wasp it touches first, and whether
   it ends on a wasp, on the ground or with its time used up in the air are this blueprint's
   reference code, one projectile at a time. The aiming, the wasps, the trail of dots and the
   reloading after each shot are the demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, disc, dither, dot, draw, panel, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, type Target, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const SCALE = 6.2; // pixels for one of the blueprint's units, so that a shot's whole 2 seconds fit on the stage
const LEFT = 16; // where x = 0 is, in pixels
const GROUND = 124; // the row of y = 0
const HAND = { x: 0.4, y: 1.6 }; // where the pebble leaves her hand, in units
const MAX_AIM = 60; // degrees: steeper shots would leave the top of the stage
const RELOAD = 50; // ticks an ended shot stays to be seen before the next pebble is in the sling
const BACK = 240; // ticks until a wasp that was hit flies back
const WASPS = [
  { x: 11, y: 4.5 },
  { x: 19, y: 8 },
  { x: 25, y: 3 },
];
const WASP_R = 0.8; // a wasp's size as a circle, in units

interface World {
  shot: State;
  /** The aim in whole degrees above level. */
  aim: number;
  tick: number;
  /** For each wasp, the tick it was hit, or -1. */
  hitAt: number[];
  /** Where the pebble was, every few ticks of this shot, in units. */
  trail: number[][];
  /** Ticks since the shot ended, or -1 while it is in the sling or in the air. */
  ended: number;
  tally: { spent: number; landed: number; fizzled: number };
  fresh: boolean;
  held: boolean;
  /** Ticks the aim has stayed where it is. */
  steady: number;
}

const px = (x: number) => LEFT + x * SCALE;
const py = (y: number) => GROUND - y * SCALE;
const bob = (i: number, tick: number) => Math.sin(tick / 22 + i * 2) * 0.35;

function targetsAt(hitAt: number[], tick: number): Target[] {
  return WASPS.flatMap((w, i) => (hitAt[i] >= 0 ? [] : [{ id: i, x: w.x, y: w.y + bob(i, tick), r: WASP_R }]));
}

const fresh = (w: World | null): World => ({
  shot: initialState(HAND),
  aim: w ? w.aim : 10,
  tick: w ? w.tick : 0,
  hitAt: w ? w.hitAt : [-1, -1, -1],
  trail: [],
  ended: -1,
  tally: w ? w.tally : { spent: 0, landed: 0, fizzled: 0 },
  fresh: w !== null,
  held: false,
  steady: 0,
});

/** The aims of the poster's shots, in turn: into the high wasp, too steep, too flat. */
const SHOTS = [34, 54, 10];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper at the left of a meadow flings pebbles with a sling at three hovering wasps. Each pebble leaves a trail of dots along its arc and has a small bar over it that runs down. One knocks a wasp out of the air, one flown too steep is gone in a puff when its bar is empty, and one flown too flat drops onto the grass.",
      de: "Eine Imkerin als Pixel Art steht links auf einer Wiese und schleudert Kiesel nach drei schwebenden Wespen. Jeder Kiesel zieht eine Spur aus Punkten entlang seines Bogens und trägt einen kleinen Balken, der abläuft. Einer holt eine Wespe aus der Luft, einer, zu steil geworfen, vergeht in einem Wölkchen, wenn sein Balken leer ist, und einer, zu flach geworfen, fällt ins Gras.",
    },
    caption: {
      en: "Each pebble leaves at 20 units a second, drops in an arc with a gravity of 10, and ends in one of three ways, counted at the top: on the first wasp it touches, on the ground, or in the air after 2 seconds. Hits are looked for along the whole path of each frame and the arc is worked out exactly, so a slow screen throws the same shot.",
      de: "Jeder Kiesel fliegt mit 20 Einheiten pro Sekunde los, fällt im Bogen mit einer Schwerkraft von 10 und endet auf eine von drei Arten, oben gezählt: an der ersten Wespe, die er berührt, am Boden oder nach 2 Sekunden in der Luft. Treffer werden auf dem ganzen Weg jedes Bildes gesucht und der Bogen genau berechnet, also wirft ein langsamer Bildschirm denselben Wurf.",
    },
    try: {
      en: "Aim at the near wasp: the pebble stops at the first wasp it touches and flies no further. Aim steep: the pebble climbs, and when its bar is empty it is gone in a puff before it comes down. Press the sling again while a pebble flies: nothing, there is one pebble at a time.",
      de: "Ziel auf die nahe Wespe: Der Kiesel bleibt an der ersten Wespe hängen, die er berührt, und fliegt nicht weiter. Ziel steil: Der Kiesel steigt, und wenn sein Balken leer ist, vergeht er in einem Wölkchen, bevor er herunterkommt. Drück noch einmal, während ein Kiesel fliegt: nichts, es gibt immer nur einen Kiesel.",
    },
  },
  controls: [
    { buttons: ["up", "down"], en: "aim higher, lower", de: "höher, tiefer zielen" },
    { buttons: ["a"], en: "fling", de: "schleudern" },
  ],
  posterTicks: 537,

  start: () => fresh(null),

  step(w, input) {
    const tick = w.tick + 1;
    const aim = Math.max(0, Math.min(MAX_AIM, w.aim + (input.held.up ? 1 : 0) - (input.held.down ? 1 : 0)));
    // wasps that were hit come back after a while
    const hitAt = w.hitAt.map((at) => (at >= 0 && tick - at >= BACK ? -1 : at));
    const steady = aim === w.aim ? w.steady + 1 : 0;
    if (w.ended >= RELOAD) return { ...fresh({ ...w, tick, aim, hitAt }), held: input.held.a };
    const before = phase(w.shot);
    const fire = input.pressed.a ? (aim * Math.PI) / 180 : null;
    const shot = step(w.shot, { fire, targets: targetsAt(hitAt, tick) }, P, TICK);
    const now = phase(shot);
    let { trail, ended, tally } = w;
    if (now === "flying" && tick % 2 === 0) trail = [...trail, [shot.x, shot.y]];
    if (before === "flying" && now !== "flying") {
      ended = 0;
      if (now === "spent" || now === "landed" || now === "fizzled") tally = { ...tally, [now]: tally[now] + 1 };
      trail = [...trail, [shot.x, shot.y]];
      for (const id of shot.lastHits) hitAt[id] = tick;
    } else if (ended >= 0) ended++;
    return { shot, aim, tick, hitAt, trail, ended, tally, fresh: false, held: input.held.a, steady };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 50);
    draw(s, sprite("tree"), 206, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("hive"), 34, GROUND - 10);

    const now = phase(w.shot);
    // the aim, from her hand
    const a = (w.aim * Math.PI) / 180;
    const hx = px(HAND.x);
    const hy = py(HAND.y);
    if (now === "ready") for (let r = 5; r < 22; r += 3) dot(s, hx + Math.cos(a) * r, hy - Math.sin(a) * r, "k");
    keeper(s, px(0), GROUND, { pose: "stand", facing: 1, arm: now === "ready" ? Math.PI / 2 + a : w.held ? 2.4 : 1.2 });

    // the wasps, and the ones that were hit tumbling down
    WASPS.forEach((wasp, i) => {
      const at = w.hitAt[i];
      if (at < 0) {
        draw(s, sprite("wasp", Math.floor(w.tick / 4) + i), px(wasp.x) - 5, py(wasp.y + bob(i, w.tick)) - 3, { flip: true });
        return;
      }
      const since = w.tick - at;
      if (since < 40) draw(s, sprite("wasp", 0), px(wasp.x) - 5 + since / 4, py(wasp.y) - 3 + since * since * 0.05, { flip: since % 8 < 4 });
      else if (since > BACK - 40) draw(s, sprite("wasp", Math.floor(w.tick / 4)), W + 4 - ((W + 4 - px(wasp.x)) * (since - (BACK - 40))) / 40, py(wasp.y) - 3, { flip: true });
    });

    // the trail of this shot, and the pebble
    for (const [x, y] of w.trail) dot(s, px(x), py(y), "o");
    if (now === "ready") disc(s, hx + 2, hy - 1, 1.5, "n");
    else if (now === "flying") {
      disc(s, px(w.shot.x), py(w.shot.y), 2, "k");
      disc(s, px(w.shot.x), py(w.shot.y), 1, "m");
      // the time it still has in the air
      bar(s, px(w.shot.x) - 6, py(w.shot.y) - 8, 12, 3, 1 - w.shot.age / P.lifetime, "o");
    } else if (now === "spent") {
      draw(s, sprite("star"), px(w.shot.x) - 3, py(w.shot.y) - 3);
    } else if (now === "landed") {
      disc(s, px(w.shot.x), GROUND - 2, 1.5, "n");
      if (w.ended < 14) draw(s, sprite("puff", w.ended < 7 ? 0 : 1), px(w.shot.x) - 3, GROUND - 6);
    } else if (now === "fizzled") {
      if (w.ended < 10) draw(s, sprite("puff", 0), px(w.shot.x) - 3, py(w.shot.y) - 2);
      else if (w.ended < 24) draw(s, sprite("puff", 1), px(w.shot.x) - 3, py(w.shot.y) - 2);
      else if (w.ended < 32) dither(s, px(w.shot.x) - 2, py(w.shot.y) - 1, 4, 3, "e", true);
    }

    // the three ways a shot ends, counted
    panel(s, 3, 3, 82, 13);
    draw(s, sprite("star"), 6, 6);
    digits(s, w.tally.spent, 15, 7, "k");
    disc(s, 34, 9, 2, "n");
    dither(s, 30, 12, 9, 1, "t");
    digits(s, w.tally.landed, 41, 7, "k");
    draw(s, sprite("puff", 0), 58, 7);
    digits(s, w.tally.fizzled, 67, 7, "k");
  },

  state: (w) => phase(w.shot),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const now = phase(w.shot);
    if (now !== "ready") return [];
    const shots = w.tally.spent + w.tally.landed + w.tally.fizzled;
    const want = SHOTS[shots % SHOTS.length];
    if (w.aim < want) return ["up"];
    if (w.aim > want) return ["down"];
    // a moment with the aim held still, then the throw
    return w.steady >= 16 && !w.held ? (["a"] as Button[]) : [];
  },
};
