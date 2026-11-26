/* Dodge roll, playable: beetles scuttle along a sandy path from both sides, and the beekeeper rolls
   through them. Only the middle of the roll is safe; a beetle that meets her at its start or its end
   still bites. When a roll is safe, how far it goes, the wait after it and the stun after a bite are
   this blueprint's reference code, and so are the two counts at the top. The beetles, the walking
   and the path are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, panel, rect, ring, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 12; // pixels for one unit: a roll of 4 units is 48 pixels
const GROUND = 108;
const WALK = 3; // units a second: the demo's own
const BEETLE = 5; // units a second: the demo's own
const BEAT = 120; // a beetle sets off every this many ticks, from the right and the left in turn
const REACH = 0.8; // a beetle touches her when it is this close, units
const MIDDLE = 10;
const HURT_INK = { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } as const;

interface Beetle {
  x: number;
  dir: number;
  /** It has met her: one beetle, one bite or one dodge. */
  spent: boolean;
}

interface World {
  body: State;
  /** Where she stands, units: her walk plus what the reference's roll moved her. */
  x: number;
  walk: number;
  tick: number;
  beetles: Beetle[];
  sent: number;
  /** Ticks left to show that a bite was taken by the protection. */
  saved: number;
}

const rolling = (st: State) => ["startup", "evading", "recovery"].includes(phase(st));

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands on a sandy path while red beetles scuttle at her from the right and the left. She rolls towards a beetle and through it; a bar over her hat shows the roll, red at the start, blue in the middle, red at the end. A roll whose blue part meets the beetle adds to the shield count at the top, one that meets it in the red adds to the hearts.",
      de: "Eine Imkerin als Pixel Art steht auf einem sandigen Weg, während rote Käfer von rechts und links auf sie zukrabbeln. Sie rollt auf einen Käfer zu und durch ihn hindurch; ein Balken über ihrem Hut zeigt die Rolle, rot am Anfang, blau in der Mitte, rot am Ende. Trifft der Käfer sie im blauen Teil, zählt der Schild oben hoch, trifft er sie im roten, zählen die Herzen.",
    },
    caption: {
      en: "A roll takes 0.5 seconds and goes 4 units. Only from 12 to 65 percent of it is she safe; before and after that a beetle bites. After a roll she waits 0.3 seconds, and a bite stuns her for 0.4.",
      de: "Eine Rolle dauert 0,5 Sekunden und geht 4 Einheiten weit. Sicher ist sie nur von 12 bis 65 Prozent der Rolle; davor und danach beißt ein Käfer. Nach einer Rolle wartet sie 0,3 Sekunden, und ein Biss betäubt sie für 0,4.",
    },
    try: {
      en: "Roll into a beetle as it comes close: the blue part of the bar meets it and the shield counts. Roll from far off: the roll is nearly over when it arrives, and it bites in the red end or in the wait after. Press roll while she is still rolling: nothing changes.",
      de: "Roll in einen Käfer, wenn er nah herankommt: Der blaue Teil des Balkens trifft ihn, und der Schild zählt. Roll von weit weg: Die Rolle ist fast vorbei, wenn er ankommt, und er beißt im roten Ende oder in der Pause danach. Drück Rollen, während sie noch rollt: Nichts ändert sich.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, aim", de: "gehen, zielen" },
    { buttons: ["a"], en: "roll", de: "rollen" },
  ],
  posterTicks: 480,

  start: () => ({ body: initialState(), x: MIDDLE, walk: 0, tick: 0, beetles: [], sent: 0, saved: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    // the beetles crawl on; a new one sets off from the right, then from the left
    const beetles = w.beetles.map((b) => ({ ...b, x: b.x + b.dir * BEETLE * TICK })).filter((b) => b.x > -2 && b.x < W / UNIT + 2);
    let sent = w.sent;
    if (tick % BEAT === 30) {
      beetles.push(sent % 2 === 0 ? { x: W / UNIT + 1, dir: -1, spent: false } : { x: -1, dir: 1, spent: false });
      sent++;
    }
    const biting = beetles.find((b) => !b.spent && Math.abs(b.x - w.x) < REACH);
    if (biting) biting.spent = true;
    const before = w.body;
    const body = step(before, { pressed: input.pressed.a, move, hit: !!biting }, P, TICK);
    // walking is the demo's own and only while she is free to move; the roll moves her by the reference's own distance
    const free = phase(before) === "ready" || phase(before) === "tired";
    const walked = free && phase(body) !== "startup" ? move * WALK * TICK : 0;
    const x = Math.min(W / UNIT - 0.6, Math.max(0.6, w.x + walked + (body.x - before.x)));
    return { body, x, walk: stepPhase(w.walk, walked * UNIT), tick, beetles, sent, saved: body.dodgedCount > before.dodgedCount ? 30 : Math.max(0, w.saved - 1) };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 40);
    draw(s, sprite("rock"), 22, GROUND - 6);
    draw(s, sprite("bush"), 196, GROUND - 5);
    draw(s, sprite("tree"), 210, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "sand");
    const now = phase(w.body);
    const x = Math.round(w.x * UNIT);
    for (const b of w.beetles) draw(s, sprite("beetle", Math.floor(w.tick / 6)), Math.round(b.x * UNIT) - 6, GROUND - 8, { flip: b.dir < 0 });
    if (now === "hurt") {
      keeper(s, x, GROUND, { pose: "crouch", facing: w.body.facing, colors: HURT_INK });
      draw(s, sprite("puff", Math.floor(w.tick / 6)), x - 3, GROUND - 26);
    } else {
      keeper(s, x, GROUND, { phase: w.walk, facing: w.body.facing, pose: rolling(w.body) ? "crouch" : "walk" });
    }
    // safe: a ring around her for as long as the protection lasts
    if (now === "evading") ring(s, x, GROUND - 9, 12, "b", true);
    if (rolling(w.body)) {
      for (let k = 0; k < 3; k++) rect(s, x - w.body.dir * (9 + k * 4) - 1, GROUND - 4 - k * 4, 3, 1, "o");
      // the roll as a bar: red where she can be bitten, blue where she cannot, and a mark for now
      const left = x - 15;
      const top = GROUND - 30;
      rect(s, left - 1, top - 1, 32, 6, "k");
      rect(s, left, top, 30, 4, "r");
      rect(s, left + Math.round(30 * P.protectStart), top, Math.round(30 * (P.protectEnd - P.protectStart)), 4, "b");
      const at = left + Math.round((30 * w.body.t) / P.rollTime);
      rect(s, at, top - 2, 1, 8, "w");
      rect(s, at, top - 3, 1, 1, "k");
      rect(s, at, top + 5, 1, 1, "k");
    }
    if (now === "tired") bar(s, x - 8, GROUND - 30, 16, 4, w.body.timer / P.cooldownTime, "m");
    if (w.saved > 0) draw(s, sprite("shield"), x - 4, GROUND - 42);

    // what the reference counted: bites the protection took, and bites that hurt
    panel(s, 3, 3, 56, 14);
    draw(s, sprite("shield"), 6, 5);
    digits(s, w.body.dodgedCount, 18, 8, "k");
    draw(s, sprite("heart", 1), 32, 7);
    digits(s, w.body.hurtCount, 42, 8, "k");
  },

  state: (w) => phase(w.body),

  autoplay(_tick, w) {
    if (phase(w.body) !== "ready") return [];
    // the nearest beetle still coming at her
    const coming = w.beetles.filter((b) => !b.spent && (b.x - w.x) * -b.dir > 0).sort((a, b) => Math.abs(a.x - w.x) - Math.abs(b.x - w.x))[0];
    if (!coming) return Math.abs(w.x - MIDDLE) > 0.2 ? [w.x < MIDDLE ? "right" : "left"] : [];
    const towards = coming.x > w.x ? "right" : "left";
    // every third beetle she rolls at too early, and it bites at the end of her roll
    const early = w.sent % 3 === 2;
    const from = early ? 6.2 : 3.7;
    return Math.abs(coming.x - w.x) <= from ? [towards, "a"] : [];
  },
};
