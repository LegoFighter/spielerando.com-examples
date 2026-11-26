/* Grappling hook, playable: the beekeeper crosses a river by throwing a hook at rings that hang from
   a long branch. The hook flies along the aim, catches the first ring on its way, pulls her in while
   the button is held and lets go near the ring with half the pull speed. Everything the hook does,
   and the speed it gives her each tick, is this blueprint's reference code. Her body (falling,
   landing, walking), the river and the rings are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, dot, draw, line, panel, rect, ring, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Point, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 10; // pixels for one unit: the hook's reach of 12 units is half the picture
const BASE = 118; // the row of height 0, the banks
const FALL = 32; // the demo's own gravity
const WALK = 4; // units a second: the demo's own
const HAND = 1.2; // the hook leaves from her hand, this far above her boots, units
const NEAR = [-2, 6] as const;
const FAR = [17.5, 26] as const;
const BED = -3;
const START = 1.5;
const HIVE = 22.5; // she walks into the hive here, and the next try starts on the near bank
const BRANCH = 9.6;
/** The rings: two on ropes from the branch, one on a post in the river. */
const RINGS: Point[] = [
  { x: 10, y: 7.5 },
  { x: 15, y: 6.95 },
  { x: 14.5, y: HAND },
];

interface World {
  hook: State;
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  facing: number;
  walk: number;
  tick: number;
  crossed: number;
  splashes: number;
  splash: { x: number; left: number };
  /** Where a throw would go now, from the arrows, as a direction. */
  aim: { x: number; y: number };
  /** Throws made since this try began, for the poster's script. */
  throws: number;
  held: boolean;
  again: boolean;
}

const floorAt = (x: number) => (x < NEAR[1] || x >= FAR[0] ? 0 : BED);

const fresh = (): World => ({ hook: initialState(P, START, HAND), x: START, y: 0, vx: 0, vy: 0, grounded: true, facing: 1, walk: 0, tick: 0, crossed: 0, splashes: 0, splash: { x: 0, left: 0 }, aim: { x: 1, y: 0 }, throws: 0, held: false, again: false });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands on a riverbank under a long branch with rings hanging from it. Her first throw at a ring on a post is too far and the hook comes back empty. Then she throws up at a ring on the branch, is pulled to it on the rope, lets go near it and flies on, throws again at the next ring and lands on the far bank.",
      de: "Eine Imkerin als Pixel Art steht am Flussufer unter einem langen Ast, an dem Ringe hängen. Ihr erster Wurf auf einen Ring an einem Pfosten ist zu weit, und der Haken kommt leer zurück. Dann wirft sie nach oben auf einen Ring am Ast, wird am Seil hingezogen, lässt nahe am Ring los und fliegt weiter, wirft noch einmal auf den nächsten Ring und landet am anderen Ufer.",
    },
    caption: {
      en: "The hook flies 40 units a second and reaches 12. Once it holds a ring it pulls her at 14, always 14 whatever her speed was, and near the ring it lets go with half of that. It has to fly back before it can be thrown again, and only a new press throws it.",
      de: "Der Haken fliegt 40 Einheiten pro Sekunde und reicht 12 weit. Hält er einen Ring, zieht er sie mit 14, immer 14, egal wie schnell sie vorher war, und nahe am Ring lässt er mit der Hälfte davon los. Er muss erst zurückfliegen, bevor er wieder geworfen werden kann, und nur ein neuer Druck wirft ihn.",
    },
    try: {
      en: "Stand at the start and throw right at the ring on the post: too far, and the hook comes back. Walk a few steps closer and throw up and right until the hook catches a ring: the rope pulls you up to it. Keep holding the button after it lets go: nothing is thrown until you press again.",
      de: "Stell dich an den Anfang und wirf nach rechts auf den Ring am Pfosten: zu weit, und der Haken kommt zurück. Geh ein paar Schritte näher und wirf nach rechts oben, bis der Haken einen Ring fängt: Das Seil zieht dich hinauf. Halt den Knopf nach dem Loslassen weiter: Nichts wird geworfen, bis du neu drückst.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, aim", de: "gehen, zielen" },
    { buttons: ["up", "down"], en: "aim up or down", de: "nach oben, unten zielen" },
    { buttons: ["a"], en: "throw, hold to pull", de: "werfen, halten zieht" },
  ],
  posterTicks: 279,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const across = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const upDown = (input.held.up ? 1 : 0) - (input.held.down ? 1 : 0);
    // the aim: the arrows, or straight ahead if none are held
    const aimX = across !== 0 || upDown !== 0 ? across : w.facing;
    const hook = step(w.hook, { x: w.x, y: w.y + HAND, aimX, aimY: upDown, hold: input.held.a, blocked: false, anchors: RINGS }, P, TICK);
    let { vx, vy, grounded } = w;
    if (hook.drive) {
      // the hook sets her speed; it never adds to it
      vx = hook.vx;
      vy = hook.vy;
      grounded = false;
    } else if (grounded) {
      vx = across * WALK;
      vy = 0;
    } else vy -= FALL * TICK;
    let x = w.x + vx * TICK;
    let y = w.y + vy * TICK;
    // the far bank's side is a wall from the river
    if (floorAt(x) > y + 1e-6 && floorAt(w.x) < floorAt(x)) {
      x = w.x;
      vx = 0;
    }
    x = Math.max(0.4, x);
    const floor = floorAt(x);
    if (!hook.drive && vy <= 0 && y <= floor) {
      y = floor;
      vy = 0;
      grounded = true;
    } else if (y > floor) grounded = false;
    const next: World = {
      ...w,
      hook,
      x,
      y,
      vx,
      vy,
      grounded,
      facing: across !== 0 ? across : w.facing,
      walk: grounded ? stepPhase(w.walk, vx * TICK * UNIT) : w.walk,
      tick,
      splash: w.y >= 0 && y < 0 && floorAt(x) < 0 ? { x, left: 30 } : { x: w.splash.x, left: Math.max(0, w.splash.left - 1) },
      aim: { x: aimX, y: upDown },
      throws: w.throws + (phase(w.hook) === "ready" && phase(hook) === "flying" ? 1 : 0),
      held: input.held.a,
      again: false,
    };
    // into the river, or off past the far bank: back to the start
    if (y < -1.2) return { ...fresh(), tick, crossed: w.crossed, splashes: w.splashes + 1, again: true };
    if (x > HIVE) return { ...fresh(), tick, crossed: w.crossed + 1, splashes: w.splashes, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    const px = (u: number) => Math.round(u * UNIT);
    const row = (h: number) => Math.round(BASE - h * UNIT);
    // a big old tree on the far bank whose leafy crown reaches out over the river
    rect(s, px(20.5), row(BRANCH), 9, row(0) - row(BRANCH), "t");
    rect(s, px(20.5) + 2, row(BRANCH) + 6, 1, row(0) - row(BRANCH) - 6, "h");
    rect(s, px(20.5) - 3, row(0) - 3, 15, 3, "t");
    rect(s, px(9), row(BRANCH) + 1, px(21 - 9), 3, "t");
    for (let i = 0; i < 18; i++) {
      const bx = px(8.2) + i * 9 + (i % 3) * 2;
      draw(s, sprite("bush"), bx, row(BRANCH) - 6 - (i % 2) * 3);
      if (i % 2 === 0) draw(s, sprite("bush"), bx + 3, row(BRANCH) - 1);
    }
    draw(s, sprite("hive"), px(HIVE) - 7, row(0) - 10);
    water(s, px(NEAR[1]), row(0) + 3, px(FAR[0] - NEAR[1]), H - row(0) - 3, w.tick);
    block(s, px(NEAR[0]), row(0), px(NEAR[1] - NEAR[0]), H - row(0), "grass");
    block(s, px(FAR[0]), row(0), W - px(FAR[0]), H - row(0), "grass", px(FAR[0]));
    // the post in the river
    rect(s, px(RINGS[2].x) - 1, row(RINGS[2].y) + 3, 3, row(0) - row(RINGS[2].y) + 6, "t");
    // the rings, and their ropes from the branch
    RINGS.forEach((r, i) => {
      if (i < 2) rect(s, px(r.x), row(BRANCH) + 4, 1, row(r.y) - row(BRANCH) - 7, "g");
      const held = phase(w.hook) === "pulling" && w.hook.anchorX === r.x && w.hook.anchorY === r.y;
      ring(s, px(r.x), row(r.y), 3, held ? "o" : "m");
      dot(s, px(r.x) - 2, row(r.y) - 1, "e");
    });
    if (w.splash.left > 0) {
      const up = 30 - w.splash.left;
      for (const d of [-1, 1]) draw(s, sprite("drop"), px(w.splash.x) - 2 + d * (3 + up), row(0) - 2 - Math.round(up * 0.8 - up * up * 0.025));
    }
    const mode = phase(w.hook);
    const feet = row(w.y);
    const hand = { x: px(w.x), y: row(w.y + HAND) };
    const aiming = mode !== "ready";
    keeper(s, px(w.x), feet, { phase: w.walk, facing: w.facing, pose: w.grounded ? "walk" : "air", arm: aiming ? Math.PI * 0.75 : undefined });
    // where a throw would go: three dots from her hand
    if (mode === "ready") {
      const len = Math.hypot(w.aim.x, w.aim.y) || 1;
      for (let k = 1; k <= 3; k++) dot(s, hand.x + (w.aim.x / len) * (4 + k * 3), hand.y - 6 - (w.aim.y / len) * (4 + k * 3), "k");
    }
    // the rope and the hook's tip
    if (mode !== "ready") {
      const tip = { x: Math.round(w.hook.tipX * UNIT), y: Math.round(BASE - w.hook.tipY * UNIT) };
      if (mode === "pulling") line(s, hand.x, hand.y - 6, tip.x, tip.y, "h");
      else {
        const steps = Math.max(1, Math.round(Math.hypot(tip.x - hand.x, tip.y - hand.y + 6) / 3));
        for (let k = 0; k <= steps; k++) dot(s, hand.x + ((tip.x - hand.x) * k) / steps, hand.y - 6 + ((tip.y - hand.y + 6) * k) / steps, "t");
      }
      rect(s, tip.x - 1, tip.y - 1, 3, 3, "k");
      dot(s, tip.x, tip.y, "e");
    }

    // crossings and splashes
    panel(s, 3, 3, 50, 13);
    draw(s, sprite("hive"), 5, 5);
    digits(s, w.crossed, 21, 7, "k");
    draw(s, sprite("drop"), 32, 6);
    digits(s, w.splashes, 39, 7, "k");
  },

  state: (w) => phase(w.hook),

  restarted: (w) => w.again,

  autoplay(_tick, w) {
    const mode = phase(w.hook);
    const x = w.x;
    if (mode === "flying" || mode === "pulling") return ["a"];
    if (mode === "retracting") return [];
    // ready from here on. At the start: a throw at the ring on the post, which is out of reach from here
    if (w.throws === 0) return w.tick % 30 === 29 ? ["a"] : [];
    // walk to the spot under the first ring, throw up and right, hold to be pulled
    if (w.grounded && x < 3.7) return ["right"];
    if (w.grounded && x < NEAR[1]) return w.held ? [] : ["up", "right", "a"];
    // in the air, once past the first ring: a new throw straight at the second
    if (!w.grounded && x > RINGS[0].x + 0.8 && x < RINGS[1].x - 1) return w.held ? [] : ["right", "a"];
    return w.grounded && x >= FAR[0] ? ["right"] : [];
  },
};
