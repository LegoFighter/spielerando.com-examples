/* Jump buffering, playable: the beekeeper runs and hops over a bramble patch from one narrow tree
   stump to the next. Each hop has to start the moment she lands, so she presses a little before her
   boots touch the stump, and the press is kept until it can fire. How long a press is kept, the extra
   moment after an edge and how high a kept jump goes are this blueprint's reference code. The run,
   the stumps and the brambles are the demo's own. The diagram's states are read the way the
   blueprint's own proof reads them (proof/JumpStack.tla, "Phase"). */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, keycap, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 10; // pixels for one unit
const BASE = 122; // the row of height 0, the floor of the bramble patch
const RUN = 5; // units a second: the demo's own
const TOP = 1.5; // how high the banks and the stumps stand above the brambles
const BANK = [-2, 3] as const;
const FAR = [21.2, 27] as const;
const STUMPS = [6.65, 10.5, 14.35, 18.2]; // their middles; a hop at this run carries her from one to the next
const STUMP = 0.8; // half a stump's width
const START = 1;
const AROUND = 24.5;

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** Ticks left to show a kept press that ran out unused. */
  lost: number;
  crossed: number;
  falls: number;
  rounds: number;
  held: boolean;
  again: boolean;
}

const floorAt = (x: number) => {
  if ((x >= BANK[0] && x < BANK[1]) || x >= FAR[0]) return TOP;
  return STUMPS.some((c) => Math.abs(x - c) <= STUMP) ? TOP : 0;
};

/** The state of the blueprint's diagram, read as its proof reads it. */
function stateOf(b: State): string {
  if (b.grounded) return "ground";
  if (b.vy > 0) return "rising";
  if (b.bufferLeft > 0) return "kept";
  return b.coyoteLeft > 0 ? "grace" : "falling";
}

const begin = (): State => initialState(P, TOP);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper runs and hops across a bramble patch from one narrow tree stump to the next. Just before each landing a small blue bar appears over her hat and runs down: her press is kept, and she springs off again the moment her boots touch the stump. In one round she presses too early, the bar runs out before she lands, she runs off the stump and falls into the brambles.",
      de: "Eine Imkerin als Pixel Art rennt und hüpft über ein Brombeergestrüpp von einem schmalen Baumstumpf zum nächsten. Kurz vor jeder Landung erscheint ein kleiner blauer Balken über ihrem Hut und läuft ab: Ihr Druck wird gemerkt, und sie springt in dem Moment wieder ab, in dem ihre Stiefel den Stumpf berühren. In einer Runde drückt sie zu früh, der Balken ist leer, bevor sie landet, sie rennt über den Stumpf hinaus und fällt ins Gestrüpp.",
    },
    caption: {
      en: "A press in the air is kept for 0.12 seconds and fires on the first tick she can jump. Pressed earlier it is forgotten. Off an edge she still has 0.09 seconds to jump, and a kept press that is let go before take-off gives only a small hop.",
      de: "Ein Druck in der Luft wird 0,12 Sekunden gemerkt und feuert im ersten Moment, in dem sie springen kann. Früher gedrückt wird er vergessen. Über eine Kante hinaus hat sie noch 0,09 Sekunden zum Springen, und ein gemerkter Druck, der vor dem Absprung losgelassen wird, gibt nur einen kleinen Hüpfer.",
    },
    try: {
      en: "Run right and press jump just before each landing, holding it: she hops on without a stop. Press while she is still high up: the blue bar runs out, the red cross shows the press was dropped, and she runs off the stump. Tap instead of holding: the kept jump is only a small hop.",
      de: "Renn nach rechts und drück Springen kurz vor jeder Landung und halt es: Sie hüpft ohne Halt weiter. Drück, solange sie noch hoch oben ist: Der blaue Balken läuft ab, das rote Kreuz zeigt, dass der Druck verworfen wurde, und sie rennt über den Stumpf hinaus. Tipp statt zu halten: Der gemerkte Sprung ist nur ein kleiner Hüpfer.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "run", de: "rennen" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: 501,

  start: () => ({ body: begin(), x: START, facing: 1, walk: 0, tick: 0, lost: 0, crossed: 0, falls: 0, rounds: 0, held: false, again: false }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const before = w.body;
    // the side of a stump or a bank is a wall from the brambles
    let x = Math.max(0.4, w.x + move * RUN * TICK);
    if (floorAt(x) > before.y + 1e-6) x = w.x;
    const body = step(before, { pressed: input.pressed.a, held: input.held.a, floor: floorAt(x) }, P, TICK);
    // a kept press that ran out without a jump
    const dropped = before.bufferLeft > 0 && body.bufferLeft === 0 && !(body.vy > before.vy + 1);
    const next: World = { ...w, body, x, facing: move !== 0 ? move : w.facing, walk: body.grounded ? stepPhase(w.walk, (x - w.x) * UNIT) : w.walk, tick, lost: dropped ? 30 : Math.max(0, w.lost - 1), held: input.held.a, again: false };
    // in the brambles: back to the start; past the far bank: round again
    if (body.grounded && body.y < 0.5) return { ...next, body: begin(), x: START, falls: w.falls + 1, rounds: w.rounds + 1, again: true };
    if (x > AROUND) return { ...next, body: begin(), x: START, crossed: w.crossed + 1, rounds: w.rounds + 1, again: true };
    return next;
  },

  draw(w, s) {
    sky(s, "day", w.tick / 30);
    const px = (u: number) => Math.round(u * UNIT);
    const row = (h: number) => Math.round(BASE - h * UNIT);
    draw(s, sprite("tree"), W - 17, row(TOP) - 18);
    draw(s, sprite("hive"), px(FAR[0]) + 1, row(TOP) - 10);
    // the bramble patch: a dark tangle with thorns
    block(s, 0, row(0), W, H - row(0), "grass");
    for (let k = 0; k < 40; k++) {
      const bx = px(BANK[1]) + ((k * 37) % px(FAR[0] - BANK[1]));
      rect(s, bx, row(0) - 4 - (k % 3), 5, 4 + (k % 3), k % 2 ? "g" : "h");
      rect(s, bx + 2, row(0) - 6 - (k % 3), 1, 2, "r");
    }
    block(s, px(BANK[0]), row(TOP), px(BANK[1] - BANK[0]), H - row(TOP), "grass");
    block(s, px(FAR[0]), row(TOP), W - px(FAR[0]), H - row(TOP), "grass", px(FAR[0]));
    for (const c of STUMPS) {
      rect(s, px(c - STUMP), row(TOP), px(2 * STUMP), row(0) - row(TOP) + 2, "t");
      rect(s, px(c - STUMP), row(TOP), px(2 * STUMP), 2, "d");
      rect(s, px(c) - 2, row(TOP), 4, 1, "o");
    }
    const b = w.body;
    const x = px(w.x);
    const feet = row(b.y);
    keeper(s, x, feet, { phase: w.walk, facing: w.facing, pose: b.grounded ? "walk" : "air" });
    // over her hat: the kept press running down, or the extra moment after an edge, or a dropped press
    const mode = stateOf(b);
    if (b.bufferLeft > 0) bar(s, x - 8, feet - 31, 16, 4, b.bufferLeft / P.bufferTime, "b");
    else if (mode === "grace") bar(s, x - 8, feet - 31, 16, 4, b.coyoteLeft / P.coyoteTime, "y");
    if (w.lost > 0) digits(s, "x", x - 1, feet - 38, "r");

    // crossings and falls, and the button
    panel(s, 3, 3, 50, 13);
    draw(s, sprite("hive"), 5, 5);
    digits(s, w.crossed, 21, 7, "k");
    draw(s, sprite("drop"), 32, 6);
    digits(s, w.falls, 39, 7, "k");
    keycap(s, W - 13, 4, w.held);
  },

  state: (w) => stateOf(w.body),

  restarted: (w) => w.again,

  autoplay(tick, w) {
    const b = w.body;
    if (w.rounds === 0 && tick < 30) return [];
    // jump at the end of the bank; after that, press a little before each landing and hold until the top
    if (b.grounded && w.x > BANK[1] - 0.35 && w.x < BANK[1]) return ["right", "a"];
    if (!b.grounded && b.vy > 0) return w.held ? ["right", "a"] : ["right"];
    // falling: the press goes in a few ticks before the boots touch; every other round once far too early
    const early = w.rounds % 2 === 1 && w.x > STUMPS[1] + 1 && w.x < STUMPS[2];
    const height = b.y - TOP;
    const press = early ? height < 1.9 && height > 1.4 : height < 1.1 && height > 0;
    if (!b.grounded && press && !w.held) return ["right", "a"];
    // once pressed near the ground, hold on through the landing and the rise, so the kept jump is a full one
    if (w.held && b.bufferLeft > 0 && !early) return ["right", "a"];
    if (w.held && b.grounded) return ["right", "a"];
    return ["right"];
  },
};
