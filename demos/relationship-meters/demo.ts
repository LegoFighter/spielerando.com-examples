/* Relationship meters, playable: the beekeeper throws flowers over the fence to her neighbour, or sends
   a wasp, and sleeps through the night. How far the meter moves, where the daily gain stops, which mood
   the neighbour is in and how far the night pulls the meter back toward the middle all come from this
   blueprint's reference code. The flowers, the wasps and the cottage are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, disc, dither, dot, draw, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, LIMIT, type State, initialState, phase, step } from "./reference.ts";

const GROUND = 112;
const ME = 62; // the player's beekeeper
const HER = 152; // the neighbour
const FLIGHT = 18; // ticks a flower or a wasp is in the air
const NIGHT = 36; // ticks a night takes on screen
const GIFT = 8; // what a flower is worth before the daily limit: the demo's own
const STING = 20; // what a wasp costs: the demo's own; losses are never capped
const ZERO = 120; // the meter's middle: one pixel for one unit, -100 at 20 and 100 at 220
const NEIGHBOUR = { c: "p", y: "l", o: "g", b: "v", u: "v", d: "p" } as const;

const MOON = make(`
..eee.
.eew..
eew...
eew...
eew...
.eew..
..eee.
`)[0];

interface World {
  meter: State;
  tick: number;
  day: number;
  /** A flower or a wasp on its way to her, and how far it has come in ticks. */
  flight: { kind: "flower" | "wasp"; t: number } | null;
  /** Ticks into the night, or -1 by day. */
  night: number;
  /** The last change over her head, and how long it still shows. */
  pop: { value: number; left: number; refused: boolean; night: boolean };
  /** A refused flower falling to the ground, ticks left. */
  dropped: number;
}

/** The buttons the poster taps: three flowers on the first day (the third is refused), two the next to make
    her friendly, three wasps to turn her away, two flowers back to neutral, one more, then nights until the
    meter is home. */
const SCRIPT: [number, Button][] = [
  [12, "a"], [36, "a"], [60, "a"], [96, "down"],
  [140, "a"], [164, "a"], [230, "b"], [254, "b"], [278, "b"], [310, "down"],
  [352, "a"], [376, "a"], [404, "down"],
  [446, "a"], [474, "down"], [514, "down"], [554, "down"], [594, "down"], [634, "down"],
];

const mood = (w: World) => phase(w.meter);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a garden fence and throws flowers to her neighbour in a pink jacket, then sends wasps at her. A long bar at the top shows how much the neighbour likes her, from left to right. The neighbour waves with a heart over her head when the bar passes the right line, turns her back with a lightning bolt when it passes the left one, and the night sky comes and goes between days.",
      de: "Eine Imkerin als Pixel Art steht am Gartenzaun und wirft ihrer Nachbarin in rosa Jacke Blumen zu, dann schickt sie Wespen zu ihr. Ein langer Balken oben zeigt, wie sehr die Nachbarin sie mag, von links nach rechts. Die Nachbarin winkt mit einem Herz über dem Kopf, wenn der Balken die rechte Linie überschreitet, dreht sich mit einem Blitz weg, wenn er die linke überschreitet, und zwischen den Tagen kommt und geht der Nachthimmel.",
    },
    caption: {
      en: "One pixel of the bar is one point, from -100 to 100. She turns friendly at 30 and stays friendly down to 20, the dotted line; the same mirrored below zero. Gains stop at 15 a day, losses never stop, and a night without contact pulls the bar 2 back toward the middle, never past it.",
      de: "Ein Pixel des Balkens ist ein Punkt, von -100 bis 100. Freundlich wird sie bei 30 und bleibt es bis hinunter auf 20, die gepunktete Linie; unter null genauso gespiegelt. Gewinne enden bei 15 am Tag, Verluste nie, und eine Nacht ohne Kontakt zieht den Balken um 2 zur Mitte zurück, nie darüber hinaus.",
    },
    try: {
      en: "Throw three flowers on one day: the first gives 8, the second only 7, the third 0, and the small bar under the meter is empty. One wasp takes 20 at once, no limit. Turn her away at -30, then throw two flowers: at -22 she still shows her back, and only at -15 does she face you again.",
      de: "Wirf an einem Tag drei Blumen: Die erste bringt 8, die zweite nur 7, die dritte 0, und der kleine Balken unter der Anzeige ist leer. Eine Wespe nimmt 20 auf einmal, ohne Grenze. Treib sie auf -30, dann wirf zwei Blumen: Bei -22 zeigt sie dir noch den Rücken, erst bei -15 schaut sie dich wieder an.",
    },
  },
  controls: [
    { buttons: ["a"], en: "throw a flower", de: "Blume werfen" },
    { buttons: ["b"], en: "send a wasp", de: "Wespe schicken" },
    { buttons: ["down"], en: "sleep a night", de: "eine Nacht schlafen" },
  ],
  posterTicks: 678,

  start: () => ({ meter: initialState(DEFAULT_PARAMS), tick: 0, day: 1, flight: null, night: -1, pop: { value: 0, left: 0, refused: false, night: false }, dropped: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    let { meter, day, flight, night, pop, dropped } = w;
    pop = { ...pop, left: Math.max(0, pop.left - 1) };
    dropped = Math.max(0, dropped - 1);
    if (night >= 0) {
      night++;
      if (night === NIGHT / 2) {
        // a day goes by: the reference decides how far the meter fades, and whether today's contact pauses it
        meter = step(meter, { kind: "days", count: 1 }, DEFAULT_PARAMS);
        day++;
        pop = { value: meter.applied, left: 40, refused: false, night: true };
      }
      if (night >= NIGHT) night = -1;
    } else if (flight) {
      flight = { ...flight, t: flight.t + 1 };
      if (flight.t >= FLIGHT) {
        meter = step(meter, { kind: "deed", amount: flight.kind === "flower" ? GIFT : -STING }, DEFAULT_PARAMS);
        const refused = flight.kind === "flower" && meter.applied === 0;
        pop = { value: meter.applied, left: 40, refused, night: false };
        if (refused) dropped = 24;
        flight = null;
      }
    } else if (input.pressed.a) flight = { kind: "flower", t: 0 };
    else if (input.pressed.b) flight = { kind: "wasp", t: 0 };
    else if (input.pressed.down) night = 0;
    return { meter, tick, day, flight, night, pop, dropped };
  },

  draw(w, s) {
    const dark = w.night >= 0 && w.night > 4 && w.night < NIGHT - 4;
    if (dark) {
      sky(s, "night");
      draw(s, MOON, 40, 34);
    } else sky(s, "day", w.tick / 50);
    // her cottage and her flower bed behind the fence
    rect(s, 176, 66, 56, 46, dark ? "n" : "d");
    for (let i = 0; i < 6; i++) rect(s, 172 + i * 5, 60 - i * 3, 64 - i * 10, 3, dark ? "h" : "t");
    draw(s, sprite("door"), 210, GROUND - 18);
    rect(s, 184, 76, 10, 9, dark ? "y" : "s");
    rect(s, 188, 76, 1, 9, "k");
    block(s, 0, GROUND, W, H - GROUND, "grass");
    for (let x = 104; x < 238; x += 7) {
      rect(s, x, GROUND - 12, 3, 12, dark ? "n" : "c");
      dot(s, x + 1, GROUND - 13, dark ? "n" : "c");
    }
    rect(s, 104, GROUND - 9, 134, 2, dark ? "n" : "c");
    for (let i = 0; i < 4; i++) draw(s, sprite("flower"), 182 + i * 13 + Math.floor(scatter(i) * 4), GROUND - 7);

    // the two of them; her mood is how she stands: a wave, a plain look, her back
    keeper(s, ME, GROUND, { pose: "stand", facing: 1, arm: w.flight && w.flight.t < 6 ? 2.6 : undefined });
    const now = mood(w);
    const wave = now === "friendly" ? 2.4 + Math.sin(w.tick / 5) * 0.5 : undefined;
    keeper(s, HER, GROUND, { pose: "stand", facing: now === "unfriendly" ? 1 : -1, colors: NEIGHBOUR, arm: wave });
    // her mood in a bubble: a heart, a flat line, a lightning bolt
    panel(s, HER - 8, 64, 17, 14, "w");
    rect(s, HER - 1, 77, 3, 1, "w");
    dot(s, HER, 78, "k");
    if (now === "friendly") draw(s, sprite("heart"), HER - 3, 68);
    else if (now === "unfriendly") draw(s, sprite("bolt"), HER - 2, 67);
    else rect(s, HER - 3, 70, 7, 2, "m");

    if (w.flight) {
      const share = w.flight.t / FLIGHT;
      const x = ME + 6 + (HER - ME - 12) * share;
      const y = GROUND - 22 - Math.sin(share * Math.PI) * 26;
      if (w.flight.kind === "flower") draw(s, sprite("flower"), x - 2, y);
      else draw(s, sprite("wasp", Math.floor(w.tick / 4)), x - 5, y);
    }
    if (w.dropped > 0) draw(s, sprite("flower"), HER - 12, GROUND - 7 - Math.min(14, Math.floor(w.dropped / 2) * 1));

    if (w.pop.left > 0) {
      const v = w.pop.value;
      const text = v > 0 ? `+${v}` : String(v);
      const ink = w.pop.night ? "s" : w.pop.refused || v === 0 ? "m" : v > 0 ? "g" : "r";
      digits(s, text, HER - Math.floor(digitsWidth(text) / 2), 56 - Math.floor((40 - w.pop.left) / 8), ink);
    }

    // the meter: one pixel a point, the lines where a mood is entered (solid) and left (dotted)
    panel(s, 2, 2, W - 4, 32);
    const v = w.meter.value;
    rect(s, ZERO - LIMIT, 13, 2 * LIMIT + 1, 7, "k");
    rect(s, ZERO - LIMIT + 1, 14, 2 * LIMIT - 1, 5, "c");
    dither(s, ZERO - LIMIT + 1, 14, LIMIT - DEFAULT_PARAMS.enterAt, 5, "p");
    dither(s, ZERO + DEFAULT_PARAMS.enterAt + 1, 14, LIMIT - DEFAULT_PARAMS.enterAt - 1, 5, "l");
    const fillFrom = Math.min(ZERO, ZERO + v);
    rect(s, fillFrom, 15, Math.abs(v) + 1, 3, v > 0 ? "g" : v < 0 ? "r" : "m");
    for (const side of [-1, 1]) {
      rect(s, ZERO + side * DEFAULT_PARAMS.enterAt, 11, 1, 11, "k");
      const leave = ZERO + side * (DEFAULT_PARAMS.enterAt - DEFAULT_PARAMS.tierGap);
      for (let y = 11; y < 22; y += 2) dot(s, leave, y, "k");
    }
    rect(s, ZERO, 21, 1, 2, "m");
    draw(s, sprite("bolt"), 8, 13);
    draw(s, sprite("heart"), 225, 14);
    // the marker and the value
    const mx = ZERO + v;
    rect(s, mx - 2, 7, 5, 1, "k");
    rect(s, mx - 1, 8, 3, 1, "k");
    dot(s, mx, 9, "k");
    const label = String(v);
    digits(s, label, Math.max(6, Math.min(W - 8 - digitsWidth(label), mx - Math.floor(digitsWidth(label) / 2))), 24, "k");

    // the day, and what is left of today's gain
    disc(s, 10, 27, 2, "y");
    digits(s, w.day, 15, 25, "k");
    draw(s, sprite("flower"), 176, 24);
    bar(s, 183, 26, DEFAULT_PARAMS.dailyGainLimit + 2, 5, (DEFAULT_PARAMS.dailyGainLimit - w.meter.gainedToday) / DEFAULT_PARAMS.dailyGainLimit, "l");
  },

  state: (w) => mood(w),

  autoplay(tick) {
    const hit = SCRIPT.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};
