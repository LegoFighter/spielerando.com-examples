/* Bad luck protection, playable: the beekeeper chips at a rock wall in a cave for a rare violet gem.
   The board above her draws the chance of every try of a dry spell, one column a try: flat for a
   long while, then rising, and a full column at the end, the try that cannot miss. Whether a strike
   finds the gem, what the chance is and when the count starts over are this blueprint's reference
   code. The wall, the pick and the dice are the demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, dot, draw, line, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, chanceAt, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const KEEPER_X = 132;
const WALL_X = 147;
/** Ticks between two strikes while the button is held. */
const SWING = 7;
/** The dice: the kit's scatter, read from this place on. It is the demo's own, so that every run is the
    same; here the first round happens to hold one early lucky find and then the longest dry spell. */
const DICE = 5596;
/** The board: one column a try of the dry spell, 3 pixels apart, 30 pixels for a chance of one. */
const BOARD_X = 30;
const BASE_Y = 43;
const TALL = 30;

const VIOLET = recolor(sprite("gem"), { s: "q", b: "v" });
const PEBBLE = make(`
.mm.
mnmm
.mn.
`)[0];
/** A mine cart for what she finds. */
const CART = make(`
k................k
kmmmmmmmmmmmmmmmmk
kmnnnnnnnnnnnnnnmk
kmnnnnnnnnnnnnnnmk
kmnnnnnnnnnnnnnnmk
.kmmmmmmmmmmmmmmk.
..kkk........kkk..
.kneek......kneek.
..kkk........kkk..
`)[0];
const CART_X = 22;

interface World {
  luck: State;
  tick: number;
  /** Ticks since the last strike. */
  swing: number;
  /** What the last strike did, and how long ago: a miss, a lucky find, or the find that was certain. */
  fx: { kind: "miss" | "lucky" | "sure"; t: number } | null;
}

const kindOf = (chance: number) => (chance >= 1 ? "sure" : chance > P.baseChance ? "rising" : "flat");

function drawBoard(w: World, s: Parameters<Demo<World>["draw"]>[1]) {
  panel(s, BOARD_X - 8, 3, P.hardCap * 3 + 14, 47, "x", "n");
  const now = w.luck.misses;
  const blink = Math.floor(w.tick / 8) % 2 === 0;
  for (let i = 0; i < P.hardCap; i++) {
    const chance = chanceAt(i, P);
    const tall = Math.max(1, Math.round(chance * TALL));
    const kind = kindOf(chance);
    const x = BOARD_X + i * 3;
    let ink: "n" | "e" | "o" | "y" | "w" | "t" | "h" = kind === "sure" ? "t" : kind === "rising" ? "h" : "n";
    if (i < now) ink = kind === "sure" ? "y" : kind === "rising" ? "o" : "e";
    if (i === now) ink = blink ? "w" : kind === "sure" ? "y" : kind === "rising" ? "o" : "e";
    rect(s, x, BASE_Y - tall + 1, 2, tall, ink);
  }
  // the star over the try that cannot miss
  draw(s, sprite("star"), BOARD_X + (P.hardCap - 1) * 3 - 2, BASE_Y - TALL - 8);
  // the chance of the next strike, over its column, and an arrow under it
  const x = BOARD_X + now * 3;
  const chance = chanceAt(now, P);
  const text = `${Math.round(chance * 100)}%`;
  const top = BASE_Y - Math.max(1, Math.round(chance * TALL)) + 1;
  const tx = Math.max(BOARD_X - 4, Math.min(BOARD_X + P.hardCap * 3 - 12 - digitsWidth(text), x - Math.floor(digitsWidth(text) / 2)));
  if (chance < 1) digits(s, text, tx, Math.max(6, top - 8), "w");
  else digits(s, text, x - digitsWidth(text) - 4, 20, "y");
  rect(s, x, BASE_Y + 2, 2, 1, "w");
  rect(s, x - 1, BASE_Y + 3, 4, 1, "w");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper swings a pick at a rock wall in a dark cave. Above her a board of sixty thin columns shows the chance of each strike: low and flat for the first forty-one, then climbing, and a full column under a star at the end. A white marker walks along the columns with every miss, and a violet gem flies out when a strike finds one.",
      de: "Eine Imkerin als Pixel Art schlägt in einer dunklen Höhle mit einer Spitzhacke auf eine Felswand. Über ihr zeigt eine Tafel aus sechzig schmalen Säulen die Chance jedes Schlags: für die ersten einundvierzig niedrig und flach, dann steigend, und am Ende eine volle Säule unter einem Stern. Ein weißer Zeiger wandert mit jedem Fehlschlag weiter, und ein violetter Edelstein fliegt heraus, wenn ein Schlag einen findet.",
    },
    caption: {
      en: "A strike has a 2% chance until 40 misses in a row have piled up, then every further miss adds 2 points, and the 60th strike of a dry spell always finds the gem. Any find, lucky or certain, sends the marker back to the start.",
      de: "Ein Schlag hat eine Chance von 2 %, bis sich 40 Fehlschläge in Folge angesammelt haben, danach legt jeder weitere 2 Punkte drauf, und der 60. Schlag einer Pechsträhne findet den Edelstein immer. Jeder Fund, ob Glück oder sicher, schickt den Zeiger zurück an den Anfang.",
    },
    try: {
      en: "Hold the button and watch the marker: the number over it stays at 2% through 40 misses, then climbs. If the marker reaches the star, that strike finds the gem whatever the dice say, and not one strike later. A lucky find on the way resets it too.",
      de: "Halt die Taste gedrückt und sieh auf den Zeiger: Die Zahl darüber bleibt bis 40 Fehlschläge bei 2 %, dann steigt sie. Erreicht der Zeiger den Stern, findet dieser Schlag den Edelstein, egal was die Würfel sagen, und keinen Schlag später. Ein Glücksfund unterwegs setzt ihn auch zurück.",
    },
  },
  controls: [{ buttons: ["a"], en: "strike, hold to keep on", de: "schlagen, halten für mehr" }],
  posterTicks: 654,

  start: () => ({ luck: initialState(P), tick: 0, swing: 99, fx: null }),

  step(w, input) {
    let { luck, swing, fx } = w;
    swing = Math.min(99, swing + 1);
    if (fx) fx = fx.t >= 40 ? null : { kind: fx.kind, t: fx.t + 1 };
    if (input.held.a && swing >= SWING) {
      luck = reduce(luck, { type: "try", roll: scatter(DICE + luck.tries) }, P);
      swing = 0;
      fx = { kind: luck.hit ? (luck.lastChance >= 1 ? "sure" : "lucky") : "miss", t: 0 };
    }
    return { luck, tick: w.tick + 1, swing, fx };
  },

  draw(w, s) {
    sky(s, "cave");
    block(s, 0, GROUND, W, H - GROUND, "stone");
    // the rock wall, with a few violet glints of what is inside
    rect(s, WALL_X, 56, W - WALL_X, GROUND - 56, "n");
    for (let i = 0; i < 40; i++) {
      const x = WALL_X + 2 + Math.floor(scatter(i + 900) * (W - WALL_X - 4));
      const y = 58 + Math.floor(scatter(i + 950) * (GROUND - 60));
      rect(s, x, y, 2 + (i % 3), 1, i % 4 === 0 ? "k" : "m");
    }
    for (let i = 0; i < 6; i++) dot(s, WALL_X + 6 + Math.floor(scatter(i + 990) * 80), 62 + Math.floor(scatter(i + 995) * 44), Math.floor(w.tick / 12 + i) % 3 === 0 ? "q" : "v");
    rect(s, WALL_X, 56, 1, GROUND - 56, "m");

    draw(s, sprite("torch", Math.floor(w.tick / 10)), 70, 66);
    draw(s, sprite("torch", Math.floor(w.tick / 10) + 1), 112, 66);
    // what she found so far, in the cart; a gem still in the air is not in it yet
    const flying = w.fx && w.fx.kind !== "miss" && w.fx.t <= 26 ? 1 : 0;
    const kept = Math.min(w.luck.hits - flying, 7);
    for (let i = 0; i < kept; i++) draw(s, VIOLET, CART_X + 2 + (i % 4) * 4 - Math.floor(i / 4) * 2 + Math.floor(i / 4) * 4, GROUND - 13 - Math.floor(i / 4) * 3);
    draw(s, CART, CART_X, GROUND - 9);
    digits(s, w.luck.hits - flying, CART_X + 7, GROUND + 6, "e");

    // the beekeeper and her pick: it strikes, then rises again for the next blow
    const a = w.swing < 2 ? 1.45 : w.swing < SWING ? 1.45 + ((w.swing - 1) / (SWING - 1)) * 1.4 : 2.4;
    keeper(s, KEEPER_X, GROUND, { pose: "stand", arm: a });
    const hx = KEEPER_X - 0.5 + Math.sin(a) * 4;
    const hy = GROUND - 14 + Math.cos(a) * 4;
    const ex = hx + Math.sin(a) * 7;
    const ey = hy + Math.cos(a) * 7;
    line(s, hx, hy, ex, ey, "o");
    line(s, ex + Math.cos(a) * 4, ey - Math.sin(a) * 4, ex - Math.cos(a) * 3, ey + Math.sin(a) * 3, "e");
    dot(s, ex + Math.cos(a) * 4, ey - Math.sin(a) * 4, "w");

    const fx = w.fx;
    if (fx && fx.kind === "miss" && fx.t < 10) {
      draw(s, sprite("puff", fx.t > 5 ? 1 : 0), WALL_X - 3, GROUND - 22);
      draw(s, PEBBLE, WALL_X - 4 - fx.t, GROUND - 14 + Math.min(10, (fx.t * fx.t) / 6));
    }
    if (fx && fx.kind !== "miss") {
      // the gem jumps out of the wall and lands on the heap
      const k = Math.min(1, fx.t / 26);
      const x = WALL_X - 4 - (WALL_X - CART_X - 8) * k;
      const y = GROUND - 22 - Math.sin(k * Math.PI) * 40 + k * 14;
      if (fx.t <= 26) draw(s, VIOLET, x, y);
      if (fx.kind === "sure") for (let i = 0; i < 5; i++) draw(s, sprite("star"), WALL_X - 30 + Math.cos(i * 1.26 + fx.t / 9) * (10 + fx.t / 2), GROUND - 36 + Math.sin(i * 1.26 + fx.t / 9) * (8 + fx.t / 3));
    }

    drawBoard(w, s);
  },

  state: (w) => phase(w.luck, P),

  autoplay(tick, w) {
    // strike without a break while the chance is flat, then a little slower so the rise can be seen;
    // stop after the certain find, so the loop ends where it began
    if (tick < 20 || w.luck.hits >= 2) return [];
    const now = phase(w.luck, P);
    if (now === "normal") return ["a"];
    return w.swing >= (now === "guaranteed" ? 28 : 12) ? ["a"] : [];
  },
};
