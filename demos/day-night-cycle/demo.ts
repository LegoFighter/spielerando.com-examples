/* Day-night cycle, playable: a cottage, a honey stall and two hives under one clock. The hour, the
   light, the part of the day, the day count, which scheduled things happen, sleeping until sunrise
   and pausing are this blueprint's reference code (its `reduce`). The village, its schedule (when
   the stall opens, when the lamps light, a jar filled at midnight) and the pictures are the demo's own.

   The blueprint's day lasts 600 real seconds. So that a whole day fits on a page, the demo hands the
   reference 50 seconds of its own clock on every tick of 1/60 s: a day takes 12 seconds here, an hour
   half a second. Nothing reads the real clock. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, disc, dither, draw, frame, line, panel, rect, ring, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Entry, type PhaseId, type State, initialState, phase, phaseAt, reduce } from "./reference.ts";

const FAST = 50; // seconds of the demo's clock on each tick of 1/60 s
const GROUND = 112;
const START_HOUR = 8;
/** The village's own schedule: each fires once every time the clock passes its hour. */
const SCHEDULE: Entry[] = [
  { id: "stall-opens", hour: 9 },
  { id: "stall-closes", hour: 17 },
  { id: "lamps-on", hour: 19.5 },
  { id: "lamps-off", hour: 6.5 },
  { id: "jar-filled", hour: 0 },
];
const MARK: Record<string, "r" | "y" | "n" | "o"> = { "stall-opens": "r", "stall-closes": "r", "lamps-on": "y", "lamps-off": "n", "jar-filled": "o" };
/** The day as a strip at the top: 9 pixels an hour. */
const STRIP = { x: 12, y: 9, hour: 9, h: 6 };
const PART: Record<PhaseId, "x" | "q" | "i" | "p"> = { night: "x", dawn: "q", day: "i", dusk: "p" };
const STALL = 100;
const LAMPS = [76, 168];

const CALENDAR = make(`
.k...k.
kkkkkkk
krrrrrk
kwwwwwk
kwkwkwk
kwwwwwk
kkkkkkk
`)[0];

interface World {
  clock: State;
  tick: number;
  stall: boolean;
  lamps: boolean;
  jars: number;
  /** Things the schedule just did, with ticks left to show it: by id. */
  pops: { id: string; left: number }[];
  /** The last sleep: from which hour to which, and for how long its jump still shows. */
  slept: { from: number; to: number; left: number };
  /** Ticks left to show that sleep was refused. */
  shrug: number;
}

const stripX = (hour: number) => STRIP.x + hour * STRIP.hour;
const clockText = (hour: number) => {
  const minutes = Math.floor(hour * 60 + 1e-6);
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h < 10 ? "0" : ""}${h}:${m < 10 ? "0" : ""}${m}`;
};

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art village of a cottage, a honey stall and two hives goes through a whole day. The sun crosses the sky, the stall opens and closes, the sky turns pink and dark and the lamps light. At night the beekeeper sleeps, the marker on the strip of the day at the top jumps to sunrise, and the day count goes up by one.",
      de: "Ein Dorf als Pixel Art mit Häuschen, Honigstand und zwei Bienenstöcken erlebt einen ganzen Tag. Die Sonne zieht über den Himmel, der Stand öffnet und schließt, der Himmel wird rosa und dunkel, und die Laternen gehen an. Nachts schläft die Imkerin, die Marke auf dem Tagesstreifen oben springt zum Sonnenaufgang, und der Tageszähler steigt um eins.",
    },
    caption: {
      en: "One clock decides everything: sunrise at 6, sunset at 20, an hour and a half of dawn and dusk, and the light eased in between. Here a day takes 12 seconds instead of 600. Sleep only works at night, jumps to 6, and the midnight jar still gets filled.",
      de: "Eine Uhr entscheidet alles: Sonnenaufgang um 6, Sonnenuntergang um 20, eineinhalb Stunden Dämmerung, und das Licht dazwischen weich übergeblendet. Ein Tag dauert hier 12 Sekunden statt 600. Schlafen geht nur nachts, springt auf 6 Uhr, und das Glas um Mitternacht wird trotzdem gefüllt.",
    },
    try: {
      en: "Try to sleep at noon: a red cross, nothing changes. Sleep at 22:00: the clock jumps to 06:00, the day count goes up, and the jars on the stall are one more, because the midnight on the way still counted. Sleep at 03:00: no extra day. Pause before 9 and the stall stays shut until you go on.",
      de: "Versuch mittags zu schlafen: ein rotes Kreuz, nichts ändert sich. Schlaf um 22:00: Die Uhr springt auf 06:00, der Tageszähler steigt, und auf dem Stand steht ein Glas mehr, weil die Mitternacht dazwischen trotzdem zählte. Schlaf um 03:00: kein Tag mehr. Halt vor 9 an, und der Stand bleibt zu, bis du weitermachst.",
    },
  },
  controls: [
    { buttons: ["a"], en: "sleep", de: "schlafen" },
    { buttons: ["b"], en: "pause or go on", de: "anhalten, weiter" },
  ],
  posterTicks: 522,

  start: () => ({ clock: initialState(DEFAULT_PARAMS, START_HOUR, SCHEDULE), tick: 0, stall: false, lamps: false, jars: 2, pops: [], slept: { from: 0, to: 0, left: 0 }, shrug: 0 }),

  step(w, input) {
    let clock = w.clock;
    const fired: string[] = [];
    let { slept, shrug } = w;
    if (input.pressed.b) clock = reduce(clock, { type: clock.paused ? "resume" : "pause" }, DEFAULT_PARAMS);
    if (input.pressed.a) {
      const before = clock.time;
      clock = reduce(clock, { type: "sleep" }, DEFAULT_PARAMS);
      if (clock.outcome === "refused") shrug = 30;
      else {
        fired.push(...clock.fired);
        slept = { from: before, to: clock.time, left: 70 };
      }
    }
    clock = reduce(clock, { type: "tick", dt: TICK * FAST }, DEFAULT_PARAMS);
    fired.push(...clock.fired);

    // what the schedule did, in the order the clock passed it
    let { stall, lamps, jars } = w;
    for (const id of fired) {
      if (id === "stall-opens") stall = true;
      if (id === "stall-closes") stall = false;
      if (id === "lamps-on") lamps = true;
      if (id === "lamps-off") lamps = false;
      if (id === "jar-filled") jars++;
    }
    const pops = [...w.pops.map((p) => ({ ...p, left: p.left - 1 })).filter((p) => p.left > 0), ...fired.map((id) => ({ id, left: 40 }))];
    return { clock, tick: w.tick + 1, stall, lamps, jars, pops, slept: { ...slept, left: Math.max(0, slept.left - 1) }, shrug: Math.max(0, shrug - 1) };
  },

  draw(w, s) {
    const c = w.clock;
    const hour = c.time;
    const light = c.light;
    // what moves in the picture (clouds, bees, the glow) follows the clock, so it stops when the clock does
    const anim = (c.day * 24 + hour) * 30;
    sky(s, light >= 0.7 ? "day" : light >= 0.25 ? "dusk" : "night", anim / 50);
    // the sun from sunrise to sunset, the moon through the night
    const u = (hour - DEFAULT_PARAMS.sunrise) / (DEFAULT_PARAMS.sunset - DEFAULT_PARAMS.sunrise);
    // both rise and set behind the ground, which is drawn after them
    if (u >= 0 && u <= 1) disc(s, 20 + u * 200, GROUND + 8 - Math.sin(Math.PI * u) * 88, 6, "y");
    const v = ((hour - DEFAULT_PARAMS.sunset + 24) % 24) / (24 - DEFAULT_PARAMS.sunset + DEFAULT_PARAMS.sunrise);
    if (v < 1) {
      const mx = 20 + v * 200;
      const my = GROUND + 8 - Math.sin(Math.PI * v) * 80;
      disc(s, mx, my, 5, "c");
      disc(s, mx + 3, my - 2, 4, light >= 0.25 ? "q" : "x");
    }
    block(s, 0, GROUND, W, H - GROUND, "grass");

    // the cottage
    rect(s, 14, GROUND - 22, 34, 22, "c");
    for (let i = 0; i < 12; i++) rect(s, 10 + i, GROUND - 22 - i, 42 - i * 2, 1, "r");
    rect(s, 20, GROUND - 13, 8, 13, "t");
    rect(s, 34, GROUND - 16, 9, 8, "k");
    rect(s, 35, GROUND - 15, 7, 6, w.lamps ? "y" : light >= 0.5 ? "a" : "n");
    // the stall: an awning and jars while open, boards while shut
    rect(s, STALL, GROUND - 26, 2, 26, "h");
    rect(s, STALL + 46, GROUND - 26, 2, 26, "h");
    rect(s, STALL, GROUND - 10, 48, 10, "t");
    rect(s, STALL, GROUND - 10, 48, 1, "h");
    if (w.stall) {
      for (let i = 0; i < 6; i++) rect(s, STALL - 2 + i * 9, GROUND - 32, 9, 6, i % 2 === 0 ? "r" : "w");
      for (let i = 0; i < Math.min(5, w.jars); i++) draw(s, sprite("jar"), STALL + 2 + i * 9, GROUND - 19);
    } else {
      rect(s, STALL - 2, GROUND - 30, 52, 4, "h");
      for (let i = 0; i < 5; i++) rect(s, STALL + 2 + i * 9, GROUND - 21, 8, 11, i % 2 === 0 ? "t" : "h");
    }
    draw(s, sprite("hive"), 190, GROUND - 10);
    draw(s, sprite("hive"), 212, GROUND - 10);
    draw(s, sprite("tree"), 220, GROUND - 30);
    keeper(s, 62, GROUND, { pose: "stand", facing: 1 });

    // the dark: thin at dawn and dusk, thick at night; lit things are drawn after it
    if (light < 0.25) dither(s, 0, GROUND - 40, W, H - GROUND + 40, "x");
    else if (light < 0.7) dither(s, 0, GROUND - 40, W, H - GROUND + 40, "x", true);
    if (w.lamps) rect(s, 35, GROUND - 15, 7, 6, "y");
    for (const lx of LAMPS) {
      rect(s, lx, GROUND - 24, 1, 24, "k");
      rect(s, lx - 2, GROUND - 29, 5, 6, "k");
      rect(s, lx - 1, GROUND - 28, 3, 4, w.lamps ? "y" : "n");
      if (w.lamps) ring(s, lx, GROUND - 26, 6 + (Math.floor(anim / 12) % 2), "o", true);
    }
    // bees out while it is light
    if (light >= 0.7) {
      for (let i = 0; i < 4; i++) {
        const t = anim / 40 + scatter(i + 3) * 6;
        draw(s, sprite("bee", Math.floor(anim / 3) + i), 200 + Math.cos(t * (1 + i * 0.3)) * 26 - 3, GROUND - 26 + Math.sin(t * 1.7) * 10, { flip: Math.sin(t) > 0 });
      }
    }
    // what the schedule just did, at the thing it did it to
    for (const p of w.pops) {
      const at = p.id.startsWith("stall") ? [STALL + 20, GROUND - 44] : p.id.startsWith("lamps") ? [LAMPS[0] - 3, GROUND - 40] : [STALL + 40, GROUND - 44];
      draw(s, sprite("star"), at[0], at[1] - Math.floor((40 - p.left) / 5));
    }
    if (w.shrug > 0) digits(s, "x", 66, GROUND - 32, "r");

    // the day as a strip: night, dawn, day and dusk; the scheduled hours as marks above it, the hour below
    panel(s, STRIP.x - 4, 2, 24 * STRIP.hour + 8, 26, "c");
    for (let h = 0; h < 24 * 4; h++) rect(s, stripX(h / 4), STRIP.y, STRIP.hour / 4 + 1, STRIP.h, PART[phaseAt(h / 4, DEFAULT_PARAMS)]);
    if (w.slept.left > 0) {
      // the hours the last sleep jumped over, shaded for a moment
      const to = w.slept.to < w.slept.from ? w.slept.to + 24 : w.slept.to;
      for (let h = w.slept.from; h < to; h += 0.25) dither(s, stripX(h % 24), STRIP.y, STRIP.hour / 4 + 1, STRIP.h, "v");
    }
    frame(s, STRIP.x - 1, STRIP.y - 1, 24 * STRIP.hour + 2, STRIP.h + 2, "k");
    for (const e of SCHEDULE) {
      const lit = w.pops.some((p) => p.id === e.id && p.left % 8 < 4);
      rect(s, stripX(e.hour) - 1, STRIP.y - 5, 3, 3, lit ? "w" : MARK[e.id]);
      if (lit) frame(s, stripX(e.hour) - 2, STRIP.y - 6, 5, 5, "k");
    }
    const px = Math.round(stripX(hour));
    line(s, px, STRIP.y - 1, px, STRIP.y + STRIP.h, "k");
    rect(s, px - 1, STRIP.y + STRIP.h + 1, 3, 2, "k");
    digits(s, clockText(hour), STRIP.x, STRIP.y + STRIP.h + 4, "k");
    if (c.paused && Math.floor(w.tick / 10) % 2 === 0) {
      rect(s, STRIP.x + 24, STRIP.y + STRIP.h + 4, 2, 5, "r");
      rect(s, STRIP.x + 28, STRIP.y + STRIP.h + 4, 2, 5, "r");
    }
    draw(s, sprite("jar"), STRIP.x + 24 * STRIP.hour - 44, STRIP.y + STRIP.h + 2);
    digits(s, w.jars, STRIP.x + 24 * STRIP.hour - 34, STRIP.y + STRIP.h + 4, "k");
    draw(s, CALENDAR, STRIP.x + 24 * STRIP.hour - 20, STRIP.y + STRIP.h + 3);
    digits(s, c.day, STRIP.x + 24 * STRIP.hour - 11, STRIP.y + STRIP.h + 4, "k");
  },

  state: (w) => phase(w.clock),

  autoplay(tick) {
    // try to sleep by day (refused), pause a moment before the evening, then sleep at 22:00
    const at: [number, Button][] = [[60, "a"], [150, "b"], [192, "b"], [462, "a"]];
    const hit = at.find(([t]) => tick >= t && tick < t + 4);
    return hit ? [hit[1]] : [];
  },
};
