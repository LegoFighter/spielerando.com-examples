/* Item rarity, playable: at a stall at the village fair the beekeeper draws swords from a lucky barrel.
   The bar over the stall shows the odds of the five tiers, grey to gold, and a needle stops where the
   roll lands. Clover charms add luck and tilt the bar toward the rare end, but only up to a point. Which
   tier a roll gives, what the odds are at each luck and how strong each tier is are this blueprint's
   reference code. The barrel, the dice and the pictures are the demo's own. */

import { type Button, type Demo, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, type Pixels, block, digits, digitsWidth, draw, panel, pips, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, TIERS, type State, chances, effectiveLuck, initialState, powerOf, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 116;
/** What a common sword is worth; each tier above multiplies it by the blueprint's power step. */
const BASE = 10;
/** Luck goes up and down in quarters, up to twice the cap, so that you can see the cap hold. */
const LUCK_STEP = 0.25;
const LUCK_MOST = 2;
/** The dice: the kit's scatter, read from this place on, so every run is the same. */
const DICE = 21;
const BAR_X = 10;
const BAR_W = 220;
const BAR_Y = 10;

/** The tiers' colours, common to legendary: a dark one for the blade's edge, a light one for its middle. */
const INKS = [["m", "e"], ["g", "l"], ["b", "s"], ["v", "q"], ["o", "y"]] as const;
const SWORDS: Pixels[] = INKS.map(([dark, light]) => recolor(sprite("sword"), { e: dark, w: light }));
const CLOVER = make(`
.gg.gg.
glggglg
.ggggg.
gggtggg
glggglg
.gg.gg.
...t...
`)[0];
const BARREL = make(`
..hhhhhhhhhh..
.httttttttttth
htthttttttthtt
hmmmmmmmmmmmmh
htttttthtttttt
httttttttthttt
htttttttttttth
hmmmmmmmmmmmmh
htthtttttttttt
.httttttttthth
..hhhhhhhhhh..
`)[0];

interface World {
  drops: State;
  /** The luck she carries; the reference decides how much of it counts. */
  luck: number;
  tick: number;
  /** Ticks since the last draw: the needle swings, then stops on the roll. */
  since: number;
  /** The last roll, and the last few swords drawn, newest first, by tier. */
  roll: number;
  shelf: number[];
}

/** The x on the bar of a share from 0 to 1. */
const barX = (share: number) => BAR_X + Math.round(share * BAR_W);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper draws swords from a barrel at a fair stall. Above her a bar is split into five colours, a wide grey part, then green, blue, violet and a sliver of gold, and a needle swings and stops where the roll lands. When she pins on clover charms the grey part shrinks and the gold one grows, but past the fourth charm the bar does not move any more.",
      de: "Eine Imkerin als Pixel Art zieht an einem Jahrmarktstand Schwerter aus einem Fass. Über ihr ist ein Balken in fünf Farben geteilt, ein breites graues Stück, dann Grün, Blau, Violett und ein schmaler goldener Streifen, und eine Nadel schwingt und bleibt stehen, wo der Wurf landet. Steckt sie Kleeblätter an, wird das Graue kleiner und das Goldene größer, aber nach dem vierten Kleeblatt bewegt sich der Balken nicht mehr.",
    },
    caption: {
      en: "Each tier is 3 times rarer than the one below: about two draws in three are grey, about one in 120 gold. One roll picks the tier, and the tier sets the power: 10, 14, 20, 27, 38. Luck tilts the odds, but counts only up to 1.",
      de: "Jede Stufe ist 3-mal seltener als die darunter: Etwa zwei von drei Zügen sind grau, etwa einer von 120 golden. Ein Wurf wählt die Stufe, und die Stufe bestimmt die Stärke: 10, 14, 20, 27, 38. Glück verschiebt die Chancen, zählt aber nur bis 1.",
    },
    try: {
      en: "Draw a few without luck: mostly grey. Add four clovers and watch the gold part grow. Add four more: the bar stays as it is, because luck past 1 does not count, and grey swords still come. A gold sword is always 38, never weaker than a green one.",
      de: "Zieh ein paar ohne Glück: meistens grau. Steck vier Kleeblätter an und sieh, wie das Goldene wächst. Steck vier weitere an: Der Balken bleibt, wie er ist, weil Glück über 1 nicht zählt, und graue Schwerter kommen weiterhin. Ein goldenes Schwert hat immer 38, nie weniger als ein grünes.",
    },
  },
  controls: [
    { buttons: ["a"], en: "draw a sword", de: "Schwert ziehen" },
    { buttons: ["up", "down"], en: "more or less luck", de: "mehr oder weniger Glück" },
  ],
  posterTicks: 636,

  start: () => ({ drops: initialState(P), luck: 0, tick: 0, since: 99, roll: 0, shelf: [] }),

  step(w, input) {
    let { drops, luck, since, roll, shelf } = w;
    since = Math.min(99, since + 1);
    if (input.pressed.up) luck = Math.min(LUCK_MOST, luck + LUCK_STEP);
    if (input.pressed.down) luck = Math.max(0, luck - LUCK_STEP);
    if (input.pressed.a && since >= 30) {
      roll = scatter(DICE + drops.rolls);
      drops = reduce(drops, { type: "roll", roll, luck, basePower: BASE }, P);
      shelf = [drops.tier ?? 0, ...shelf].slice(0, 6);
      since = 0;
    }
    return { drops, luck, tick: w.tick + 1, since, roll, shelf };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 40);
    draw(s, sprite("tree"), 14, GROUND - 18);
    draw(s, sprite("bush"), 32, GROUND - 5);
    block(s, 0, GROUND, W, H - GROUND, "sand");

    // the stall: an awning in stripes, a counter, the barrel in front
    for (let i = 0; i < 16; i++) {
      rect(s, 108 + i * 8, 46, 8, 8, i % 2 === 0 ? "r" : "c");
      rect(s, 110 + i * 8, 54, 4, 2, i % 2 === 0 ? "r" : "c");
    }
    rect(s, 112, 56, 2, GROUND - 56, "h");
    rect(s, 230, 56, 2, GROUND - 56, "h");
    rect(s, 110, 96, 124, 4, "t");
    rect(s, 112, 100, 120, GROUND - 100, "h");

    // what was drawn last, laid out on the counter, newest first
    const shown = w.since < 24 ? w.shelf.slice(1) : w.shelf;
    shown.forEach((tier, i) => {
      const x = 120 + i * 18;
      draw(s, SWORDS[tier], x + 4, 83);
      const power = powerOf(tier, BASE, P);
      digits(s, power, x + 6 - Math.floor(digitsWidth(power) / 2), 77, INKS[tier][0]);
    });

    draw(s, BARREL, 60, GROUND - 11);
    // she reaches in, and the new sword rises out of the barrel when the needle has stopped
    const reaching = w.since < 24;
    keeper(s, 84, GROUND, { pose: "stand", facing: -1, arm: reaching ? 2.2 : undefined });
    if (w.drops.tier !== null && w.since >= 24 && w.since < 70) {
      const tier = w.drops.tier;
      const rise = Math.min(14, (w.since - 24) * 2);
      draw(s, SWORDS[tier], 64, GROUND - 14 - rise);
      digits(s, w.drops.power, 66 - Math.floor(digitsWidth(w.drops.power) / 2), GROUND - 22 - rise, INKS[tier][0]);
      if (tier >= 3) for (let i = 0; i < 4; i++) draw(s, sprite("star"), 66 + Math.cos(i * 1.57 + w.tick / 8) * 14 - 3, GROUND - 22 - rise + Math.sin(i * 1.57 + w.tick / 8) * 10);
    }

    // the clovers she wears, and where luck stops counting
    panel(s, 6, 40, 92, 18);
    draw(s, CLOVER, 10, 45);
    const steps = Math.round(LUCK_MOST / LUCK_STEP);
    const counted = Math.round(effectiveLuck(w.luck, P) / LUCK_STEP);
    const carried = Math.round(w.luck / LUCK_STEP);
    pips(s, 21, 47, Math.round(P.luckCap / LUCK_STEP), counted, "g");
    draw(s, sprite("lock"), 21 + counted * 0 + Math.round(P.luckCap / LUCK_STEP) * 5 + 1, 44);
    pips(s, 21 + Math.round(P.luckCap / LUCK_STEP) * 5 + 10, 47, steps - Math.round(P.luckCap / LUCK_STEP), Math.max(0, carried - counted), "l", "d");

    // the odds of the five tiers at this luck, from the reference, and the needle on the roll
    panel(s, BAR_X - 4, BAR_Y - 6, BAR_W + 8, 30);
    const odds = chances(w.luck, P);
    let from = 0;
    odds.forEach((share, i) => {
      const x0 = barX(from);
      const x1 = barX(from + share);
      rect(s, x0, BAR_Y, Math.max(1, x1 - x0), 10, INKS[i][1]);
      rect(s, x0, BAR_Y + 8, Math.max(1, x1 - x0), 2, INKS[i][0]);
      from += share;
    });
    rect(s, BAR_X - 1, BAR_Y - 1, BAR_W + 2, 1, "k");
    rect(s, BAR_X - 1, BAR_Y + 10, BAR_W + 2, 1, "k");
    // how many of each tier so far, under the bar
    TIERS.forEach((_, i) => {
      const x = BAR_X + 4 + i * 44;
      rect(s, x, BAR_Y + 14, 5, 5, INKS[i][0]);
      digits(s, w.drops.counts[i], x + 8, BAR_Y + 14, "k");
    });
    if (w.drops.rolls > 0) {
      // the needle swings over the bar and settles on the roll
      const settle = Math.min(1, w.since / 24);
      const swing = (1 - settle) * Math.sin(w.since / 2.2) * 0.45;
      const at = Math.max(0, Math.min(1, w.roll + swing));
      const x = barX(at);
      rect(s, x, BAR_Y - 4, 1, 16, "k");
      rect(s, x - 1, BAR_Y - 4, 3, 2, "k");
    }
  },

  autoplay(tick) {
    // three draws without luck; four clovers on and four draws; four more clovers, the bar does not move, two draws; all off again
    const taps: [number[], Button][] = [
      [[20, 66, 112], "a"],
      [[150, 165, 180, 195], "up"],
      [[220, 266, 312, 358], "a"],
      [[395, 410, 425, 440], "up"],
      [[470, 516], "a"],
      [[560, 568, 576, 584, 592, 600, 608, 616], "down"],
    ];
    for (const [at, button] of taps) if (at.some((t) => between(tick, t, t + 3))) return [button];
    return [];
  },
};
