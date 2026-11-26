/* Faction reputation, playable: the beekeeper keeps a honey stall on the road between two rival
   villages and sends a jar to one or the other. A jar is a deed for the village that gets it, and
   the rival takes it badly. How far each standing moves, what the rival loses, which tier each
   village is in and when that tier holds or drops, and how a season fades both standings are this
   blueprint's reference code. The stall, the jars, the prices of each tier and the length of a
   season are the demo's own. The diagram follows the west village. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { type Ink } from "../../kit/palette.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { H, W, type Stage, block, digits, digitsWidth, dither, draw, panel, rect, scatter, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Defs, RANGE, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const JAR = 10; // what one jar of honey is worth as a deed: the demo's own
const SEASON = 90; // days a season lasts: the demo's own fast clock
const SEASON_TICKS = 36;
const STALL = 120;

/** Two villages that do not get on: a jar for one is half a jar against the other. */
const DEFS: Defs = {
  factions: { west: { start: 0 }, east: { start: 0 } },
  tiers: [
    { id: "hostile", from: -100 },
    { id: "wary", from: -40 },
    { id: "neutral", from: -10 },
    { id: "friendly", from: 25 },
    { id: "allied", from: 70 },
  ],
  ties: [{ a: "west", b: "east", value: -1 }],
};
const TIER_INK: Record<string, Ink> = { hostile: "r", wary: "o", neutral: "e", friendly: "l", allied: "g" };
/** What a village pays for a jar in each tier: the demo's own prices, read from the tier. */
const PRICE: Record<string, number> = { hostile: 0, wary: 1, neutral: 2, friendly: 3, allied: 4 };

interface World {
  rep: State;
  coins: number;
  sales: number;
  seasons: number;
  /** A jar on its way: to which village and how far it has come, 0 to 1. */
  trip: { to: "west" | "east"; at: number; paid: number } | null;
  /** Ticks left of a season passing. */
  season: number;
  calm: number;
  tick: number;
}

const VILLAGE = { west: { gate: 50, meter: 6 }, east: { gate: 190, meter: 128 } } as const;

function house(s: Stage, x: number, w: number, roof: Ink, door: boolean): void {
  rect(s, x, GROUND - 18, w, 18, "c");
  rect(s, x, GROUND - 18, w, 1, "d");
  for (let i = 0; i < 6; i++) rect(s, x - 2 + i, GROUND - 19 - i, w + 4 - i * 2, 1, roof);
  rect(s, x + w / 2 - 3, GROUND - 11, 6, 11, door ? "x" : "t");
  if (!door) rect(s, x + w / 2 - 3, GROUND - 7, 6, 1, "h");
  rect(s, x + 3, GROUND - 14, 4, 4, "a");
}

function meter(s: Stage, x: number, rep: State, id: string): void {
  // the line from -100 to 100, the tier borders on it, and the stretch the current tier holds
  const width = 76;
  const at = (v: number) => x + Math.round(((v + RANGE) / (2 * RANGE)) * (width - 1));
  rect(s, x, 16, width, 5, "n");
  const tiers = DEFS.tiers;
  const i = tiers.findIndex((t) => t.id === rep.tier[id]);
  const from = i === 0 ? -RANGE : tiers[i].from - P.margin;
  const to = i === tiers.length - 1 ? RANGE : tiers[i + 1].from;
  rect(s, at(from), 16, at(to) - at(from) + 1, 5, TIER_INK[tiers[i].id]);
  if (i > 0) dither(s, at(from), 16, at(tiers[i].from) - at(from), 5, "n");
  for (const t of tiers.slice(1)) rect(s, at(t.from), 15, 1, 7, "k");
  const needle = at(rep.standing[id]);
  rect(s, needle, 13, 1, 10, "k");
  rect(s, needle - 1, 13, 3, 1, "k");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper keeps a honey stall between two villages, one with straw roofs and one with slate roofs. Bees carry her jars to one village or the other, and a meter and a flag over each village show how it feels about her. While the east village is courted, the west one turns wary and then hostile and shuts its doors; a season later both have nearly forgotten.",
      de: "Eine Imkerin als Pixel Art hat einen Honigstand zwischen zwei Dörfern, eines mit Strohdächern, eines mit Schieferdächern. Bienen tragen ihre Gläser ins eine oder andere Dorf, und über jedem Dorf zeigen eine Anzeige und eine Fahne, wie es zu ihr steht. Während sie das östliche Dorf umwirbt, wird das westliche misstrauisch, dann feindlich und schließt die Türen; eine Jahreszeit später haben beide fast alles vergessen.",
    },
    caption: {
      en: "A jar moves its village 10 up and the rival 5 down. A tier rises at its border but drops only 5 below it, so a flag does not flicker. A season here is 90 days in a moment, and each day pulls every standing 1 point back toward zero.",
      de: "Ein Glas hebt sein Dorf um 10 und senkt das andere um 5. Eine Stufe steigt an ihrer Grenze, fällt aber erst 5 darunter, damit eine Fahne nicht flackert. Eine Jahreszeit sind hier 90 Tage im Nu, und jeder Tag zieht jedes Ansehen 1 Punkt Richtung null.",
    },
    try: {
      en: "Send jars only east: the west flag turns orange, then red, and its doors shut. Bring the west up to friendly, then send one jar east: its needle dips past the border and the flag stays green; one more and it drops. Let a season pass and watch both needles slide back toward the middle.",
      de: "Schick Gläser nur nach Osten: Die Fahne im Westen wird orange, dann rot, und die Türen gehen zu. Bring den Westen auf freundlich und schick dann ein Glas nach Osten: Die Nadel rutscht unter die Grenze, und die Fahne bleibt grün; noch eins, und sie fällt. Lass eine Jahreszeit vergehen und sieh, wie beide Nadeln zur Mitte zurückgleiten.",
    },
  },
  controls: [
    { buttons: ["left"], en: "a jar to the west", de: "ein Glas nach Westen" },
    { buttons: ["right"], en: "a jar to the east", de: "ein Glas nach Osten" },
    { buttons: ["b"], en: "let a season pass", de: "Jahreszeit vergehen lassen" },
  ],
  posterTicks: 537,

  start: () => ({ rep: initialState(P, DEFS), coins: 0, sales: 0, seasons: 0, trip: null, season: 0, calm: 0, tick: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    let { rep, coins, sales, seasons, trip, season, calm } = w;
    calm++;
    if (season > 0) {
      season--;
      // the season is over: all its days at once
      if (season === 0) {
        rep = reduce(rep, { type: "tick", dt: SEASON }, P);
        calm = 0;
      }
    } else if (input.pressed.b && !trip) {
      season = SEASON_TICKS;
      seasons++;
      calm = 0;
    } else if (!trip && (input.pressed.left || input.pressed.right)) {
      const to = input.pressed.left ? "west" : "east";
      // the village pays what its tier says, then the deed moves it and its rival
      const paid = PRICE[rep.tier[to]];
      rep = reduce(rep, { type: "deed", faction: to, amount: JAR }, P);
      coins += paid;
      sales++;
      trip = { to, at: 0, paid };
      calm = 0;
    }
    if (trip) trip = trip.at >= 1 ? null : { ...trip, at: Math.min(1, trip.at + 1 / 14) };
    return { rep, coins, sales, seasons, trip, season, calm, tick };
  },

  draw(w, s) {
    const passing = w.season > 0;
    sky(s, passing ? "dusk" : "day", w.tick / 50);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    water(s, 212, GROUND + 6, 28, H - GROUND - 6, w.tick);

    // the two villages: their doors shut when they are hostile, a villager waves when they are fond of her
    for (const id of ["west", "east"] as const) {
      const tier = w.rep.tier[id];
      const roof: Ink = id === "west" ? "y" : "n";
      const base = id === "west" ? 4 : 172;
      house(s, base, 22, roof, tier !== "hostile");
      house(s, base + 30, 18, roof, tier !== "hostile");
      const flagX = VILLAGE[id].gate + (id === "west" ? 12 : -16);
      draw(s, recolor(sprite("flag"), { r: TIER_INK[tier] }), flagX, GROUND - 26);
      if (tier !== "hostile") {
        const fond = tier === "friendly" || tier === "allied";
        const wave = fond ? 2.6 + Math.sin(w.tick / (tier === "allied" ? 4 : 8)) * 0.4 : undefined;
        keeper(s, VILLAGE[id].gate + (id === "west" ? 2 : -2), GROUND, { pose: "stand", facing: id === "west" ? 1 : -1, arm: wave, colors: { y: id === "west" ? "o" : "m", o: "t", c: id === "west" ? "p" : "s" } });
        if (tier === "allied") draw(s, sprite("heart"), VILLAGE[id].gate - 3, GROUND - 34);
      }
    }

    // the stall in the middle with the beekeeper and her jars
    rect(s, STALL - 16, GROUND - 12, 32, 12, "t");
    rect(s, STALL - 16, GROUND - 12, 32, 2, "h");
    for (let i = 0; i < 3; i++) draw(s, sprite("jar"), STALL - 13 + i * 9, GROUND - 21);
    rect(s, STALL - 18, GROUND - 38, 36, 4, "r");
    for (let i = 0; i < 6; i++) rect(s, STALL - 18 + i * 6, GROUND - 34, 3, 2, i % 2 === 0 ? "r" : "w");
    rect(s, STALL - 17, GROUND - 34, 1, 22, "h");
    rect(s, STALL + 16, GROUND - 34, 1, 22, "h");
    keeper(s, STALL, GROUND - 4, { pose: "stand", facing: w.trip?.to === "west" ? -1 : 1, arm: w.trip && w.trip.at < 0.3 ? 2.2 : undefined });
    draw(s, sprite("coin"), STALL - 10, GROUND - 50);
    digits(s, w.coins, STALL, GROUND - 48, "k");

    if (w.trip) {
      const gate = VILLAGE[w.trip.to].gate;
      const x = STALL + (gate - STALL) * w.trip.at;
      const y = GROUND - 30 - Math.sin(w.trip.at * Math.PI) * 22;
      draw(s, sprite("jar"), x - 4, y + 5);
      draw(s, sprite("bee", Math.floor(w.tick / 3)), x - 3, y, { flip: w.trip.to === "west" });
      const pay = `+${w.trip.paid}`;
      digits(s, pay, gate - Math.floor(digitsWidth(pay) / 2), GROUND - 46 - Math.round(w.trip.at * 6), w.trip.paid > 0 ? "g" : "m");
    }
    if (passing) {
      // leaves blow past while the season goes by
      for (let i = 0; i < 14; i++) {
        const lx = (scatter(i + 31) * W + (SEASON_TICKS - w.season) * (3 + (i % 3))) % W;
        const ly = 30 + scatter(i + 77) * 70 + ((SEASON_TICKS - w.season) * (1 + (i % 2))) % 20;
        rect(s, lx, ly, 2, 1, i % 2 === 0 ? "o" : "t");
      }
    }

    // how each village stands: its flag colour, its number, and its meter
    for (const id of ["west", "east"] as const) {
      const x = VILLAGE[id].meter;
      panel(s, x - 3, 3, 110, 22);
      const tier = w.rep.tier[id];
      draw(s, recolor(sprite("flag"), { r: TIER_INK[tier] }), x, 6);
      rect(s, x + 10, 6, 10, 4, id === "west" ? "y" : "n");
      const v = Math.round(w.rep.standing[id]);
      digits(s, v, x + 86 - digitsWidth(v), 7, "k");
      meter(s, x + 10, w.rep, id);
    }
  },

  state: (w) => phase(w.rep),

  autoplay(_tick, w) {
    // a round: ten jars east (the west sinks to hostile), a season, eight jars west (up to allied),
    // four jars east (the west holds at the border, then drops a tier), a season, and it begins again
    if (w.trip || w.season > 0) return [];
    const round = Math.floor(w.seasons / 2);
    const sales = w.sales - round * 22;
    const second = w.seasons % 2 === 1;
    if (!second) {
      if (sales < 10) return w.calm >= 4 ? ["right"] : [];
      return w.calm >= 40 ? ["b"] : [];
    }
    if (sales < 18) return w.calm >= 4 ? ["left"] : [];
    if (sales < 22) return w.calm >= (sales === 18 ? 30 : sales >= 20 ? 34 : 6) ? ["right"] : [];
    return w.calm >= 40 ? ["b"] : [];
  },
};
