/* NPC daily schedules, playable: a village street at dawn. The baker in the green jacket lives on a
   timetable: home at night, the bakery from six, the well at noon, the tavern in the evening. When
   she sets off, where she is on the way, whether she stops, hurries or is put straight in place are
   all this blueprint's reference code. The street, the beekeeper who talks to her, and the clock
   that runs a game hour in four seconds are the demo's own. */

import { type Demo, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, block, bubble, digits, digitsWidth, dither, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, TIMETABLE, dueIndex, initialState, phase, step, whereIs, wrap } from "./reference.ts";

const P = DEFAULT_PARAMS;
const PER_HOUR = 240; // ticks a game hour takes: the demo's clock runs fast, so a day is 96 seconds
const DAWN = 5.5 * PER_HOUR; // where the clock starts, and where sleeping sets it: half past five
const GROUND = 112;
const SPOT: Record<string, number> = { home: 24, bakery: 84, square: 146, tavern: 208 };
const PLACE_INK = { home: "r", bakery: "o", square: "m", tavern: "t" } as const;
const KEEPER_HOME = 120;
const BAKER = { c: "g", y: "w", o: "e" } as const; // the baker: the same figure in a green jacket and a white hat
const NEAR = 16; // pixels between the two at which the beekeeper can talk to her

interface World {
  baker: State;
  /** The clock, in ticks since midnight of the first day. */
  clock: number;
  /** Where the baker was drawn, and her walk cycle. */
  bx: number;
  bphase: number;
  bfacing: number;
  x: number;
  phase: number;
  facing: number;
  /** Ticks left of the beekeeper's wave: the talk button, pressed or held, raises her arm. */
  waving: number;
  days: number;
  /** Ticks left of the dark that shows a night slept through. */
  slept: number;
  tick: number;
}

const hourOf = (w: { clock: number }) => wrap(w.clock / PER_HOUR);

/** Where the baker stands on the street, from where the reference says she is. */
function bakerX(s: State): number {
  const where = whereIs(s);
  return SPOT[where.from] + (SPOT[where.to] - SPOT[where.from]) * where.progress;
}

const BREAD = make(`
..oooo..
.oyyyyo.
oyoyoyyo
oyyyyyyo
.oooooo.
`)[0];

const MUG = make(`
.wwww...
kyyyykkk
kyyyyk.k
kyyyyk.k
kyyyykkk
kkkkkk..
`)[0];

/* an arrow over the place the timetable says she is due at right now */
const DUE = make(`
..kkk..
..kyk..
..kyk..
kkkykkk
.kyyyk.
..kyk..
...k...
`)[0];

function house(s: Parameters<Demo<World>["draw"]>[1], x: number, w: number, h: number, wall: "c" | "d" | "t", roof: "r" | "o" | "h", night: boolean): void {
  const top = GROUND - h;
  rect(s, x, top, w, h, wall);
  rect(s, x, top, w, 1, "k");
  rect(s, x, top, 1, h, "k");
  rect(s, x + w - 1, top, 1, h, "k");
  // the roof, a row at a time from the eaves up: widest where it hangs over the wall, narrowest at the ridge
  for (let r = 0; r < 12; r++) rect(s, x - 3 + r, top - 1 - r, w + 6 - 2 * r, 1, r === 0 || r === 11 ? "k" : roof);
  for (let r = 0; r < 12; r++) rect(s, x - 3 + r - 1, top - 1 - r, 1, 1, "k");
  for (let r = 0; r < 12; r++) rect(s, x + w + 3 - r, top - 1 - r, 1, 1, "k");
  // a door and two windows
  rect(s, x + w / 2 - 4, GROUND - 14, 8, 14, "k");
  rect(s, x + w / 2 - 3, GROUND - 13, 6, 13, "h");
  for (const wx of [x + 4, x + w - 11]) {
    rect(s, wx, top + 6, 7, 7, "k");
    rect(s, wx + 1, top + 7, 5, 5, night ? "y" : "a");
    rect(s, wx + 3, top + 7, 1, 5, "k");
  }
}

function well(s: Parameters<Demo<World>["draw"]>[1], x: number): void {
  rect(s, x - 12, GROUND - 10, 24, 10, "m");
  rect(s, x - 12, GROUND - 10, 24, 2, "e");
  for (let bx = x - 10; bx < x + 12; bx += 6) rect(s, bx, GROUND - 6, 1, 6, "n");
  rect(s, x - 10, GROUND - 30, 2, 20, "t");
  rect(s, x + 8, GROUND - 30, 2, 20, "t");
  // its little roof, widest at the bottom, where it sits on the posts
  for (let r = 0; r < 6; r++) rect(s, x - 14 + r, GROUND - 31 - r, 28 - 2 * r, 1, r === 0 ? "k" : "h");
  rect(s, x - 8, GROUND - 26, 16, 1, "h");
  line(s, x, GROUND - 25, x, GROUND - 19, "k");
  rect(s, x - 2, GROUND - 19, 5, 4, "n");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A village street at dawn with a house, a bakery, a well and a tavern, and a clock with a timeline of the day at the top. A baker in a green jacket and a white hat sets off from her house at a quarter to six and walks to the bakery. The next morning the beekeeper stops her on the way to talk; she stands still, and when the talk ends she hurries on at twice the speed.",
      de: "Eine Dorfstraße im Morgengrauen mit einem Haus, einer Bäckerei, einem Brunnen und einer Schänke, oben eine Uhr und der Tagesplan als Leiste. Eine Bäckerin in grüner Jacke und weißem Hut bricht um Viertel vor sechs von zu Hause auf und geht zur Bäckerei. Am nächsten Morgen hält die Imkerin sie unterwegs für ein Gespräch an; sie bleibt stehen, und als das Gespräch endet, eilt sie doppelt so schnell weiter.",
    },
    caption: {
      en: "Her walk takes a quarter of an hour, so she leaves at 5:45 to be at the bakery at 6:00. A talk stops her where she is; if it made her late she walks twice as fast. A sleep is a jump of more than 2 hours, and she is simply where the timetable says, without walking. One game hour here is four seconds.",
      de: "Ihr Weg dauert eine Viertelstunde, also geht sie um 5:45 los, um um 6:00 in der Bäckerei zu sein. Ein Gespräch hält sie an, wo sie gerade ist; kommt sie dadurch zu spät, geht sie doppelt so schnell. Schlafen ist ein Sprung von mehr als 2 Stunden, und sie steht einfach dort, wo der Plan sie haben will, ohne zu gehen. Eine Spielstunde dauert hier vier Sekunden.",
    },
    try: {
      en: "Walk to her path and hold talk while she is on her way: she stops at once and the clock keeps running past six. Let go and watch her hurry with dust at her heels. Talk only a moment and she walks on at her normal pace. Sleep, and she is at home again, not halfway down the street.",
      de: "Geh zu ihrem Weg und halte Reden gedrückt, während sie unterwegs ist: Sie bleibt sofort stehen, und die Uhr läuft über sechs hinaus. Lass los und sieh, wie sie mit Staub an den Fersen eilt. Rede nur kurz, und sie geht im normalen Tempo weiter. Schlaf, und sie ist wieder zu Hause, nicht mitten auf der Straße.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "talk (hold)", de: "reden (halten)" },
    { buttons: ["b"], en: "sleep until dawn", de: "schlafen bis früh" },
  ],
  posterTicks: 420,

  start: () => {
    const baker = initialState(P, DAWN / PER_HOUR);
    return { baker, clock: DAWN, bx: bakerX(baker), bphase: 0, bfacing: 1, x: KEEPER_HOME, phase: 0, facing: -1, waving: 0, days: 0, slept: 0, tick: 0 };
  },

  step(w, input) {
    let clock = w.clock + 1;
    let x = w.x;
    let days = w.days;
    let move = 0;
    if (input.pressed.b) {
      // sleep until the next dawn: the clock jumps, and she wakes in front of her hive
      clock = (Math.floor(w.clock / (24 * PER_HOUR)) + 1) * 24 * PER_HOUR + DAWN;
      x = KEEPER_HOME;
      days++;
    } else {
      move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
      x = Math.max(8, Math.min(W - 8, x + move));
    }
    const near = Math.abs(x - w.bx) < NEAR;
    const baker = step(w.baker, { hour: clock / PER_HOUR, talking: input.held.a && near && !input.pressed.b }, P);
    const bx = bakerX(baker);
    const moved = bx - w.bx;
    const jumped = Math.abs(moved) > 12;
    return {
      baker,
      clock,
      bx,
      bphase: jumped ? 0 : stepPhase(w.bphase, moved),
      bfacing: baker.talking ? Math.sign(x - bx) || 1 : moved !== 0 ? Math.sign(moved) : w.bfacing,
      x,
      phase: stepPhase(w.phase, move),
      facing: baker.talking ? Math.sign(bx - x) || -1 : move !== 0 ? move : w.facing,
      waving: input.held.a ? 30 : Math.max(0, w.waving - 1),
      days,
      slept: input.pressed.b ? 24 : Math.max(0, w.slept - 1),
      tick: w.tick + 1,
    };
  },

  draw(w, s) {
    const hour = hourOf(w);
    const night = hour < 5 || hour >= 20.5;
    sky(s, night ? "night" : hour < 7 || hour >= 18.5 ? "dusk" : "day", w.tick / 40);
    house(s, 6, 36, 30, "c", "r", night);
    house(s, 66, 36, 32, "d", "o", night);
    draw(s, BREAD, 80, GROUND - 52);
    well(s, SPOT.square);
    house(s, 186, 44, 34, "t", "h", night);
    draw(s, MUG, 205, GROUND - 56);
    block(s, 0, GROUND, W, H - GROUND, "stone");

    const now = phase(w.baker);
    // the beekeeper, and the baker on her timetable
    keeper(s, w.x, GROUND, { phase: w.phase, facing: w.facing, pose: w.x === KEEPER_HOME ? "stand" : "walk", arm: w.waving > 0 ? 2.4 : undefined });
    const walking = now === "walking" || now === "hurrying";
    keeper(s, w.bx, GROUND, { phase: w.bphase, facing: w.bfacing, pose: walking ? "walk" : "stand", colors: BAKER });
    if (now === "hurrying") {
      // dust at her heels and a drop on her brow
      draw(s, sprite("puff", Math.floor(w.tick / 4)), w.bx - 12 * w.bfacing - 3, GROUND - 5);
      draw(s, sprite("drop"), w.bx + 6 * w.bfacing - 2, GROUND - 30);
    }
    if (now === "talking") {
      const mid = (w.bx + w.x) / 2;
      bubble(s, Math.round(mid) - 12, GROUND - 46, 24, 14, mid);
      draw(s, sprite("jar"), Math.round(mid) - 10, GROUND - 44);
      draw(s, BREAD, Math.round(mid) + 1, GROUND - 42);
    }

    // the clock and the day as a timeline: each place its colour, a mark where she sets off, a needle for now
    panel(s, 2, 2, 26, 11);
    const hh = Math.floor(hour);
    const mm = Math.floor((hour - hh) * 60);
    const time = `${hh}:${String(mm).padStart(2, "0")}`;
    digits(s, time, 15 - Math.floor(digitsWidth(time) / 2), 5, "k");
    const X0 = 34;
    const PX = 8; // pixels an hour on the timeline
    panel(s, X0 - 2, 2, 24 * PX + 4, 11);
    TIMETABLE.forEach((entry, i) => {
      const next = TIMETABLE[(i + 1) % TIMETABLE.length].start;
      const from = entry.start * PX;
      const to = (next > entry.start ? next : 24) * PX;
      rect(s, X0 + from, 4, to - from, 7, PLACE_INK[entry.place as keyof typeof PLACE_INK]);
      if (next < entry.start) rect(s, X0, 4, next * PX, 7, PLACE_INK[entry.place as keyof typeof PLACE_INK]);
      // she sets off a walk earlier than the entry starts
      rect(s, X0 + Math.round((entry.start - P.travelHours) * PX), 4, 1, 7, "k");
    });
    if (night) dither(s, X0, 4, 24 * PX, 7, "k", true);
    const needle = X0 + Math.round(hour * PX);
    rect(s, needle - 1, 1, 3, 13, "k");
    rect(s, needle, 2, 1, 11, "w");
    // the place she is due at now, over its building
    const due = TIMETABLE[dueIndex(hour)].place;
    draw(s, DUE, SPOT[due] - 3, 44 + (between(w.tick % 40, 0, 20) ? 0 : 2));
    // a night slept through: dark for a moment
    if (w.slept > 0) dither(s, 0, 15, W, H - 15, "x", w.slept < 12);
  },

  state: (w) => phase(w.baker),

  autoplay(tick, w) {
    // the first morning she walks on time while the beekeeper watches; then sleep
    const t = tick % 420;
    if (t === 150 || t === 419) return ["b"];
    if (t < 150) return [];
    // the second morning: meet her on her way and talk until twenty past six
    if (w.x > 62 && w.baker.talking === false && hourOf(w) < 6) return ["left"];
    if (Math.abs(w.x - w.bx) < NEAR && hourOf(w) < 6.35 && (phase(w.baker) !== "working" || w.baker.talking)) return ["a"];
    return [];
  },
};
