/* Daily rewards, playable: each morning the beekeeper takes the day's gift from her hive, and each
   evening she sleeps, which brings the next day. Seven pots on the garden shelf are the week: each
   gift that keeps the streak going grows a flower, and the seventh place is a chest. What a claim
   pays, whether the streak goes on, is forgiven or is lost, and that a second claim on the same day
   pays nothing are this blueprint's reference code. The days are the demo's own clock and run fast:
   a day lasts as long as the player likes, a night under half a second. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, dither, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, placeInCycle, rewardFor, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const SHELF = 86; // the top of the shelf's plank
const HIVE = 22;
const HER = 42;
const NIGHT = 22; // ticks a night lasts: the demo's fast clock
const FLY = 24; // ticks the coins fly from the hive to the purse

const POT = make(`
kkkkkkkkk
ktttttttk
.ktttttk.
.ktttttk.
.ktttttk.
..kkkkk..
`)[0];
const WILTED = recolor(sprite("flower"), { p: "t", y: "d", g: "h", l: "t" });
const CALENDAR = make(`
.k...k.
rrrrrrr
rrrrrrr
wwwwwww
wkwkwkw
wwwwwww
wkwkwkw
wwwwwww
`)[0];
const SUN = make(`
...y...
.y.y.y.
..yyy..
yyyoyyy
..yyy..
.y.y.y.
...y...
`)[0];

interface World {
  gift: State;
  /** The day the demo's clock says. */
  day: number;
  /** Ticks left of the night, while she sleeps. */
  night: number;
  coins: number;
  /** Ticks left of the coins' flight, and what the last claim paid. */
  fly: number;
  pop: { value: number; left: number };
  reach: number;
  /** Ticks since she last did something or woke up: lets the autoplay take its time. */
  calm: number;
  tick: number;
}

/** The place in the week the next claim fills, or the one today's claim filled. */
function todaysPlace(g: State): number {
  const now = phase(g);
  if (now === "claimed" || now === "finale") return placeInCycle(g.streak, P);
  return now === "lapsed" || g.lastClaimDay === null ? 1 : placeInCycle(g.streak + 1, P);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands by her hive in a garden. Each morning she takes a gift of coins from the hive and a flower grows in the next of seven pots on a shelf, each pot marked with what it pays, up to a chest worth 240 on the seventh. Days and nights pass quickly; when she sleeps through too many days, the flowers wilt.",
      de: "Eine Imkerin als Pixel Art steht in einem Garten an ihrem Bienenstock. Jeden Morgen nimmt sie ein Geschenk aus Münzen aus dem Stock, und im nächsten von sieben Töpfen auf einem Regal wächst eine Blume; an jedem Topf steht, was er zahlt, bis zu einer Truhe mit 240 am siebten. Tage und Nächte vergehen schnell; verschläft sie zu viele Tage, welken die Blumen.",
    },
    caption: {
      en: "Day one pays 20, each further day 10 more, and the seventh pays three times its 80: 240. One missed day is forgiven; after two in a row the streak starts over. Days here pass in a moment, the rule counts them the same.",
      de: "Tag eins zahlt 20, jeder weitere Tag 10 mehr, und der siebte das Dreifache seiner 80: 240. Ein verpasster Tag wird verziehen; nach zwei hintereinander beginnt die Serie von vorn. Die Tage vergehen hier im Nu, die Regel zählt sie genauso.",
    },
    try: {
      en: "Take the gift, then take it again before you sleep: the second time pays nothing. Take one every day up to the chest, and on the eighth day the pots start over while the streak keeps counting. Sleep through one day and it is forgiven; sleep through two and the flowers wilt.",
      de: "Nimm das Geschenk und gleich noch einmal, bevor du schläfst: Beim zweiten Mal gibt es nichts. Nimm jeden Tag eins bis zur Truhe, und am achten Tag fangen die Töpfe von vorn an, während die Serie weiterzählt. Verschlaf einen Tag, und er wird verziehen; verschlaf zwei, und die Blumen welken.",
    },
  },
  controls: [
    { buttons: ["a"], en: "take the gift", de: "Geschenk nehmen" },
    { buttons: ["b"], en: "sleep until morning", de: "bis morgen schlafen" },
  ],
  posterTicks: 621,

  start: () => ({ gift: initialState(), day: 1, night: 0, coins: 0, fly: 0, pop: { value: 0, left: 0 }, reach: 0, calm: 0, tick: 0 }),

  step(w, input) {
    let { day, night, coins, fly, pop, reach } = w;
    let calm = w.calm + 1;
    const awake = night === 0;
    if (awake && input.pressed.b) {
      night = NIGHT;
      calm = 0;
    } else if (night > 0) {
      night--;
      if (night === 0) {
        day++;
        calm = 0;
      }
    }
    // the clock and the press go to the reference; it says what, if anything, is paid
    const gift = step(w.gift, { day, claim: awake && input.pressed.a }, P);
    if (awake && input.pressed.a) {
      reach = 14;
      calm = 0;
      pop = { value: gift.paid, left: 36 };
      if (gift.paid > 0) {
        coins += gift.paid;
        fly = FLY;
      }
    }
    return { gift, day, night, coins, fly: Math.max(0, fly - 1), pop: { value: pop.value, left: Math.max(0, pop.left - 1) }, reach: Math.max(0, reach - 1), calm, tick: w.tick + 1 };
  },

  draw(w, s) {
    // evening, night and morning while she sleeps
    const dark = w.night > 0 && w.night < NIGHT - 5 && w.night > 5;
    sky(s, w.night === 0 ? "day" : dark ? "night" : "dusk", w.tick / 60);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    if (dark) dither(s, 0, GROUND, W, H - GROUND, "x", true);

    const now = phase(w.gift);
    // the shelf with the week on it
    rect(s, 64, SHELF, 162, 4, "t");
    rect(s, 64, SHELF + 3, 162, 1, "h");
    for (const px of [68, 220]) rect(s, px, SHELF + 4, 3, GROUND - SHELF - 4, "h");
    const place = todaysPlace(w.gift);
    // how many places of this week are done: none on a morning that starts a new week or after the streak is lost
    const startsOver = now === "ready" && place === 1;
    const done = startsOver ? 0 : placeInCycle(Math.max(1, w.gift.streak), P) * (w.gift.streak > 0 ? 1 : 0);
    for (let i = 1; i <= P.cycleLength; i++) {
      const cx = 74 + (i - 1) * 23;
      const last = i === P.cycleLength;
      const reward = rewardFor(i, P);
      const ink = i === place ? "o" : now === "lapsed" ? "m" : "k";
      digits(s, reward, cx - Math.floor(digitsWidth(reward) / 2), SHELF - 28, ink);
      if (last) {
        draw(s, sprite("chest", i <= done ? 1 : 0), cx - 7, SHELF - 12);
        if (i <= done && now === "finale") for (let c = 0; c < 3; c++) draw(s, sprite("coin", Math.floor(w.tick / 6) + c), cx - 10 + c * 7, SHELF - 20 - ((w.tick + c * 5) % 6));
      } else {
        draw(s, POT, cx - 4, SHELF - 6);
        if (i <= done) draw(s, now === "lapsed" ? WILTED : sprite("flower"), cx - 2, SHELF - 13);
        else rect(s, cx, SHELF - 8, 1, 2, now === "lapsed" ? "t" : "g");
      }
      // today's place: a bee waits over it with the gift until it is taken
      if (i === place && (now === "ready" || now === "lapsed") && w.night === 0) draw(s, sprite("bee", Math.floor(w.tick / 4)), cx - 3, SHELF - 21 + Math.round(Math.sin(w.tick / 8)));
    }

    // the hive with the day's gift, and the beekeeper by it
    rect(s, HIVE - 6, GROUND - 8, 2, 8, "h");
    rect(s, HIVE + 4, GROUND - 8, 2, 8, "h");
    rect(s, HIVE - 8, GROUND - 9, 16, 2, "t");
    draw(s, sprite("hive"), HIVE - 7, GROUND - 19);
    if ((now === "ready" || now === "lapsed") && w.night === 0) draw(s, sprite("coin", Math.floor(w.tick / 10)), HIVE - 3, GROUND - 30 + Math.round(Math.sin(w.tick / 10)));
    if (w.night > 0) keeper(s, HER, GROUND, { pose: "crouch", facing: -1, colors: dark ? { c: "e", y: "o" } : {} });
    else keeper(s, HER, GROUND, { pose: "stand", facing: -1, arm: w.reach > 0 ? 1.7 : undefined });
    if (w.fly > 0) {
      const t = 1 - w.fly / FLY;
      for (let c = 0; c < 3; c++) {
        const u = Math.max(0, Math.min(1, t * 1.3 - c * 0.15));
        draw(s, sprite("coin", c + Math.floor(w.tick / 5)), HIVE - 3 + (10 - HIVE + 3) * u, GROUND - 26 - (GROUND - 34) * u - Math.sin(u * Math.PI) * 14);
      }
    }
    if (w.pop.left > 0) {
      const text = w.pop.value > 0 ? `+${w.pop.value}` : "0";
      digits(s, text, HER - Math.floor(digitsWidth(text) / 2), GROUND - 34 - Math.floor((36 - w.pop.left) / 6), w.pop.value > 0 ? "g" : "r");
    }
    if (dark) for (let i = 0; i < 2; i++) draw(s, recolor(sprite("puff", 1), { e: "a" }), HER + 6 + i * 5, GROUND - 22 - i * 5 - ((w.tick / 6) % 3));

    // the purse, the calendar and the streak
    panel(s, 3, 3, 46, 14);
    draw(s, sprite("coin"), 6, 6);
    digits(s, w.coins, 17, 8, "k");
    panel(s, W - 76, 3, 73, 14);
    draw(s, CALENDAR, W - 73, 6);
    digits(s, w.gift.today > 0 ? w.gift.today : w.day, W - 63, 8, "k");
    draw(s, SUN, W - 40, 6);
    if (now === "lapsed") {
      digits(s, w.gift.streak, W - 30, 8, "m");
      digits(s, "x", W - 30 + digitsWidth(w.gift.streak) + 2, 8, "r");
    } else digits(s, w.gift.streak, W - 30, 8, "k");
  },

  state: (w) => phase(w.gift),

  autoplay(_tick, w) {
    // an 11-day round: claim days 1 to 7 up to the chest, claim twice on day 2, sleep through day 8
    // (forgiven), claim day 9, sleep through days 10 and 11, and on the next morning the streak is lost
    if (w.night > 0) return [];
    const now = phase(w.gift);
    const day = ((w.day - 1) % 11) + 1;
    if (now === "ready") return w.calm >= 10 ? [day === 8 || day === 10 || day === 11 ? "b" : "a"] : [];
    if (now === "lapsed") return w.calm >= 34 ? ["a"] : [];
    if (day === 2 && w.pop.value > 0) return w.calm >= 20 ? ["a"] : [];
    return w.calm >= (now === "finale" ? 44 : 20) ? ["b"] : [];
  },
};
