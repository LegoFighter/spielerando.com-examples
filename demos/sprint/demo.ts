/* Sprint, playable: a meadow with a stream across it that a walking jump cannot clear, and a fence
   at the far end. How fast she goes, how the speed builds up and fades, when the sprint starts and
   ends, and that a wall stops her dead are this blueprint's reference code. The jump, the stream,
   the fence and the breath that runs out are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, keycap, panel, rect, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, sprintSpeed, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 12; // pixels for one of the blueprint's units
const GROUND = 108; // the row the ground's top is on
const STREAM = { from: 9.2, to: 12.4 }; // too wide for a jump at walking speed, wide enough for one at sprint speed
const LEFT_WALL = 1.2; // the hive's box
const FENCE = 19; // the fence: a wall
const HALF = 0.4; // half her width, units
const JUMP = 7; // units/s up, the demo's own jump: 0.58 s in the air
const GRAVITY = 24; // units/s², the demo's own
const DRAIN = 0.6; // breath used a second of sprinting on the ground: the demo's own, so the button is not free
const REFILL = 0.5; // breath back a second otherwise
const START = 2.4;
const LOOP = 510;

interface World {
  body: State;
  /** Height of her boots over the ground, units, and her speed up or down: the demo's own jump. */
  y: number;
  vy: number;
  /** Breath for sprinting, 0 to 1. Empty, she is tired until it is back to 0.4. */
  breath: number;
  tired: boolean;
  facing: number;
  phase: number;
  tick: number;
  /** She has run into the fence on this round: the autoplay heads home. */
  home: boolean;
  /** Ticks she has stood at the fence. */
  rest: number;
  keys: { b: boolean; a: boolean; dir: number };
  /** True on the tick she was put back on the bank after falling into the stream. */
  fresh: boolean;
}

const overStream = (x: number) => x > STREAM.from && x < STREAM.to;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands by a hive, holds the sprint button without moving and stays put, then walks and breaks into a sprint, dust behind her. A bar at the top climbs from the walking mark to the sprint mark. She jumps a stream at full speed, slows back to a walk, and sprints into a fence, where she stops dead.",
      de: "Eine Imkerin als Pixel Art steht neben einem Bienenstock, hält die Sprinttaste, ohne sich zu bewegen, und bleibt stehen, dann geht sie los und fällt in einen Sprint, Staub hinter sich. Ein Balken oben steigt von der Gehmarke zur Sprintmarke. Sie springt mit voller Geschwindigkeit über einen Bach, wird wieder langsamer und sprintet gegen einen Zaun, an dem sie sofort stehen bleibt.",
    },
    caption: {
      en: "Walking is 4 units a second, sprinting 1.75 times that, 7. The bar at the top shows her speed: it climbs and falls by set steps, never in one jump. Only a sprint carries her over the stream, and in the air her speed stays what it was at take-off.",
      de: "Gehen sind 4 Einheiten pro Sekunde, Sprinten das 1,75-Fache, also 7. Der Balken oben zeigt ihr Tempo: Er steigt und fällt in festen Schritten, nie mit einem Satz. Nur ein Sprint trägt sie über den Bach, und in der Luft bleibt ihr Tempo, was es beim Absprung war.",
    },
    try: {
      en: "Hold sprint while standing still: nothing happens. Hold it while walking: the bar climbs to the second mark. Let go: it sinks back to the first, not at once. Sprint until your breath is gone: the sprint ends by itself. Run into the fence: the bar drops to zero.",
      de: "Halt Sprinten gedrückt, während du stehst: Nichts passiert. Halt es beim Gehen: Der Balken steigt zur zweiten Marke. Lass los: Er sinkt zurück zur ersten, nicht auf einmal. Sprinte, bis die Puste weg ist: Der Sprint endet von selbst. Lauf gegen den Zaun: Der Balken fällt auf null.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "sprint (hold)", de: "sprinten (halten)" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: LOOP,

  start: () => ({ body: initialState(P, START), y: 0, vy: 0, breath: 1, tired: false, facing: 1, phase: 0, tick: 0, home: false, rest: 0, keys: { b: false, a: false, dir: 0 }, fresh: false }),

  step(w, input) {
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const grounded = w.y === 0 && w.vy === 0 && !overStream(w.body.x);
    const ahead = w.body.x + w.body.vx * TICK;
    const blocked = grounded && ((dir > 0 && ahead + HALF >= FENCE) || (dir < 0 && ahead - HALF <= LEFT_WALL));
    let body = step(w.body, { dir, sprintHeld: input.held.b, canSprint: !w.tired, grounded, blocked }, P, TICK);
    body = { ...body, x: Math.max(LEFT_WALL + HALF, Math.min(FENCE - HALF, body.x)) };
    // the jump and the fall are the demo's own; the speed along the ground stays the reference's
    let { y, vy } = w;
    if (grounded && input.pressed.a) vy = JUMP;
    if (!grounded || vy > 0) {
      vy -= GRAVITY * TICK;
      y += vy * TICK;
      if (y <= 0 && !overStream(body.x) && w.y >= 0) {
        y = 0;
        vy = 0;
      }
    }
    // breath goes while she sprints on the ground and comes back while she does not; in the air it holds
    const use = !grounded ? 0 : phase(body) === "sprint" ? -DRAIN : REFILL;
    const breath = Math.max(0, Math.min(1, w.breath + use * TICK));
    const tired = w.tired ? breath < 0.4 : breath <= 0;
    let fresh = false;
    // in the stream: back onto the bank she jumped from, standing
    if (y < -1.2) {
      const bank = w.facing > 0 ? STREAM.from - 1 : STREAM.to + 1;
      body = initialState(P, bank);
      y = 0;
      vy = 0;
      fresh = true;
    }
    // the autoplay's round: out to the fence, then home; a new round starts with the loop
    const home = (w.tick + 1) % LOOP !== 0 && (w.home || (blocked && dir > 0));
    return {
      body,
      y,
      vy,
      breath,
      tired,
      facing: dir !== 0 && grounded ? dir : w.facing,
      phase: y === 0 ? stepPhase(w.phase, body.vx * TICK * UNIT) : w.phase,
      tick: w.tick + 1,
      home,
      rest: blocked || (w.rest > 0 && phase(body) === "still") ? w.rest + 1 : 0,
      keys: { b: input.held.b, a: input.held.a, dir },
      fresh,
    };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    const px = (x: number) => Math.round(x * UNIT);
    block(s, 0, GROUND, px(STREAM.from), H - GROUND, "grass");
    block(s, px(STREAM.to), GROUND, W - px(STREAM.to), H - GROUND, "grass", px(STREAM.to));
    water(s, px(STREAM.from), GROUND + 5, px(STREAM.to) - px(STREAM.from), H - GROUND - 5, w.tick);
    draw(s, sprite("hive"), px(LEFT_WALL) - 14, GROUND - 10);
    draw(s, sprite("tree"), 160, GROUND - 18);
    draw(s, sprite("flower"), 60, GROUND - 7);
    // the fence
    for (let i = 0; i < 3; i++) rect(s, px(FENCE) + i * 6, GROUND - 14, 3, 14, "t");
    rect(s, px(FENCE), GROUND - 11, 16, 2, "h");
    rect(s, px(FENCE), GROUND - 5, 16, 2, "h");

    const now = phase(w.body);
    const x = px(w.body.x);
    const feet = GROUND - Math.round(w.y * UNIT);
    const moving = Math.abs(w.body.vx) > 0;
    keeper(s, x, feet, { phase: w.phase, facing: w.facing, pose: w.y !== 0 ? "air" : moving ? "walk" : "stand" });
    // dust behind her while she sprints on the ground
    if (now === "sprint" && w.y === 0 && moving) draw(s, sprite("puff", Math.floor(w.tick / 6)), x - Math.sign(w.body.vx) * 10 - 3, GROUND - 5);

    // her speed: a bar with a mark at walking speed and one at sprint speed
    panel(s, 3, 3, 120, 15);
    const full = 100;
    const top = sprintSpeed(P) + 1;
    bar(s, 6, 6, full, 9, Math.abs(w.body.vx) / top, now === "sprint" ? "o" : now === "slowing" ? "y" : "b");
    for (const mark of [P.walkSpeed, sprintSpeed(P)]) rect(s, 6 + Math.round((full - 2) * (mark / top)) + 1, 4, 1, 13, "k");
    digits(s, Math.abs(w.body.vx).toFixed(1), 108, 8, "k");
    // her breath
    panel(s, 127, 3, 40, 15);
    draw(s, sprite("bolt"), 131, 7);
    bar(s, 139, 8, 25, 5, w.breath, w.tired ? "r" : "l");
    keycap(s, W - 12, 5, w.keys.b);
  },

  state: (w) => phase(w.body),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const t = w.tick % LOOP;
    const x = w.body.x;
    const now = phase(w.body);
    const inAir = w.y !== 0 || w.vy !== 0;
    if (t < 20) return [];
    // the button alone: nothing
    if (t < 60) return ["b"];
    if (!w.home) {
      if (inAir) return ["right", "b"];
      if (x < 5) return ["right"];
      // jump right at the stream's edge, at full speed
      if (x > STREAM.from - 0.7 && x < STREAM.from) return w.keys.a ? ["right", "b"] : ["right", "b", "a"];
      // over the stream: let go and slow to a walk, then sprint into the fence
      if (x > STREAM.to && x < 15.5) return ["right"];
      return ["right", "b"];
    }
    // at the fence a moment, then home: sprint, jump the stream, let go and come to a stop by the hive
    if (w.rest > 0 && w.rest < 25) return [];
    if (inAir) return ["left", "b"];
    if (x > STREAM.to && x < STREAM.to + 0.7) return w.keys.a ? ["left", "b"] : ["left", "b", "a"];
    if (x > STREAM.to) return ["left", "b"];
    // over the stream: keep sprinting until her breath is gone, then walk home and stop
    if (!w.tired && now === "sprint") return ["left", "b"];
    if (x > START + 0.6) return ["left"];
    return [];
  },
};
