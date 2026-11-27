/* Grappling hook, playable: the beekeeper crosses a river by throwing a hook at two rings that hang
   from a long branch. The hook flies along the aim, catches the first ring on its way, pulls her in
   while the button is held and lets go near the ring with half the pull speed. Everything the hook
   does, and the speed it gives her each tick, is this blueprint's reference code. Her body (falling,
   landing, walking), the river and the rings are the demo's own, and so is the aim: the game aims for
   the player, at the nearest ring ahead of her, and draws a dotted line as long as the hook reaches.
   Aiming by hand in eight directions made the crossing a matter of standing on the one right spot
   (owner, 2026-11-27: "unplayable ... desktop habe ich kein Mal rüber geschafft"). */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite, turned } from "../../kit/sprites.ts";
import { H, W, block, digits, dot, draw, line, panel, rect, ring, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Point, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 10; // pixels for one unit: the hook's reach of 12 units is half the picture
const BASE = 118; // the row of height 0, the banks
const FALL = 18; // the demo's own gravity: gentle, so there is time for the second throw in the air
const WALK = 4; // units a second: the demo's own
const HAND = 1.2; // the hook leaves from her hand, this far above her boots, units
const NEAR = [-2, 6] as const;
const FAR = [17.5, 26] as const;
const BED = -3;
const START = 0.6; // from here the first ring is just out of reach
const HIVE = 22.5; // she walks into the hive here, and the next try starts on the near bank
const BRANCH = 9.6;
/** The rings, on ropes from the branch. One swing does not reach the far bank; the second ring does. */
const RINGS: Point[] = [
  { x: 11.2, y: 8 },
  { x: 17, y: 6.6 },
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
  /** Where a throw would go now, as a direction of length 1: at the ring `target`, or straight ahead. */
  aim: { x: number; y: number };
  /** The ring the game aims at, or -1. */
  target: number;
  /** The ring that carried her last, until she lands: the game does not aim at it again. */
  spent: number;
  /** Throws made since this try began, for the poster's script. */
  throws: number;
  held: boolean;
  again: boolean;
}

const floorAt = (x: number) => (x < NEAR[1] || x >= FAR[0] ? 0 : BED);

const fresh = (): World => ({ hook: initialState(P, START, HAND), x: START, y: 0, vx: 0, vy: 0, grounded: true, facing: 1, walk: 0, tick: 0, crossed: 0, splashes: 0, splash: { x: 0, left: 0 }, aim: { x: 1, y: 0 }, target: -1, spent: -1, throws: 0, held: false, again: false });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands on a riverbank under a long branch with two rings hanging from it. A dotted line from her hand shows how far the hook reaches. Her first throw from the start falls short of the first ring and the hook comes back empty. A few steps closer the hook catches the ring, the rope pulls her up to it and lets go, she throws again in the air at the second ring and lands on the far bank by the hive.",
      de: "Eine Imkerin als Pixel Art steht am Flussufer unter einem langen Ast, an dem zwei Ringe hängen. Eine gepunktete Linie von ihrer Hand zeigt, wie weit der Haken reicht. Ihr erster Wurf vom Start aus reicht nicht bis zum ersten Ring, und der Haken kommt leer zurück. Ein paar Schritte näher fängt der Haken den Ring, das Seil zieht sie hinauf und lässt los, sie wirft in der Luft noch einmal auf den zweiten Ring und landet am anderen Ufer beim Bienenstock.",
    },
    caption: {
      en: "The hook flies 40 units a second and reaches 12: the dotted line is exactly that long. Once it holds a ring it pulls her at 14, always 14 whatever her speed was, and near the ring it lets go with half of that. It has to fly back before it can be thrown again, and only a new press throws it. The game aims for you, at the ring with the arrow over it.",
      de: "Der Haken fliegt 40 Einheiten pro Sekunde und reicht 12 weit: Die gepunktete Linie ist genau so lang. Hält er einen Ring, zieht er sie mit 14, immer 14, egal wie schnell sie vorher war, und nahe am Ring lässt er mit der Hälfte davon los. Er muss erst zurückfliegen, bevor er wieder geworfen werden kann, und nur ein neuer Druck wirft ihn. Das Spiel zielt für dich, auf den Ring mit dem Pfeil darüber.",
    },
    try: {
      en: "Throw from the start: the line ends before the ring, and the hook comes back empty. Walk right until the line reaches the ring, then press and hold: the rope pulls you up. When it lets go, press again in the air for the second ring, and you land on the far bank. Or keep the button held after it lets go: nothing is thrown until you press anew.",
      de: "Wirf vom Start aus: Die Linie endet vor dem Ring, und der Haken kommt leer zurück. Geh nach rechts, bis die Linie den Ring erreicht, dann drück und halte: Das Seil zieht dich hinauf. Wenn es loslässt, drück in der Luft noch einmal für den zweiten Ring, und du landest am anderen Ufer. Oder halt den Knopf nach dem Loslassen weiter: Nichts wird geworfen, bis du neu drückst.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, turn", de: "gehen, umdrehen" },
    { buttons: ["a"], en: "throw, hold to be pulled", de: "werfen, halten zieht" },
  ],
  posterTicks: 279,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const across = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const facing = across !== 0 ? across : w.facing;
    // the aim is the game's: at the nearest ring ahead of her that did not just carry her, else straight ahead.
    // Whether the hook gets there, and what it catches on the way, is the reference's business.
    const hand = { x: w.x, y: w.y + HAND };
    let target = -1;
    let nearest = Infinity;
    RINGS.forEach((r, i) => {
      const dx = r.x - hand.x;
      const distance = Math.hypot(dx, r.y - hand.y);
      if (i !== w.spent && dx * facing > 0.3 && distance < nearest) {
        nearest = distance;
        target = i;
      }
    });
    const aim = target >= 0 ? { x: (RINGS[target].x - hand.x) / nearest, y: (RINGS[target].y - hand.y) / nearest } : { x: facing, y: 0 };
    // The ring that just carried her is not offered to the hook until she lands. Right after letting go she is
    // still inside its catch radius, and the reference would catch it again at once and push her at it once more:
    // with a fixed list of rings a player who presses early hangs at the first ring (see docs/TODO.md). Which
    // places can be caught is the game's to say, so the demo says it here.
    const anchors = RINGS.filter((_, i) => i !== w.spent);
    const hook = step(w.hook, { x: hand.x, y: hand.y, aimX: aim.x, aimY: aim.y, hold: input.held.a, blocked: false, anchors }, P, TICK);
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
      facing,
      walk: grounded ? stepPhase(w.walk, vx * TICK * UNIT) : w.walk,
      tick,
      splash: w.y >= 0 && y < 0 && floorAt(x) < 0 ? { x, left: 30 } : { x: w.splash.x, left: Math.max(0, w.splash.left - 1) },
      aim,
      target,
      // the ring whose pull just ended is spent until she stands on the ground again
      spent: grounded ? -1 : phase(w.hook) === "pulling" && phase(hook) !== "pulling" ? RINGS.findIndex((r) => r.x === w.hook.anchorX && r.y === w.hook.anchorY) : w.spent,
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
    // the rings, and their ropes from the branch
    RINGS.forEach((r, i) => {
      rect(s, px(r.x), row(BRANCH) + 4, 1, row(r.y) - row(BRANCH) - 7, "g");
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
    // where a throw would go, and how far: a dotted line from her hand as long as the hook reaches, which is the
    // blueprint's number. If its end does not get to the ring, the throw will not either.
    if (mode === "ready") {
      const reach = P.maxRange * UNIT;
      for (let d = 8; d < reach; d += 5) dot(s, hand.x + w.aim.x * d, hand.y - 6 - w.aim.y * d, "n");
      rect(s, Math.round(hand.x + w.aim.x * reach) - 1, Math.round(hand.y - 6 - w.aim.y * reach) - 1, 3, 3, "k");
      // the ring the game aims at: an arrow over it, bobbing
      if (w.target >= 0) draw(s, turned(sprite("arrow"), 2), px(RINGS[w.target].x) - 2, row(RINGS[w.target].y) - 12 - (Math.floor(w.tick / 15) % 2));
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
    if (mode === "flying" || mode === "pulling") return ["a"];
    if (mode === "retracting") return [];
    // ready from here on. At the start: a throw at the first ring, which is out of reach from here
    if (w.throws === 0) return w.tick % 40 === 39 ? ["a"] : [];
    // a few steps closer the line reaches the ring: throw, and hold to be pulled
    if (w.grounded && w.x < 4) return ["right"];
    if (w.grounded && w.x < NEAR[1]) return w.held ? [] : ["a"];
    // in the air after the first ring let go: a new press for the second
    if (!w.grounded && w.spent === 0) return w.held ? [] : ["a"];
    return w.grounded && w.x >= FAR[0] ? ["right"] : [];
  },
};
