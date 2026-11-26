/* Cover, playable: two beetles on a mound spit seeds at the beekeeper, and a hay bale in the yard is
   her cover. Whether a seed goes into the bale or into her, how much the bale takes before it
   falls apart, that stepping in and peeking leave her open and that a nip from behind ignores the
   bale are this blueprint's reference code. The spitting, the pebbles she throws back, the beetle
   that sneaks up from the left and the new bale that is brought are the demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { W, bar, block, digits, digitsWidth, disc, dot, draw, keycap, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Hit, type State, initialState, isShielded, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 106;
const BALE = 104; // the middle of the hay bale
const REACH = 16; // how near the bale she has to be to get behind it
const SEED = 20; // what a seed or a nip is worth
const SEED_Y = GROUND - 19; // seeds fly just over the bale, at the chest of a standing figure
const SPITTERS = [196, 218];
const SPIT_EVERY = 180;
const OUT_TICKS = 300; // how long a beetle hit by a pebble lies on its back
const NEW_BALE = 150; // ticks until a new bale is brought
const START = 44;

const bale = make(`
..yyyyyyyyyyyy..
.yyoyyyyyyyoyyy.
yyyyyyoyyyyyyyyy
yoyyyyyyyyyoyyyy
tttttttttttttttt
yyyyyoyyyyyyyyoy
yyoyyyyyyyoyyyyy
yyyyyyyyoyyyyyyy
yyyoyyyyyyyyyoyy
yyyyyyyoyyyyyyyy
tttttttttttttttt
yoyyyyyyyyyoyyyy
yyyyyoyyyyyyyyoy
yyyyyyyyyyyyyyyy
.oyyyyyyyoyyyyy.
..oooooooooooo..
`)[0];

interface World {
  body: State;
  x: number;
  walk: number;
  facing: 1 | -1;
  /** Seeds in the air: where they are. */
  seeds: number[];
  /** Pebbles she threw. */
  pebbles: number[];
  /** Ticks left that each spitting beetle lies on its back. */
  out: number[];
  /** The beetle sneaking up from the left: where it is, and whether it has nipped and goes back. */
  sneak: { x: number; back: boolean } | null;
  /** Ticks until a new bale is brought, after the last one fell apart; 0 while there is one. */
  baleWait: number;
  /** Bits of a bale that fell apart. */
  bits: number;
  tick: number;
  knocked: number;
  /** The last number over her or the bale: what went where. */
  pop: { text: string; onBale: boolean; left: number };
  fresh: boolean;
  held: Button[];
}

const fresh = (): World["body"] => initialState(P);

/** The bale shields the side it stands on, seen from her: 1 when it is to her right. */
function coverHere(x: number, standing: boolean): -1 | 0 | 1 {
  if (!standing || Math.abs(BALE - x) > REACH) return 0;
  return BALE >= x ? 1 : -1;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper crouches behind a hay bale in a cobbled yard while two beetles on a mound to the right spit seeds at her. The seeds go into the bale, whose small bar shrinks, until she stands up to throw a pebble and one hits her. A third beetle sneaks up from the left and nips her through all of it.",
      de: "Eine Imkerin als Pixel Art kauert in einem gepflasterten Hof hinter einem Heuballen, während zwei Käfer auf einem Hügel rechts Samen nach ihr spucken. Die Samen landen im Ballen, dessen kleiner Balken schrumpft, bis sie zum Werfen aufsteht und einer sie trifft. Ein dritter Käfer schleicht sich von links an und zwickt sie trotz allem.",
    },
    caption: {
      en: "A seed is 20. Behind the bale it goes into the bale, which takes 60 before it falls apart and passes on what it cannot take. Getting behind it takes 0.3 seconds with no cover yet, a peek lasts at least 0.45 seconds, and a nip from the other side ignores the bale.",
      de: "Ein Samen zählt 20. Hinter dem Ballen landet er im Ballen, der 60 aushält, bevor er zerfällt, und weitergibt, was er nicht mehr halten kann. Hinter ihn zu kommen dauert 0,3 Sekunden ohne Deckung, ein Blick darüber dauert mindestens 0,45 Sekunden, und ein Zwicken von der anderen Seite geht am Ballen vorbei.",
    },
    try: {
      en: "Crouch behind the bale and watch its bar take the seeds while your own bar stays full. Tap peek once: you stay up for almost half a second, long enough to be hit. Keep crouching when the bale falls apart: you are in the open. Step round to its right side and the bale guards you from the left.",
      de: "Duck dich hinter den Ballen und sieh, wie sein Balken die Samen abfängt, während dein eigener voll bleibt. Tipp einmal auf Spähen: Du bleibst fast eine halbe Sekunde oben, lang genug, um getroffen zu werden. Bleib geduckt, wenn der Ballen zerfällt: Du stehst im Freien. Geh auf seine rechte Seite, dann schützt er dich von links.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["down"], en: "hold to take cover", de: "halten: in Deckung" },
    { buttons: ["up"], en: "peek out", de: "hervorspähen" },
    { buttons: ["a"], en: "throw a pebble", de: "Kiesel werfen" },
  ],
  posterTicks: 660,

  start: () => ({ body: fresh(), x: START, walk: 0, facing: 1, seeds: [], pebbles: [], out: SPITTERS.map(() => 0), sneak: null, baleWait: 0, bits: 0, tick: 0, knocked: 0, pop: { text: "", onBale: false, left: 0 }, fresh: false, held: [] }),

  step(w, input) {
    const tick = w.tick + 1;
    const now = phase(w.body);
    const standing = w.baleWait === 0;
    // she walks only in the open
    const move = now === "open" ? (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0) : 0;
    const x = Math.max(8, Math.min(170, w.x + move));

    // seeds from the mound, at the beekeeper; a beetle on its back does not spit
    let out = w.out.map((t) => Math.max(0, t - 1));
    let seeds = w.seeds.map((s) => s - 2);
    SPITTERS.forEach((sx, i) => {
      if (out[i] === 0 && tick % SPIT_EVERY === (40 + i * 90) % SPIT_EVERY) seeds.push(sx - 10);
    });
    // a seed ends in the bale when the reference says the bale shields her, and in her otherwise
    let hit: Hit | null = null;
    const seedHit: Hit = { side: 1, damage: SEED };
    const shielded = isShielded(w.body, seedHit);
    const stopAt = shielded ? BALE + 8 : x + 4;
    const landing = seeds.find((s) => s <= stopAt);
    if (landing !== undefined) {
      seeds = seeds.filter((s) => s !== landing);
      hit = seedHit;
    }
    seeds = seeds.filter((s) => s > -4);

    // now and then a beetle sneaks up from the left and nips her
    let sneak = w.sneak ? { ...w.sneak, x: w.sneak.x + (w.sneak.back ? -1 : 0.6) } : null;
    if (sneak && sneak.x < -14) sneak = null;
    if (!sneak && tick % 480 === 150) sneak = { x: -12, back: false };
    if (sneak && !sneak.back && sneak.x >= x - 9) {
      sneak = { ...sneak, back: true };
      if (!hit) hit = { side: -1, damage: SEED };
    }

    const fire = input.pressed.a;
    const body = step(w.body, { takeCover: input.held.down, peek: input.held.up, fire, cover: coverHere(x, standing), hit }, P, TICK);

    // her pebble flies to the right, and a beetle it reaches lies on its back for a while
    let pebbles = w.pebbles.map((p) => p + 3);
    if (body.fired) pebbles.push(x + 6);
    let knocked = w.knocked;
    for (const [i, sx] of SPITTERS.entries()) {
      const struck = pebbles.find((p) => out[i] === 0 && Math.abs(p - sx) < 6);
      if (struck !== undefined) {
        pebbles = pebbles.filter((p) => p !== struck);
        out = out.map((t, j) => (j === i ? OUT_TICKS : t));
        knocked++;
      }
    }
    pebbles = pebbles.filter((p) => p < W + 4);

    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    if (body.coverHealth < w.body.coverHealth) pop = { text: String(Math.round(w.body.coverHealth - body.coverHealth)), onBale: true, left: 30 };
    if (body.health < w.body.health) pop = { text: String(Math.round(w.body.health - body.health)), onBale: false, left: 30 };

    // a bale that fell apart is taken away, and after a while a new one is brought: the demo's own
    let next = body;
    let { baleWait, bits } = w;
    if (body.coverHealth <= 0 && baleWait === 0) {
      baleWait = NEW_BALE;
      bits = 30;
    } else if (baleWait > 0) {
      baleWait--;
      if (baleWait === 0 && now === "open" && body.phase === "open") next = { ...body, coverHealth: P.coverHealth };
      else if (baleWait === 0) baleWait = 1;
    }
    bits = Math.max(0, bits - 1);

    // at no health left she gets up again at the start, with a new bale
    let restart = false;
    if (next.health <= 0) restart = true;
    const held = (["down", "up", "a"] as Button[]).filter((b) => input.held[b]);
    if (restart) return { ...demo.start(), tick, knocked, fresh: true };
    return { body: next, x, walk: stepPhase(w.walk, x - w.x), facing: move !== 0 ? (move > 0 ? 1 : -1) : w.facing, seeds, pebbles, out, sneak, baleWait, bits, tick, knocked, pop, fresh: false, held };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 45);
    // the mound on the right with the two spitting beetles
    for (let x = 170; x < W; x++) {
      const top = GROUND - Math.round(10 * Math.sin(((x - 170) / 80) * Math.PI));
      rect(s, x, top, 1, GROUND - top, "g");
      rect(s, x, top, 1, 1, "l");
    }
    block(s, 0, GROUND, W, 29, "stone");

    SPITTERS.forEach((sx, i) => {
      const top = GROUND - Math.round(10 * Math.sin(((sx - 170) / 80) * Math.PI));
      if (w.out[i] > 0) {
        draw(s, turned(sprite("beetle"), 2), sx - 6, top - 8);
        for (let k = 0; k < 3; k++) dot(s, sx - 3 + k * 3, top - 9 - ((w.tick + k * 4) % 8 < 4 ? 1 : 0), "y");
      } else draw(s, sprite("beetle", Math.floor(w.tick / 12)), sx - 6, top - 8, { flip: true });
    });

    const now = phase(w.body);
    // the bale, with a bar for what it can still take; bits of it after it fell apart
    if (w.baleWait === 0) {
      draw(s, bale, BALE - 8, GROUND - 16);
      bar(s, BALE - 8, GROUND - 28, 16, 4, w.body.coverHealth / P.coverHealth, "y");
    } else if (w.bits > 0) {
      for (let i = 0; i < 10; i++) rect(s, BALE - 10 + ((i * 7) % 20) + Math.round(Math.cos(i) * (30 - w.bits) / 3), GROUND - 2 - ((i * 5) % 8), 2, 1, "y");
    } else if (w.baleWait < 40) {
      // the new bale comes down from above
      draw(s, bale, BALE - 8, GROUND - 16 - w.baleWait * 2);
    }

    const pose = now === "covered" ? "crouch" : "walk";
    keeper(s, w.x, GROUND, { phase: w.walk, facing: now === "open" ? w.facing : (BALE >= w.x ? 1 : -1), pose, arm: now === "peeking" ? 2.4 : undefined });
    if (now === "entering") bar(s, Math.round(w.x) - 6, GROUND - 30, 12, 3, 1 - w.body.timer / P.enterTime, "s");

    for (const sx of w.seeds) {
      disc(s, sx, SEED_Y, 1.5, "h");
      dot(s, sx - 1, SEED_Y - 1, "t");
    }
    for (const p of w.pebbles) disc(s, p, SEED_Y - 4, 1.5, "m");
    if (w.sneak) draw(s, sprite("beetle", Math.floor(w.tick / 8)), w.sneak.x - 6, GROUND - 8, { flip: w.sneak.back });

    if (w.pop.left > 0) {
      const px = w.pop.onBale ? BALE : Math.round(w.x);
      digits(s, w.pop.text, px - Math.floor(digitsWidth(w.pop.text) / 2), GROUND - 34 - Math.floor((30 - w.pop.left) / 5), w.pop.onBale ? "o" : "r");
    }

    // her health, and how many beetles she knocked over
    panel(s, 3, 3, 90, 12);
    draw(s, sprite("heart"), 6, 6);
    bar(s, 16, 6, 54, 6, w.body.health / P.maxHealth, "r");
    digits(s, Math.round(w.body.health), 74, 7, "k");
    panel(s, 97, 3, 30, 12);
    draw(s, sprite("star"), 100, 5);
    digits(s, w.knocked, 110, 6, "k");
    keycap(s, W - 35, 4, w.held.includes("down"));
    keycap(s, W - 24, 4, w.held.includes("up"));
    keycap(s, W - 13, 4, w.held.includes("a"));
  },

  state: (w) => phase(w.body),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    const now = phase(w.body);
    const t = tick % 660;
    const spot = BALE - 12;
    // walk to the bale and crouch behind it while there is one; walk back a little once it is gone
    if (w.baleWait > 0) return t < 600 && w.x > 60 ? ["left"] : [];
    if (now === "open" && Math.abs(w.x - spot) > 0.5) return [w.x < spot ? "right" : "left"];
    const held: Button[] = ["down"];
    // peek and throw once, then only a short peek
    if ((t >= 160 && t < 166) || (t >= 400 && t < 403)) held.push("up");
    if (t === 163 && now === "peeking") held.push("a");
    return held;
  },
};
