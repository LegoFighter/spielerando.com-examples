/* Stagger and poise, playable: an armoured beetle trundles towards the beekeeper and her hives, and
   she has a quick tap and a slow heavy swing with her broom. How much a hit wears the beetle's
   poise, when the bar breaks and the beetle is thrown on its back, how long it lies there, the
   brace after it in which hits do nothing, and the wait before the bar fills again are this
   blueprint's reference code. The walking, the broom, and the push back while the beetle is on its
   back are the demo's own. The bar is hidden in a real game; here it is drawn over the beetle. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 106;
const KEEPER_X = 70;
const REACH = 34; // how far in front of her the broom reaches, pixels
const CLOSEST = KEEPER_X + 22; // the beetle stops here, pressing against her
const START = KEEPER_X + 22;
const CRAWL = 0.25; // pixels a tick the beetle walks: the demo's own
const LIGHT = 10; // a tap of the broom, against poise
const HEAVY = 40; // a full swing, against poise
const TAP_TIME = 12; // ticks a tap takes
const WINDUP = 24; // ticks a heavy swing needs before it lands
const PUSH = 22; // pixels a hit pushes a beetle that lies on its back

/** An armoured beetle facing right, two steps. */
const BEETLE = make(`
........kkkkkkkkk.........
......kkhoooyooohkk.......
.....khooyyoooooohhk......
....khooyooohoooooohk.....
...khoooooohoooooooohkkk..
...khoooooohoooooooohknnk.
..khoooooohooooooooohknnwk
..khhhhhhhhhhhhhhhhhhknnnk
..kkkkkkkkkkkkkkkkkkkkkkk.
...k..k...k...k...k.......
..k..k...k...k...k........

........kkkkkkkkk.........
......kkhoooyooohkk.......
.....khooyyoooooohhk......
....khooyooohoooooohk.....
...khoooooohoooooooohkkk..
...khoooooohoooooooohknnk.
..khoooooohooooooooohknnwk
..khhhhhhhhhhhhhhhhhhknnnk
..kkkkkkkkkkkkkkkkkkkkkkk.
....k..k...k...k...k......
.....k..k...k...k...k.....
`);
const BROOM = make(`
.t.
.t.
.t.
.t.
.t.
.t.
yyy
yoy
yyy
y.y
`)[0];

interface World {
  poise: State;
  x: number;
  tick: number;
  /** Ticks left of a tap, and of a heavy swing (which lands when it reaches the end of the wind-up). */
  tap: number;
  swing: number;
  /** The last number over the beetle: what a hit took off poise, and for how long it shows. */
  pop: { value: number; left: number };
  /** Times it was thrown on its back. */
  flips: number;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper with a broom stands in front of her hives while an armoured beetle trundles towards her. A honey-coloured bar over the beetle drops with every tap; on the fourth it breaks, the beetle lies on its back with stars over it and a swing sweeps it away. When it is up again a white glow shows that taps now do nothing.",
      de: "Eine Imkerin als Pixel Art steht mit einem Besen vor ihren Bienenstöcken, während ein gepanzerter Käfer auf sie zukrabbelt. Ein honigfarbener Balken über dem Käfer sinkt mit jedem Tippen; beim vierten bricht er, der Käfer liegt mit Sternen über sich auf dem Rücken, und ein Schwung fegt ihn weg. Steht er wieder, zeigt ein weißes Leuchten, dass Tippen jetzt nichts bewirkt.",
    },
    caption: {
      en: "The beetle's poise holds 40. A tap takes 10, a full swing 40. The bar waits 2 seconds after every hit before it fills again at 15 a second. When it breaks, the beetle lies on its back for 1.2 seconds and is then braced for 2 seconds, in which no hit wears it down, so it can never be kept on its back for good.",
      de: "Die Standfestigkeit des Käfers hält 40. Ein Tippen nimmt 10, ein voller Schwung 40. Nach jedem Treffer wartet der Balken 2 Sekunden, bevor er sich mit 15 pro Sekunde wieder füllt. Bricht er, liegt der Käfer 1,2 Sekunden auf dem Rücken und ist danach 2 Sekunden gefestigt, in denen ihn kein Treffer abnutzt, also kann man ihn nie dauerhaft auf dem Rücken halten.",
    },
    try: {
      en: "Tap three times and wait: the bar stays low for 2 seconds, then fills. Tap three times and a fourth right away: it breaks. Sweep the beetle away while it lies there. As soon as it stands, tap again: the 0 shows the brace, and the bar does not move.",
      de: "Tipp dreimal und warte: Der Balken bleibt 2 Sekunden unten, dann füllt er sich. Tipp dreimal und gleich ein viertes Mal: Er bricht. Feg den Käfer weg, solange er daliegt. Sobald er steht, tipp wieder: Die 0 zeigt das Festigen, und der Balken rührt sich nicht.",
    },
  },
  controls: [
    { buttons: ["a"], en: "tap", de: "tippen" },
    { buttons: ["b"], en: "heavy swing", de: "voller Schwung" },
  ],
  posterTicks: 600,

  start: () => ({ poise: initialState(P), x: START, tick: 0, tap: 0, swing: 0, pop: { value: 0, left: 0 }, flips: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    let { x, tap, swing, pop, flips } = w;
    const before = phase(w.poise, P);
    tap = Math.max(0, tap - 1);
    pop = { ...pop, left: Math.max(0, pop.left - 1) };
    // a new hit only when the broom is free
    if (tap === 0 && swing === 0) {
      if (input.pressed.a) tap = TAP_TIME;
      else if (input.pressed.b) swing = WINDUP + 10;
    }
    let damage = 0;
    const inReach = x - KEEPER_X <= REACH;
    if (tap === TAP_TIME - 2 && inReach) damage = LIGHT;
    if (swing > 0) {
      swing--;
      if (swing === 10 && inReach) damage = HEAVY;
    }
    const poise = step(w.poise, { poiseDamage: damage }, P, TICK);
    const now = phase(poise, P);
    if (damage > 0) {
      // what the hit did to poise: worn off, or nothing while it reels or is braced
      pop = { value: before === "staggered" || before === "braced" ? 0 : -damage, left: 30 };
      if (before === "staggered" || now === "staggered") x = Math.min(START + 30, x + (before === "staggered" ? PUSH : 0));
    }
    if (poise.broke) flips++;
    // the beetle walks on when it is on its feet
    if (now !== "staggered") x = Math.max(CLOSEST, x - CRAWL);
    return { poise, x, tick, tap, swing, pop, flips };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 40);
    draw(s, sprite("tree"), 196, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("hive"), 14, GROUND - 10);
    draw(s, sprite("hive"), 32, GROUND - 10);
    for (const fx of [120, 168, 214]) draw(s, sprite("flower"), fx, GROUND - 7);

    // her broom: up during the wind-up, down on the hit
    const swingAt = w.swing > 10 ? -1 : w.swing > 0 ? 1 : 0;
    const tapping = w.tap > 0;
    keeper(s, KEEPER_X, GROUND, { pose: "stand", facing: 1, arm: swingAt < 0 ? 3 : swingAt > 0 || tapping ? 1.4 : 0.6 });
    if (swingAt < 0) draw(s, turned(BROOM, 2), KEEPER_X - 2, GROUND - 32);
    else if (swingAt > 0 || tapping) draw(s, turned(BROOM, 3), KEEPER_X + 4, GROUND - 14);
    else draw(s, BROOM, KEEPER_X + 3, GROUND - 14);

    const now = phase(w.poise, P);
    const frame = BEETLE[Math.floor(w.tick / 10) % 2];
    const bx = Math.round(w.x) - 13;
    if (now === "staggered") {
      // thrown on its back, legs in the air, stars going round
      draw(s, turned(BEETLE[Math.floor(w.tick / 4) % 2], 2), bx, GROUND - 11);
      for (let i = 0; i < 3; i++) draw(s, sprite("star"), Math.round(w.x) - 3 + Math.round(Math.cos(w.tick / 7 + i * 2.1) * 10), GROUND - 22 + Math.round(Math.sin(w.tick / 7 + i * 2.1) * 3));
    } else {
      draw(s, frame, bx, GROUND - 11, { flip: true });
      // braced: a white glow along its shell
      if (now === "braced" && Math.floor(w.tick / 5) % 2 === 0) line(s, bx + 5, GROUND - 12, bx + 18, GROUND - 12, "w");
    }

    // the poise bar over the beetle, with a mark for every tap's worth, and under it the wait or the brace
    const top = GROUND - 30;
    const left = Math.round(w.x) - 16;
    bar(s, left, top, 32, 6, w.poise.poise / P.maxPoise, now === "braced" ? "e" : "y");
    for (let m = 1; m < P.maxPoise / LIGHT; m++) rect(s, left + 1 + Math.round((30 * m * LIGHT) / P.maxPoise), top + 1, 1, 4, "o");
    if (now === "worn" && w.poise.delayLeft > 0) bar(s, left, top + 7, 32, 3, w.poise.delayLeft / P.regenDelay, "m");
    if (now === "staggered") bar(s, left, top + 7, 32, 3, w.poise.staggerLeft / P.staggerTime, "r");
    if (now === "braced") bar(s, left, top + 7, 32, 3, w.poise.braceLeft / P.braceTime, "s");
    if (w.pop.left > 0) {
      const text = String(w.pop.value);
      digits(s, text, Math.round(w.x) - Math.floor(digitsWidth(text) / 2), top - 8 - Math.floor((30 - w.pop.left) / 6), w.pop.value === 0 ? "u" : "r");
    }

    // times thrown on its back
    panel(s, 3, 3, 34, 13);
    draw(s, turned(sprite("beetle"), 2), 5, 5);
    digits(s, w.flips, 22, 7, "k");
  },

  state: (w) => phase(w.poise, P),

  autoplay(tick, w) {
    const t = tick % 600;
    // three taps, a wait in which nothing comes back, a fourth: it breaks
    if ([20, 40, 60, 150].some((at) => between(t, at, at + 3))) return ["a"];
    // a swing while it lies on its back sweeps it away
    if (between(t, 170, 173)) return ["b"];
    // taps while it is braced do nothing
    if (between(t, 250, 253) || between(t, 290, 293)) return ["a"];
    // on a full bar, one heavy swing breaks it at once
    if (between(t, 380, 383) && phase(w.poise, P) === "steady") return ["b"];
    return [];
  },
};
