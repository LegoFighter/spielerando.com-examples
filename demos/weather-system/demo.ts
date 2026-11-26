/* The weather, playable: a meadow with a hive, under a sky that stays one way for a while and then
   eases into its neighbour. Which kind comes next, how long a spell lasts, how far a change has
   faded in, and what a nap of an hour does are this blueprint's reference code; its chance comes in
   as a fixed list of numbers. The bees, the honey, the storm that blows bees away and the clock that
   runs thirty times faster than real time are the demo's own. */

import { type Demo, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dither, dot, draw, frame, line, panel, pips, rect, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, KINDS, type State, initialState, look, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DT = 0.5; // game seconds a tick: the demo's clock runs 30 times faster, so a spell lasts 3 to 9 seconds
const NAP = 3600; // a nap is an hour of game time in one step
const SEED = 73; // where in the list of numbers the weather's chance starts
const GROUND = 106;
const HIVE_X = 30;
const FLOWERS = 168;
const BEES = 5;

type Ink = Parameters<typeof rect>[5];

interface Bee {
  /** 0 in the hive; from 0 to 1 on the way out, from 1 to 2 on the way back. */
  trip: number;
  /** Whether it reached the flowers in dry weather and carries nectar. */
  loaded: boolean;
  /** Blown away by a storm: gone. */
  lost: boolean;
}

interface World {
  sky: State;
  /** How many changes the weather has made: which numbers of the list come next. */
  changes: number;
  open: boolean;
  bees: Bee[];
  honey: number;
  tick: number;
  /** Ticks left of the beekeeper's raised arm after opening or closing the hive. */
  wave: number;
  /** Ticks left of the shade that shows an hour slept away. */
  napped: number;
}

/** The chance for the next change: two numbers from a fixed list, the same on every run. */
const numbers = (changes: number) => ({ roll: scatter(SEED + 2 * changes), spread: scatter(SEED + 2 * changes + 1) });

const SUN = make(`
...y...
.y.y.y.
..yyy..
yyyyyyy
..yyy..
.y.y.y.
...y...
`)[0];
const CLOUD = make(`
...www...
.wwwwwww.
wwwwwwwww
.wwwwwww.
.........
.........
`)[0];
const RAIN = make(`
...mmm...
.mmmmmmm.
mmmmmmmmm
.mmmmmmm.
..s..s...
.s..s..s.
`)[0];
const STORM = make(`
...nnn...
.nnnnnnn.
nnnnnnnnn
.nnnnynn.
....yy...
...yy....
`)[0];
const ICONS = { clear: SUN, cloudy: CLOUD, rain: RAIN, storm: STORM };
const MOON = make(`
.kkkk.
kyyyk.
kyykk.
kyyk..
kyyykk
kyyyyk
.kkkk.
`)[0];

/** The sky's colour from bright to dark, one for each kind of weather. */
const SKY: Ink[] = ["i", "e", "m", "n"];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A blend of two palette colours as a fine pattern: `share` of the pixels in the second colour. */
function blend(s: Parameters<Demo<World>["draw"]>[1], x: number, y: number, w: number, h: number, a: Ink, b: Ink, share: number): void {
  rect(s, x, y, w, h, a);
  if (share <= 0) return;
  for (let i = 0; i < 16; i++) {
    if (BAYER[i] / 16 >= share) continue;
    for (let py = y + Math.floor(i / 4); py < y + h; py += 4) for (let px = x + (i % 4); px < x + w; px += 4) dot(s, px, py, b);
  }
}

function fresh(): World {
  return { sky: initialState(P), changes: 0, open: true, bees: Array.from({ length: BEES }, () => ({ trip: 0, loaded: false, lost: false })), honey: 0, tick: 0, wave: 0, napped: 0 };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A meadow with a hive under a changing sky. Four small pictures at the top, sun, cloud, rain and storm, have a blue frame that slides only ever to the neighbour. The sky darkens slowly as clouds come, rain falls, and in the storm lightning flashes; the bees fly to the flowers while it is dry, and the beekeeper shuts the hive when the rain begins.",
      de: "Eine Wiese mit einem Bienenstock unter wechselndem Himmel. Oben haben vier kleine Bilder, Sonne, Wolke, Regen und Sturm, einen blauen Rahmen, der immer nur zum Nachbarn gleitet. Der Himmel wird langsam dunkler, wenn Wolken kommen, Regen fällt, und im Sturm zucken Blitze; die Bienen fliegen zu den Blumen, solange es trocken ist, und die Imkerin schließt den Stock, als der Regen beginnt.",
    },
    caption: {
      en: "The sky goes clear, cloudy, rain, storm and back, one neighbour at a time, so a storm always comes after rain. A spell lasts 90 to 270 game seconds and a change fades in over 20; here a game second is a thirtieth of a real one. A nap of an hour makes one change at most, however long it is.",
      de: "Der Himmel geht von klar über bewölkt und Regen zu Sturm und zurück, immer nur zum Nachbarn, also kommt ein Sturm stets nach Regen. Eine Wetterlage dauert 90 bis 270 Spielsekunden, und ein Wechsel blendet über 20 ein; hier ist eine Spielsekunde ein Dreißigstel einer echten. Ein Nickerchen von einer Stunde bringt höchstens einen Wechsel, egal wie lang es ist.",
    },
    try: {
      en: "Keep the hive open and nap until rain comes: the frame at the top moves one step, and the sky darkens over a moment instead of all at once. Shut the hive while it rains and the bees come home; leave it open into a storm and the bees that are out are blown away. Nap again and again: the frame never jumps from sun to storm.",
      de: "Lass den Stock offen und mach Nickerchen, bis Regen kommt: Der Rahmen oben rückt einen Schritt weiter, und der Himmel dunkelt über einen Moment, nicht auf einmal. Schließ den Stock, solange es regnet, und die Bienen kommen heim; lässt du ihn bis in den Sturm offen, werden die Bienen draußen weggeweht. Mach Nickerchen um Nickerchen: Der Rahmen springt nie von Sonne zu Sturm.",
    },
  },
  controls: [
    { buttons: ["a"], en: "open or shut the hive", de: "Stock öffnen, schließen" },
    { buttons: ["b"], en: "nap for an hour", de: "eine Stunde schlafen" },
  ],
  posterTicks: 600,

  start: fresh,

  step(w, input) {
    const nap = input.pressed.b;
    const sky = step(w.sky, numbers(w.changes), P, nap ? NAP : DT);
    const changes = w.changes + (sky.changed ? 1 : 0);
    const open = input.pressed.a ? !w.open : w.open;
    const weights = look(sky);
    const dry = weights.clear + weights.cloudy >= 0.5;
    const storm = weights.storm >= 0.5;
    let honey = w.honey;
    // the bees: out to the flowers and back; only a trip in dry weather brings nectar
    let leaving = false;
    let bees = w.bees.map((bee): Bee => {
      if (bee.lost) return bee;
      if (bee.trip === 0) {
        if (!open || leaving || w.tick % 24 !== 0) return bee;
        leaving = true;
        return { trip: 0.01, loaded: false, lost: false };
      }
      if (storm) return { ...bee, lost: true };
      let trip = bee.trip + 1 / 70;
      let loaded = bee.loaded;
      if (bee.trip < 1 && trip >= 1) loaded = dry;
      // a shut hive calls them home: turn round where they are
      if (!open && trip < 1) trip = 2 - trip;
      if (trip >= 2) {
        if (loaded) honey++;
        return { trip: 0, loaded: false, lost: false };
      }
      return { trip, loaded, lost: false };
    });
    // a clear sky after a change: a lost bee finds its way back
    if (sky.changed && sky.kind === "clear") {
      const gone = bees.findIndex((bee) => bee.lost);
      if (gone >= 0) bees = bees.map((bee, i) => (i === gone ? { trip: 0, loaded: false, lost: false } : bee));
    }
    return { sky, changes, open, bees, honey, tick: w.tick + 1, wave: input.pressed.a ? 20 : Math.max(0, w.wave - 1), napped: nap ? 30 : Math.max(0, w.napped - 1) };
  },

  draw(w, s) {
    const weights = look(w.sky);
    // how dark the sky is: 0 clear to 3 storm, in between while a change fades in
    const dark = weights.cloudy + 2 * weights.rain + 3 * weights.storm;
    const base = Math.min(2, Math.floor(dark));
    blend(s, 0, 0, W, GROUND, SKY[base], SKY[base + 1], dark - base);
    // the sun, behind the clouds, as long as some of the clear sky is left
    if (weights.clear > 0) {
      for (let y = -10; y <= 10; y++) {
        for (let x = -10; x <= 10; x++) {
          const d = x * x + y * y;
          if (d > 90 || BAYER[((y + 12) % 4) * 4 + ((x + 12) % 4)] / 16 >= weights.clear) continue;
          dot(s, 200 + x, 30 + y, d > 56 ? "o" : "y");
        }
      }
    }
    // far hills
    for (let x = 0; x < W; x += 1) {
      const top = Math.round(GROUND - 16 + Math.sin(x / 27 + 1) * 6 + Math.sin(x / 11) * 2);
      rect(s, x, top, 1, GROUND - top, dark < 1.5 ? "l" : dark < 2.5 ? "n" : "z");
    }
    // clouds come in one by one as the cover grows, darker the wetter it is
    const cover = 1 - weights.clear;
    const cloudInk: Ink = dark < 1.5 ? "w" : dark < 2.5 ? "e" : "m";
    const underInk: Ink = dark < 1.5 ? "e" : dark < 2.5 ? "m" : "n";
    for (let i = 0; i < 9; i++) {
      if (scatter(i + 900) >= cover) continue;
      const cw = 26 + Math.floor(scatter(i + 910) * 24);
      const cx = ((Math.floor(scatter(i + 920) * (W + 60)) + Math.floor(w.tick / (9 + (i % 3) * 3)) * (weights.storm > 0.5 ? 3 : 1)) % (W + 60)) - 40;
      const cy = 6 + Math.floor(scatter(i + 930) * 40);
      rect(s, cx + 6, cy, cw - 14, 4, cloudInk);
      rect(s, cx, cy + 4, cw, 6, cloudInk);
      rect(s, cx + 2, cy + 10, cw - 4, 2, underInk);
    }
    // lightning in a storm, now and then
    if (weights.storm > 0.6 && between(w.tick % 97, 0, 4)) {
      dither(s, 0, 0, W, GROUND, "w", true);
      const bx = 60 + Math.floor(scatter(Math.floor(w.tick / 97)) * 120);
      line(s, bx, 0, bx - 6, 30, "y");
      line(s, bx - 6, 30, bx + 4, 34, "y");
      line(s, bx + 4, 34, bx - 4, GROUND - 20, "y");
    }

    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 104, GROUND - 18);
    for (let i = 0; i < 4; i++) draw(s, sprite("flower"), FLOWERS - 16 + i * 11, GROUND - 7 + (i % 2));
    // the hive on its stand; shut, a plank is across the entrance
    rect(s, HIVE_X - 5, GROUND - 6, 2, 6, "h");
    rect(s, HIVE_X + 7, GROUND - 6, 2, 6, "h");
    draw(s, sprite("hive"), HIVE_X - 7, GROUND - 16);
    if (!w.open) rect(s, HIVE_X - 3, GROUND - 10, 8, 3, "t");
    keeper(s, HIVE_X + 24, GROUND, { pose: "stand", facing: -1, arm: w.wave > 0 ? 2.4 : undefined });

    // rain: more drops the wetter it is, blown sideways in a storm
    const wet = weights.rain + weights.storm;
    const slant = weights.storm > 0.5 ? 3 : 1;
    const drops = Math.round(wet * 44 + weights.storm * 30);
    for (let i = 0; i < drops; i++) {
      const dx = Math.floor(scatter(i + 3000) * (W + 40));
      const dy = (Math.floor(scatter(i + 4000) * H) + w.tick * 4) % (GROUND + 10);
      const x = (dx - Math.floor((dy * slant) / 4) + W + 40) % (W + 40) - 20;
      line(s, x, dy - 10, x - slant, dy - 6, "s");
    }

    // the bees: out over the meadow and back; with nectar they glow
    w.bees.forEach((bee, i) => {
      if (bee.lost || bee.trip === 0) return;
      const t = bee.trip < 1 ? bee.trip : 2 - bee.trip;
      const x = HIVE_X + (FLOWERS - HIVE_X) * t;
      const y = GROUND - 26 - Math.sin(t * Math.PI) * 26 + Math.sin(w.tick / 6 + i) * 3;
      draw(s, sprite("bee", Math.floor(w.tick / 3) + i), x - 3, y, { flip: bee.trip >= 1 });
      if (bee.loaded) dot(s, x, y + 5, "y");
    });

    // a nap: a moon over the beekeeper for a moment
    if (w.napped > 0) draw(s, MOON, HIVE_X + 20, GROUND - 40 - Math.floor((30 - w.napped) / 6));

    // the four kinds, the frame where the sky is between them, and how far through its spell it is
    panel(s, 2, 2, 62, 17);
    KINDS.forEach((kind, i) => draw(s, ICONS[kind], 5 + i * 15, 5));
    const at = weights.cloudy + 2 * weights.rain + 3 * weights.storm;
    frame(s, Math.round(3 + at * 15), 3, 13, 10, "b");
    bar(s, 5, 14, 56, 4, Math.min(1, w.sky.age / w.sky.duration), "b", "d");
    if (phase(w.sky) !== w.sky.previous && w.sky.fade < 1) bar(s, 5, 14, 56, 4, w.sky.fade, "o", "d");
    // honey, and the bees of the hive
    panel(s, W - 50, 2, 48, 17);
    draw(s, sprite("jar"), W - 47, 5);
    digits(s, w.honey, W - 36, 7, "k");
    pips(s, W - 24, 7, BEES, w.bees.filter((bee) => !bee.lost).length, "y", "n", 2);
  },

  state: (w) => phase(w.sky),

  autoplay(tick, w) {
    // nap through the weather one change at a time; shut the hive when it rains, open it when it clears
    const t = tick % 600;
    if ([70, 160, 250, 340, 420, 500].includes(t)) return ["b"];
    const wet = look(w.sky).rain + look(w.sky).storm;
    if (w.open && wet > 0.2 && t % 6 === 0) return ["a"];
    if (!w.open && w.sky.kind === "clear" && w.sky.fade > 0.5 && t % 6 === 0) return ["a"];
    return [];
  },
};
