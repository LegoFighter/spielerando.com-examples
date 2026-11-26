/* Idle income, playable: the beekeeper's hives earn while she is in the yard, and when she goes
   into her cottage for the night they go on working into a tub. What playing earns, what the time
   away pays, where that stops, what a new hive costs and that a hive cannot be bought from bed are
   this blueprint's reference code. The cottage, the tub and the clock are the demo's own. Time in
   the yard runs at its real speed; time away runs fast, an hour every 8 ticks, so 8 hours pass in
   about a second. The reference only ever sees the seconds this clock gives it. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, disc, draw, line, panel, rect, ring, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, awayPay, initialState, phase, reduce, upgradeCost } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const DOOR = 206;
const TUB = 170;
const STAND = 190; // where she stands in the yard
const HOUR = 3600;
const AWAY_STEP = HOUR / 8; // seconds of time away that one tick stands for: the demo's fast clock
const PRESENT_STEP = 1 / 60; // seconds of play one tick stands for: real time
const SHOWN = 9; // hives drawn in the yard; more are counted

const TUB_PICTURE = make(`
khhhhhhhhhhhhhhk
kttttttttttttttk
.kttttttttttttk.
.khhhhhhhhhhhhk.
.kttttttttttttk.
.kttttttttttttk.
.kttttttttttttk.
.khhhhhhhhhhhhk.
.kttttttttttttk.
.kttttttttttttk.
..kkkkkkkkkkkk..
`)[0];

interface World {
  farm: State;
  /** Seconds on the demo's clock: what the reference is told. */
  clock: number;
  /** Where she is: in the yard, or walking to or from the door. */
  x: number;
  walk: number;
  /** Ticks left of a welcome shown over the tub, and of a refused purchase. */
  welcome: { value: number; left: number };
  refused: number;
  bought: number;
  tick: number;
  fresh: boolean;
}

function newFarm(): World {
  return { farm: initialState(P, 0), clock: 0, x: STAND, walk: 0, welcome: { value: 0, left: 0 }, refused: 0, bought: 0, tick: 0, fresh: false };
}

function clockText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in her yard among beehives while her coins count up. She goes into her cottage, night falls, a clock races through the hours and a tub by the hives fills with honey until it stops at 8 hours, though the clock runs on. In the morning she comes out to a welcome of 28800 coins and buys more hives, each dearer than the last.",
      de: "Eine Imkerin als Pixel Art steht in ihrem Hof zwischen Bienenstöcken, während ihre Münzen hochzählen. Sie geht ins Haus, es wird Nacht, eine Uhr rast durch die Stunden, und ein Bottich bei den Stöcken füllt sich mit Honig, bis er bei 8 Stunden stehen bleibt, obwohl die Uhr weiterläuft. Am Morgen kommt sie heraus, bekommt 28800 Münzen und kauft weitere Stöcke, jeden teurer als den davor.",
    },
    caption: {
      en: "Each hive earns 2 coins a second while she is there. Away it pays half, and only for up to 8 hours: the tub stops at the cap while the clock runs on. A hive costs 50, then 63, then 79. Away, the clock here runs fast: 8 hours pass in about a second.",
      de: "Jeder Stock bringt 2 Münzen pro Sekunde, solange sie da ist. Wenn sie weg ist, zahlt er die Hälfte und nur für höchstens 8 Stunden: Der Bottich bleibt bei der Grenze stehen, während die Uhr weiterläuft. Ein Stock kostet 50, dann 63, dann 79. Wenn sie weg ist, läuft die Uhr hier schnell: 8 Stunden vergehen in etwa einer Sekunde.",
    },
    try: {
      en: "Try to buy a hive with too few coins: nothing happens. Go inside and watch the tub: it fills, then stops at 8 hours while the clock keeps going. Come back early instead, after 2 hours, and the welcome is a quarter of the most. From bed you cannot buy anything.",
      de: "Versuch, mit zu wenig Münzen einen Stock zu kaufen: Nichts passiert. Geh ins Haus und sieh dem Bottich zu: Er füllt sich und bleibt dann bei 8 Stunden stehen, während die Uhr weiterläuft. Komm stattdessen früher zurück, nach 2 Stunden, und das Willkommen ist ein Viertel des Höchsten. Aus dem Bett kannst du nichts kaufen.",
    },
  },
  controls: [
    { buttons: ["a"], en: "buy a hive", de: "Stock kaufen" },
    { buttons: ["b"], en: "go in, come out", de: "rein, raus" },
    { buttons: ["down"], en: "start a new farm", de: "neuer Hof" },
  ],
  posterTicks: 432,

  start: newFarm,

  step(w, input) {
    if (input.pressed.down) return { ...newFarm(), fresh: true };
    let { farm, x, welcome, refused, bought } = w;
    const away = farm.away;
    // the demo's clock: real time in the yard, fast while she is away
    const clock = w.clock + (away ? AWAY_STEP : PRESENT_STEP);
    farm = reduce(farm, { type: "play", now: clock }, P);
    if (input.pressed.b) {
      if (away) {
        farm = reduce(farm, { type: "return", now: clock }, P);
        welcome = { value: farm.welcome, left: 70 };
        x = DOOR;
      } else farm = reduce(farm, { type: "leave", now: clock }, P);
    }
    if (input.pressed.a) {
      const level = farm.level;
      farm = reduce(farm, { type: "upgrade", now: clock }, P);
      if (farm.level > level) bought = 12;
      else refused = 24;
    }
    // she walks back from the door into the yard after coming out
    const target = farm.away ? DOOR : STAND;
    const move = Math.sign(target - x) * Math.min(1.5, Math.abs(target - x));
    return { farm, clock, x: farm.away ? DOOR : x + move, walk: stepPhase(w.walk, move), welcome: { ...welcome, left: Math.max(0, welcome.left - 1) }, refused: Math.max(0, refused - 1), bought: Math.max(0, bought - 1), tick: w.tick + 1, fresh: false };
  },

  draw(w, s) {
    const away = w.farm.away;
    const gone = w.farm.now - w.farm.leftAt;
    sky(s, away ? "night" : "day", w.tick / 50);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    if (away) {
      // the moon goes over while the hours race by
      const share = Math.min(1.2, gone / w.farm.capSeconds);
      const mx = 30 + share * 150;
      const my = 60 - Math.sin(Math.min(1, share) * Math.PI) * 30;
      disc(s, mx, my, 5, "c");
      disc(s, mx + 3, my - 2, 4, "x");
    }

    // the cottage
    rect(s, 188, GROUND - 34, 48, 34, "c");
    for (let i = 0; i < 10; i++) rect(s, 186 + i, GROUND - 35 - i, 52 - i * 2, 1, "r");
    rect(s, DOOR - 6, GROUND - 18, 12, 18, away ? "t" : "x");
    rect(s, 222, GROUND - 26, 9, 8, away ? "y" : "a");

    // the hives: one for each level
    const level = w.farm.level;
    for (let i = 0; i < Math.min(level, SHOWN); i++) {
      const hx = 8 + i * 17;
      rect(s, hx + 2, GROUND - 3, 10, 3, "h");
      draw(s, sprite("hive"), hx, GROUND - 13);
      if (!away || i % 2 === 0) draw(s, sprite("bee", Math.floor(w.tick / 4) + i), hx + 4 + Math.round(Math.cos(w.tick / 15 + i) * 6), GROUND - 22 + Math.round(Math.sin(w.tick / 11 + i * 2) * 3));
    }
    if (level > SHOWN) digits(s, `x${level}`, 8 + SHOWN * 17 - 14, GROUND - 22, "k");

    // the tub fills with what the time away pays, and stops at the cap
    draw(s, TUB_PICTURE, TUB - 8, GROUND - 11);
    if (away) {
      const pay = awayPay(level, gone, w.farm, P);
      const most = awayPay(level, w.farm.capSeconds, w.farm, P);
      const high = Math.round((pay / most) * 9);
      if (high > 0) {
        rect(s, TUB - 6, GROUND - 1 - high, 12, high, "y");
        rect(s, TUB - 6, GROUND - 1 - high, 12, 1, "o");
      }
      const text = `${Math.round(pay)}`;
      digits(s, text, TUB - Math.floor(digitsWidth(text) / 2), GROUND - 20, phase(w.farm) === "full" ? "o" : "y");
      // the clock: hours away, running on past the cap
      panel(s, 96, 30, 48, 16, "x", phase(w.farm) === "full" ? "o" : "n");
      ring(s, 104, 38, 4, "c");
      const hand = (gone / (12 * HOUR)) * Math.PI * 2;
      line(s, 104, 38, 104 + Math.sin(hand) * 3, 38 - Math.cos(hand) * 3, "c");
      digits(s, clockText(gone), 112, 36, "c");
    }

    // the beekeeper in the yard, or in bed
    if (!away) keeper(s, w.x, GROUND, { phase: w.walk, facing: w.x < STAND ? 1 : -1, pose: Math.abs(w.x - STAND) > 1 ? "walk" : "stand", arm: w.bought > 0 ? 2.5 : undefined });
    if (w.welcome.left > 0) {
      const text = `+${Math.round(w.welcome.value)}`;
      digits(s, text, TUB - Math.floor(digitsWidth(text) / 2), GROUND - 20 - Math.floor((70 - w.welcome.left) / 8), "g");
    }

    // coins, and what the next hive costs
    panel(s, 3, 3, 62, 14);
    draw(s, sprite("coin"), 6, 6);
    digits(s, Math.floor(w.farm.coins), 17, 8, "k");
    panel(s, W - 50, 3, 47, 14, "c", w.refused > 0 && Math.floor(w.refused / 4) % 2 === 0 ? "r" : "k");
    draw(s, sprite("hive"), W - 47, 5);
    const cost = upgradeCost(level, P);
    digits(s, cost, W - 30, 8, w.farm.coins >= cost && !away ? "g" : "k");
  },

  state: (w) => phase(w.farm),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // a try that is too dear, a night away past the cap, the welcome, hives bought one after
    // another, a short time away, and a new farm
    const t = w.tick;
    const tap = t % 10 === 0;
    const away = w.farm.away;
    const gone = w.farm.now - w.farm.leftAt;
    if (t === 30) return ["a"];
    if (t === 70) return ["b"];
    if (away && t < 200) return gone >= 10 * HOUR ? ["b"] : [];
    if (!away && t > 150 && t < 250 && w.welcome.left < 40) return tap ? ["a"] : [];
    if (t === 320) return ["b"];
    if (away && t > 300) return gone >= 2 * HOUR ? ["b"] : [];
    if (t === 430) return ["down"];
    return [];
  },
};
