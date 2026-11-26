/* Season track, playable: a summer of beekeeping as a ladder of 30 reward tiers in two lanes. Every
   day the beekeeper's work brings experience, and the rewards she has reached can be taken one by
   one, in any order, on the free lane and, once it is bought, on the paid lane. The tier reached,
   which claims pay, when earning stops and when the window for claiming shuts are this blueprint's
   reference code. The work of each day and the pictures are the demo's own.

   The demo's own clock runs fast: a day passes in 10 ticks, a sixth of a second, so the whole season
   of 56 days and the 7 days after it fit into the loop. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { W, bar, block, digits, digitsWidth, disc, dither, draw, frame, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce, tierReached } from "./reference.ts";

const P = DEFAULT_PARAMS;
const DAY_TICKS = 10;
const CLOSED_TICKS = 70; // how long the shut season shows before the next one starts
const GROUND = 66;
const CELL = 7;
const LEFT = 18;
const PAID_Y = 92;
const FREE_Y = 103;
type Lane = "free" | "paid";

const COIN = make(`
.ooo.
oyyyo
oywyo
oyyyo
.ooo.
`)[0];
const GEM = make(`
.sss.
sbwbs
sbbbs
.sbs.
..s..
`)[0];
const TICKED = make(`
....g
...gg
g.gg.
ggg..
.g...
`)[0];

/** The work of a day, the demo's own: 400 to 700, and on day 9 one big haul of 7300. */
const work = (day: number) => (day === 9 ? 7300 : 50 * (8 + Math.floor(scatter(day + 77) * 7)));

interface World {
  season: State;
  tick: number;
  cursor: { tier: number; lane: Lane };
  /** What the last claim did, over its cell; or the day's work, over the beekeeper. */
  pop: { text: string; ink: "g" | "r" | "m"; x: number; y: number; left: number };
  x: number;
  walk: number;
  closed: number;
  restarted: boolean;
}

const fresh = (): World => ({ season: initialState(P), tick: 0, cursor: { tier: 1, lane: "free" }, pop: { text: "", ink: "g", x: 0, y: 0, left: 0 }, x: 60, walk: 0, closed: 0, restarted: false });

const cellX = (tier: number) => LEFT + (tier - 1) * CELL;
const dayOf = (tick: number) => Math.floor(tick / DAY_TICKS);

/** What the poster takes, in this order, each not before its tick: "buy" buys the paid lane. */
const PLAN: { at: number; tier?: number; lane?: Lane }[] = [
  { at: 40, tier: 1, lane: "free" },
  { at: 110, tier: 7, lane: "free" }, // the big haul crossed many tiers: take one far up first
  { at: 110, tier: 3, lane: "free" },
  { at: 200 }, // buy the paid lane late: every tier reached is open on it at once
  { at: 200, tier: 2, lane: "paid" },
  { at: 200, tier: 12, lane: "paid" },
  { at: 330, tier: 20, lane: "free" },
  { at: 575, tier: 30, lane: "paid" }, // after the end, in the window: still pays
  { at: 575, tier: 30, lane: "free" },
  { at: 640, tier: 25, lane: "free" }, // after the window: nothing
];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper works through a summer while a ladder of 30 tiers in two lanes, coins below and gems above, lights up under her. One day brings a huge haul that crosses many tiers at once. A frame takes rewards in any order, the gem lane opens after it is bought, the sky turns to dusk when the season ends and to night when the last claims shut.",
      de: "Eine Imkerin als Pixel Art arbeitet einen Sommer lang, während unter ihr eine Leiter aus 30 Stufen in zwei Spuren aufleuchtet, unten Münzen, oben Edelsteine. Ein Tag bringt eine riesige Ernte, die viele Stufen auf einmal überspringt. Ein Rahmen holt Belohnungen in beliebiger Reihenfolge, die Edelstein-Spur öffnet sich, sobald sie gekauft ist, der Himmel wird zur Dämmerung, wenn die Saison endet, und zur Nacht, wenn nichts mehr abzuholen ist.",
    },
    caption: {
      en: "Each tier costs 1000 experience and the ladder stops at 30. A coin on the free lane pays 50, a gem on the bought lane 100. After day 56 nothing more is earned, and for 7 more days rewards can still be taken. The clock runs fast here: a day passes in a sixth of a second.",
      de: "Jede Stufe kostet 1000 Erfahrung, und die Leiter endet bei 30. Eine Münze auf der freien Spur bringt 50, ein Edelstein auf der gekauften Spur 100. Nach Tag 56 wird nichts mehr verdient, und 7 Tage lang kann man Belohnungen noch abholen. Die Uhr läuft hier schnell: Ein Tag vergeht in einer Sechstelsekunde.",
    },
    try: {
      en: "Take tier 5 before tier 1: order does not matter. Go up to the gem lane before buying it and nothing is paid; buy it late and every tier you reached is open on it at once. Wait past day 56 and take a coin while the sky is dusk; at night nothing pays.",
      de: "Hol Stufe 5 vor Stufe 1: Die Reihenfolge ist egal. Geh vor dem Kauf auf die Edelstein-Spur, und nichts wird gezahlt; kauf sie spät, und jede erreichte Stufe ist dort sofort offen. Warte über Tag 56 hinaus und hol eine Münze, solange Dämmerung ist; in der Nacht zahlt nichts mehr.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "choose a tier", de: "Stufe wählen" },
    { buttons: ["up", "down"], en: "gem lane, coin lane", de: "Edelstein-, Münzspur" },
    { buttons: ["a"], en: "take the reward", de: "Belohnung holen" },
    { buttons: ["b"], en: "buy the gem lane", de: "Edelstein-Spur kaufen" },
  ],
  posterTicks: 720,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const day = dayOf(tick);
    let season = w.season;
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    // a new day, and in the middle of each day what the work brought; the reference refuses it after the end
    if (day !== dayOf(w.tick)) season = reduce(season, { type: "look", day }, P);
    if (tick % DAY_TICKS === DAY_TICKS / 2) {
      const before = season.xp;
      season = reduce(season, { type: "earn", day, xp: work(day) }, P);
      const got = season.xp - before;
      pop = { text: got > 0 ? `+${got}` : "0", ink: got > 0 ? "g" : "m", x: w.x, y: GROUND - 30, left: 9 };
    }

    const cursor = { ...w.cursor };
    if (input.pressed.right) cursor.tier = Math.min(P.tiers, cursor.tier + 1);
    if (input.pressed.left) cursor.tier = Math.max(1, cursor.tier - 1);
    if (input.pressed.up) cursor.lane = "paid";
    if (input.pressed.down) cursor.lane = "free";
    if (input.pressed.a) {
      season = reduce(season, { type: "claim", day, tier: cursor.tier, lane: cursor.lane }, P);
      pop = { text: season.paid > 0 ? `+${season.paid}` : "x", ink: season.paid > 0 ? "g" : "r", x: cellX(cursor.tier) + 3, y: (cursor.lane === "paid" ? PAID_Y : FREE_Y) - 8, left: 30 };
    } else if (input.pressed.b) season = reduce(season, { type: "buy", day }, P);

    // she walks between the hive and the flowers while the season runs, and rests after
    const working = phase(season) === "running" || phase(season) === "top";
    const target = working ? (Math.floor(tick / 90) % 2 === 0 ? 150 : 60) : 30;
    const move = Math.abs(target - w.x) > 1 ? Math.sign(target - w.x) : 0;

    const closed = phase(season) === "closed" ? w.closed + 1 : 0;
    if (closed > CLOSED_TICKS) return { ...fresh(), restarted: true };
    return { season, tick, cursor, pop, x: w.x + move, walk: stepPhase(w.walk, move), closed, restarted: false };
  },

  draw(w, s) {
    const season = w.season;
    const now = phase(season);
    const reached = tierReached(season, P);
    sky(s, now === "claiming" ? "dusk" : now === "closed" ? "night" : "day", w.tick / 40);
    block(s, 0, GROUND, W, 22, now === "closed" ? "stone" : "grass");
    draw(s, sprite("hive"), 160, GROUND - 10);
    draw(s, sprite("tree"), 196, GROUND - 18);
    for (let i = 0; i < 5; i++) draw(s, sprite("flower"), 50 + i * 9, GROUND - 7);
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.x < 100 && Math.floor(w.tick / 90) % 2 === 1 ? -1 : 1, pose: now === "running" || now === "top" ? "walk" : "stand" });
    if (w.pop.left > 0 && w.pop.y < GROUND) digits(s, w.pop.text, w.pop.x - Math.floor(digitsWidth(w.pop.text) / 2), w.pop.y, w.pop.ink);

    // the calendar: 56 days of season, then 7 days for claiming
    panel(s, 3, 3, 170, 13);
    disc(s, 9, 9, 3, now === "closed" ? "e" : "y");
    digits(s, season.day, 15, 7, "k");
    const length = season.closeDay;
    const span = 140;
    const endAt = Math.round((season.endDay / length) * span);
    rect(s, 29, 6, span + 2, 7, "k");
    rect(s, 30, 7, endAt, 5, "a");
    rect(s, 30 + endAt, 7, span - endAt, 5, "p");
    rect(s, 30, 7, Math.round((Math.min(season.day, length) / length) * span), 5, season.day >= season.endDay ? "o" : "y");
    // the rewards taken so far
    panel(s, W - 50, 3, 47, 13);
    draw(s, COIN, W - 47, 7);
    digits(s, season.coins, W - 7 - digitsWidth(season.coins), 7, "k");

    // the ladder: the tier reached, the way to the next one, and both lanes of rewards
    panel(s, 2, 74, W - 4, 59, "c");
    digits(s, reached, 6, 79, "k");
    bar(s, LEFT, 78, P.tiers * CELL + 1, 7, Math.min(1, season.xp / season.topXp), "y");
    for (let t = 5; t <= P.tiers; t += 5) digits(s, t, cellX(t) + 3 - Math.floor(digitsWidth(t) / 2), 115, "n");
    draw(s, season.premium ? GEM : sprite("lock"), 5, season.premium ? PAID_Y + 2 : PAID_Y);
    draw(s, COIN, 6, FREE_Y + 2);
    for (let t = 1; t <= P.tiers; t++) {
      const x = cellX(t);
      for (const lane of ["paid", "free"] as const) {
        const y = lane === "paid" ? PAID_Y : FREE_Y;
        const taken = (lane === "paid" ? season.claimedPremium : season.claimedFree)[t - 1];
        const open = t <= reached && (lane === "free" || season.premium) && now !== "closed";
        rect(s, x, y, CELL - 1, 9, taken ? "l" : open ? "w" : "n");
        if (taken) draw(s, TICKED, x, y + 2);
        else if (t <= reached || now !== "closed") draw(s, lane === "paid" ? GEM : COIN, x, y + 2);
        if (!open && !taken) dither(s, x, y, CELL - 1, 9, "n");
      }
    }
    const cx = cellX(w.cursor.tier) - 1;
    const cy = (w.cursor.lane === "paid" ? PAID_Y : FREE_Y) - 1;
    frame(s, cx, cy, CELL + 1, 11, "b");
    frame(s, cx - 1, cy - 1, CELL + 3, 13, "b");
    if (now === "closed") dither(s, 2, 74, W - 4, 59, "n", true);
    if (w.pop.left > 0 && w.pop.y > GROUND) digits(s, w.pop.text, w.pop.x - Math.floor(digitsWidth(w.pop.text) / 2), w.pop.y - Math.floor((30 - w.pop.left) / 6), w.pop.ink);
  },

  state: (w) => phase(w.season),
  restarted: (w) => w.restarted,

  autoplay(_tick, w) {
    // by the season's own clock, which starts again with every new season
    const t = w.tick;
    const season = w.season;
    const done = (p: (typeof PLAN)[number]) =>
      p.tier === undefined ? season.premium : (p.lane === "paid" ? season.claimedPremium : season.claimedFree)[p.tier - 1] || (phase(season) === "closed" && t > p.at + 40);
    const next = PLAN.find((p) => !done(p));
    if (!next) return [];
    const press = (b: Button): Button[] => (t % 6 === 0 ? [b] : []);
    // the frame walks to the next reward early; it is taken from its tick on
    if (next.tier === undefined) return t >= next.at ? press("b") : [];
    if (w.cursor.lane !== next.lane) return press(next.lane === "paid" ? "up" : "down");
    if (w.cursor.tier < next.tier) return press("right");
    if (w.cursor.tier > next.tier) return press("left");
    return t >= next.at ? press("a") : [];
  },
};
