/* Crop farming, playable: one bed by the beehives, three plants that share the bed's fate. Whether
   a seed goes in, how much of the time the soil was wet, when the crop is ripe, when it wilts or
   rots and what a harvest gives are this blueprint's reference code. The bed, the rain, the seed
   bag and the walk home are the demo's own.

   The blueprint counts in game seconds and a crop needs two minutes of wet soil. So that it can be
   watched on a page, the demo's own clock runs 30 times as fast as real time: a tick of 1/60 s
   hands the reference half a second. Nothing here reads the real clock. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dither, disc, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Action, type State, initialState, phase, step } from "./reference.ts";

const FAST = 30; // the demo's clock: game seconds per real second
const DT = TICK * FAST;
const AWAY = 100; // game seconds she stays away when she goes home: one long step
const AWAY_TICKS = 45; // how long the night of that step shows
const GROUND = 108;
const BED = { x: 92, w: 80 };
const PLANTS = [100, 126, 152];
const SEEDS = 9;
/** Rain from this tick to that one of every 25 seconds: the demo's own weather. */
const RAIN = { from: 640, to: 760, cycle: 1500 };

const rows = (text: string) => make(text)[0];
const SPROUT = rows(`
.............
.............
.............
.............
.............
.............
.............
.............
.............
.............
.............
.............
....ll.ll....
.....lgl.....
......g......
......g......
......g......
......g......
`);
const YOUNG = rows(`
.............
.............
.............
.............
.............
.............
.....ll......
....lggl.ll..
.....lgglgl..
..ll..gggl...
.lggl.g......
..lgggg......
....lgg......
......g......
......g.ll...
......ggggl..
......g.ll...
......g......
`);
const TALL = rows(`
......y......
.....yoy.....
......y......
......g......
...ll.g......
..lggggl.....
...ll.g..ll..
......g.lggl.
..ll..gggll..
.lgggggg.....
..ll..g......
......g.ll...
....llgggggl.
...lggg..ll..
....ll.g.....
.......g.....
......gg.....
......g......
`);
const RIPE = rows(`
.............
......l......
.....lgl.....
...rr.g......
..rprrg.rr...
..rrrggrprr..
...rr.g.rrr..
......g......
..ll..ggg....
.lggggg.rr...
..lll.grprr..
......grrr...
....llgg.....
...lggg..ll..
....ll.gggl..
.......g.ll..
......gg.....
......g......
`);
const WILTED = rows(`
.............
.............
.............
.............
.............
.............
.............
.............
...tt........
..t..t.......
.....th......
......t...t..
......t..tt..
.tt...ttt....
..tt..t......
....ttt......
......t......
......t......
`);
const ROTTEN = rows(`
.............
.............
.............
.............
.............
...t.........
..t.t........
....tt.......
...hh.t......
..hkhht.hh...
...hh.t.hkh..
......t..hh..
..tt..tt.....
.t..t.t.t....
......t..t...
....hht......
...hkhh......
......t......
`);
const CAN = rows(`
.kkk.......
k...k......
kbbbbbb...b
bsbbbbbbbbb
bbbbbbb....
bbbbbbb....
`);
const BAG = rows(`
..kk..
.kddk.
kddddk
kdtdtk
kddtdk
.kkkk.
`);
const LEAF = rows(`
ll.ll
.lgl.
..g..
..g..
..g..
`);
const DRY = rows(`
tt...
..t..
..tt.
..t.t
..t..
`);
const CLOCK = rows(`
.kkkkk.
kwwkwwk
kwwkwwk
kwwkkkk
kwwwwwk
.kkkkk.
`);

interface World {
  plot: State;
  tick: number;
  seeds: number;
  picked: number;
  /** The tool in her hand and for how many ticks more: "water", "plant", "pick" or "". */
  doing: { what: "" | "water" | "plant" | "pick"; left: number };
  /** Ticks left to show that picking did nothing. */
  shrug: number;
  /** Ticks left of the night of her walk home, 0 when she is at the bed. */
  away: number;
}

const raining = (tick: number) => tick % RAIN.cycle >= RAIN.from && tick % RAIN.cycle < RAIN.to;

function plant(s: State): ReturnType<typeof rows> | null {
  if (s.plot === "empty") return null;
  if (s.plot === "ripe") return RIPE;
  if (s.plot === "wilted") return s.growth >= DEFAULT_PARAMS.growTime ? ROTTEN : WILTED;
  const share = s.growth / DEFAULT_PARAMS.growTime;
  return share < 0.15 ? null : share < 0.45 ? SPROUT : share < 0.75 ? YOUNG : TALL;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper tends a garden bed in a meadow. She plants seeds and waters them; the soil turns dark while it is wet and the plants grow, then the soil dries and they stop. She waters again, the plants bear red fruit and she picks them. A second crop is left dry, wilts brown, and she pulls it out.",
      de: "Eine Imkerin als Pixel Art pflegt ein Beet auf einer Wiese. Sie sät und gießt; die Erde wird dunkel, solange sie nass ist, und die Pflanzen wachsen, dann trocknet die Erde, und sie bleiben stehen. Sie gießt noch einmal, die Pflanzen tragen rote Früchte, und sie erntet sie. Eine zweite Saat bleibt trocken, welkt braun, und sie reißt sie aus.",
    },
    caption: {
      en: "The clock here runs 30 times fast. A crop needs 120 seconds of wet soil, one watering keeps it wet for 90, and 60 dry seconds wilt it. A ripe crop gives 3 and rots after 180. Going away for 100 seconds is worked out in one step, wet part first.",
      de: "Die Uhr läuft hier 30-mal so schnell. Eine Pflanze braucht 120 Sekunden nasse Erde, einmal Gießen hält 90 Sekunden, und 60 trockene Sekunden lassen sie welken. Reif gibt sie 3 und fault nach 180. 100 Sekunden Abwesenheit werden in einem Schritt gerechnet, zuerst der nasse Teil.",
    },
    try: {
      en: "Water the bare bed and plant a moment later: the seed starts in wet soil. Pick before the fruit is red: nothing happens. Plant on a growing crop: the seed bag keeps its seed. Water once, then go home: the plants grow only for the part of your absence the soil stayed wet.",
      de: "Gieß das leere Beet und säe kurz danach: Der Samen liegt gleich in nasser Erde. Ernte, bevor die Früchte rot sind: Nichts passiert. Säe auf eine wachsende Pflanze: Der Samenbeutel behält seinen Samen. Gieß einmal und geh nach Hause: Die Pflanzen wachsen nur in dem Teil deiner Abwesenheit, in dem die Erde nass blieb.",
    },
  },
  controls: [
    { buttons: ["a"], en: "plant", de: "säen" },
    { buttons: ["b"], en: "water", de: "gießen" },
    { buttons: ["down"], en: "pick or pull out", de: "ernten oder ausreißen" },
    { buttons: ["up"], en: "go home a while", de: "eine Weile heimgehen" },
  ],
  posterTicks: 600,

  start: () => ({ plot: initialState(), tick: 0, seeds: SEEDS, picked: 0, doing: { what: "", left: 0 }, shrug: 0, away: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const rain = raining(tick);
    // the night of the walk home: the long step was done when she left, the clock waits for her
    if (w.away > 0) return { ...w, tick, away: w.away - 1, plot: { ...w.plot, planted: false, harvested: 0 } };
    if (input.pressed.up) {
      const plot = step(w.plot, { action: "none", rain }, DEFAULT_PARAMS, AWAY);
      return { ...w, plot, tick, away: AWAY_TICKS, doing: { what: "", left: 0 }, shrug: 0 };
    }

    let action: Action = "none";
    let doing = { what: w.doing.what, left: Math.max(0, w.doing.left - 1) };
    if (input.pressed.b) {
      action = "water";
      doing = { what: "water", left: 30 };
    } else if (input.pressed.a && w.seeds > 0) {
      action = "plant";
      doing = { what: "plant", left: 16 };
    } else if (input.pressed.down) {
      // her hand pulls at the plants: on a wilted one that clears the bed, on any other it is a harvest
      action = w.plot.plot === "wilted" ? "clear" : "harvest";
      doing = { what: "pick", left: 16 };
    }
    if (doing.left === 0) doing = { what: "", left: 0 };

    const plot = step(w.plot, { action, rain }, DEFAULT_PARAMS, DT);
    // a seed leaves the bag only when the reference says one went in
    const seeds = w.seeds - (plot.planted ? 1 : 0);
    const picked = w.picked + plot.harvested;
    const nothing = action === "harvest" && plot.harvested === 0 && w.plot.plot !== "empty";
    return { plot, tick, seeds, picked, doing, shrug: nothing ? 24 : Math.max(0, w.shrug - 1), away: 0 };
  },

  draw(w, s) {
    const night = w.away > 0;
    const rain = !night && raining(w.tick);
    sky(s, night ? "night" : "meadow", w.tick / 40);
    if (night) disc(s, 200, 22, 7, "c");
    if (rain) {
      rect(s, 0, 0, W, 20, "m");
      for (let x = 0; x < W + 14; x += 14) disc(s, x, 20 + (x % 3), 7, "m");
      for (let i = 0; i < 40; i++) {
        const rx = (i * 37 + w.tick * 2) % W;
        const ry = 30 + ((i * 53 + w.tick * 5) % (GROUND - 30));
        rect(s, rx, ry, 1, 3, "s");
      }
    }
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 8, GROUND - 18);
    draw(s, sprite("hive"), 202, GROUND - 10);
    draw(s, sprite("hive"), 220, GROUND - 10);

    // the bed: dark while wet, pale and cracked while dry
    const wet = w.plot.wetLeft > 0;
    rect(s, BED.x - 2, GROUND - 3, BED.w + 4, 6, "h");
    rect(s, BED.x, GROUND - 2, BED.w, 4, wet ? "h" : "t");
    if (wet) dither(s, BED.x, GROUND - 2, BED.w, 4, "k", true);
    else for (let i = 0; i < 9; i++) rect(s, BED.x + 4 + i * 9, GROUND - 1 + (i % 2), 3, 1, "d");
    const picture = plant(w.plot);
    for (const px of PLANTS) {
      if (picture) draw(s, picture, px - 6, GROUND - 20);
      else if (w.plot.plot === "growing") rect(s, px - 2, GROUND - 4, 5, 2, "t"); // just sown
    }

    // the beekeeper at the bed's end, with what she does
    if (!night) {
      const kx = 78;
      const arm = w.doing.what === "water" ? 1.9 : w.doing.what === "pick" ? 2.4 : undefined;
      keeper(s, kx, GROUND, { pose: w.doing.what === "plant" ? "crouch" : "stand", facing: 1, arm });
      if (w.doing.what === "water") {
        draw(s, CAN, kx + 4, GROUND - 26);
        for (let i = 0; i < 4; i++) draw(s, sprite("drop"), BED.x + 2 + ((w.doing.left * 3 + i * 21) % (BED.w - 6)), GROUND - 22 + ((30 - w.doing.left + i * 4) % 14));
      }
      if (w.shrug > 0) digits(s, "x", kx + 6, GROUND - 34, "r");
    } else {
      // away: how far the clock jumped in one step
      panel(s, 104, 18, 34, 13, "z", "k");
      digits(s, `+${AWAY}`, 108, 22, "c");
    }

    // what the soil and the crop are doing
    const p = DEFAULT_PARAMS;
    panel(s, 88, 40, 90, 34, "c");
    draw(s, sprite("drop"), 92, 44);
    bar(s, 100, 44, 52, 6, w.plot.wetLeft / p.wetTime, "b");
    digits(s, Math.ceil(w.plot.wetLeft - 1e-9), 156, 45, "k");
    draw(s, LEAF, 92, 54);
    const grown = w.plot.plot === "empty" ? 0 : w.plot.growth;
    bar(s, 100, 54, 52, 6, grown / p.growTime, w.plot.plot === "wilted" ? "t" : "g");
    digits(s, Math.floor(grown), 156, 55, "k");
    const rotten = w.plot.plot === "wilted" && w.plot.growth >= p.growTime;
    if ((w.plot.plot === "growing" && w.plot.dryFor > 0) || (w.plot.plot === "wilted" && !rotten)) {
      // dry: the count to wilting
      draw(s, DRY, 92, 64);
      bar(s, 100, 64, 52, 6, w.plot.dryFor / p.witherAfter, "r");
      digits(s, Math.floor(w.plot.dryFor), 156, 65, "r");
    } else if (w.plot.plot === "ripe" || rotten) {
      // ripe: the count to rotting
      draw(s, sprite("apple"), 91, 63);
      bar(s, 100, 64, 52, 6, w.plot.ripeFor / p.rotAfter, "o");
      digits(s, Math.floor(w.plot.ripeFor), 156, 65, "o");
    }

    // the seed bag and the harvest
    panel(s, 3, 3, 52, 14);
    draw(s, BAG, 6, 7);
    digits(s, w.seeds, 15, 8, "k");
    draw(s, sprite("apple"), 28, 5);
    digits(s, w.picked, 38, 8, "k");
    // the clock runs fast
    panel(s, W - 34, 3, 31, 14);
    draw(s, CLOCK, W - 31, 7);
    digits(s, `x${FAST}`, W - 22, 8, "k");
  },

  state: (w) => phase(w.plot),

  autoplay(tick) {
    // sow, water, pick too early, water again when it dried, pick it ripe; sow again into soil that
    // dries out, let it wilt and pull it out
    const at: [number, Button][] = [[10, "a"], [24, "b"], [150, "down"], [240, "b"], [330, "down"], [350, "a"], [570, "down"]];
    const hit = at.find(([t]) => tick >= t && tick < t + 4);
    return hit ? [hit[1]] : [];
  },
};
