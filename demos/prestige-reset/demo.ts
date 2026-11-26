/* Prestige reset, playable: the beekeeper harvests honey and sets up more hives with it, and when
   the meadow has given enough she can give it all up for golden stars that stay for good. What a
   harvest brings, what a hive costs, how many stars everything ever earned is worth, what a reset
   pays, keeps and throws away, and when it is refused are this blueprint's reference code. The
   harvest of 10, the meadow and the board that asks before a reset are the demo's own. */

import { type Demo, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dither, draw, keycap, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, multiplier, pendingGain, phase, pointsWorth, reduce, upgradePrice } from "./reference.ts";

const GROUND = 112;
const HARVEST = 10; // honey one harvest brings before hives and stars: the demo's own
const BOARD_TICKS = 120; // how long the board waits for the second press
const PER_ROW = 11;
const RIGHT = turned(sprite("arrow"), 1);

interface World {
  run: State;
  tick: number;
  /** Ticks the reset board has been open, or -1 while it is shut. */
  board: number;
  /** The last thing that rose over the meadow: a harvest, a hive, a refused reset. */
  pop: { text: string; ink: "g" | "r" | "o"; left: number };
  /** Ticks left of the reset: the hives go up in smoke and a star flies up. */
  reset: number;
  /** Ticks left to show that a reset was refused. */
  refused: number;
}

const fresh = (): World => ({ run: initialState(DEFAULT_PARAMS), tick: 0, board: -1, pop: { text: "", ink: "g", left: 0 }, reset: 0, refused: 0 });

const hiveAt = (i: number) => ({ x: 60 + (i % PER_ROW) * 16 + (Math.floor(i / PER_ROW) % 2) * 8, y: GROUND - 10 - Math.floor(i / PER_ROW) * 7 });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper harvests honey in a meadow and sets up one hive after another, so each harvest brings more. A long bar at the top fills with everything she ever earned and turns into golden stars. When she resets, the hives vanish in smoke and the honey goes to zero, but the stars and the long bar stay, and every harvest after brings more.",
      de: "Eine Imkerin als Pixel Art erntet Honig auf einer Wiese und stellt einen Bienenstock nach dem anderen auf, sodass jede Ernte mehr bringt. Ein langer Balken oben füllt sich mit allem, was sie je verdient hat, und wird zu goldenen Sternen. Wenn sie neu anfängt, verschwinden die Stöcke im Rauch und der Honig fällt auf null, aber die Sterne und der lange Balken bleiben, und jede Ernte danach bringt mehr.",
    },
    caption: {
      en: "The first star needs 1000 honey earned in all, the second 4000, the third 9000: four times the work for twice the stars. Each star adds 10 percent to every harvest. A reset pays only stars not paid yet, and one worth less than 1 star is refused.",
      de: "Der erste Stern braucht insgesamt 1000 verdienten Honig, der zweite 4000, der dritte 9000: viermal die Arbeit für doppelt so viele Sterne. Jeder Stern legt 10 Prozent auf jede Ernte. Ein Neuanfang zahlt nur Sterne, die noch nicht gezahlt sind, und einer, der weniger als 1 Stern wert ist, wird abgelehnt.",
    },
    try: {
      en: "Press up early: the board shows +0 in red and a second press changes nothing. Harvest past 1000, press up twice, and watch the hives go while the long bar stays where it was. Then reset again at once: nothing is paid twice. With 2 stars the first harvest of the new run brings 12 instead of 10.",
      de: "Drück früh nach oben: Die Tafel zeigt +0 in Rot, und ein zweiter Druck ändert nichts. Ernte über 1000, drück zweimal nach oben und sieh, wie die Stöcke verschwinden, während der lange Balken bleibt, wo er war. Fang dann gleich noch einmal an: Nichts wird doppelt gezahlt. Mit 2 Sternen bringt die erste Ernte des neuen Laufs 12 statt 10.",
    },
  },
  controls: [
    { buttons: ["a"], en: "harvest honey", de: "Honig ernten" },
    { buttons: ["b"], en: "set up a hive", de: "Stock aufstellen" },
    { buttons: ["up"], en: "start over, press twice", de: "neu anfangen, zweimal" },
  ],
  posterTicks: 720,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    let run = w.run;
    let board = w.board >= 0 ? w.board + 1 : -1;
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    let reset = Math.max(0, w.reset - 1);
    let refused = Math.max(0, w.refused - 1);

    // one thing a tick, so that every change is one move of the blueprint: the second press first
    const confirm = input.pressed.up && board >= 0;
    if (input.pressed.a && !confirm) {
      const before = run.coins;
      run = reduce(run, { type: "earn", amount: HARVEST }, DEFAULT_PARAMS);
      pop = { text: `+${Math.floor(run.coins - before + 1e-9)}`, ink: "g", left: 24 };
    } else if (input.pressed.b && !confirm) {
      const price = upgradePrice(run, DEFAULT_PARAMS);
      run = reduce(run, { type: "buy" }, DEFAULT_PARAMS);
      pop = run.outcome === "refused" ? { text: `${price}`, ink: "r", left: 24 } : { text: `-${price}`, ink: "o", left: 24 };
    } else if (input.pressed.up) {
      if (board < 0) board = 0;
      else {
        // the second press: the reference pays, or refuses
        run = reduce(run, { type: "prestige" }, DEFAULT_PARAMS);
        if (run.outcome === "refused") refused = 30;
        else reset = 40;
        board = -1;
      }
    }
    if (board > BOARD_TICKS) board = -1;
    return { run, tick, board, pop, reset, refused };
  },

  draw(w, s) {
    const r = w.run;
    const P = DEFAULT_PARAMS;
    sky(s, "meadow", w.tick / 40);
    draw(s, sprite("tree"), 2, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // a table with the harvest on it
    rect(s, 30, GROUND - 9, 20, 2, "t");
    rect(s, 32, GROUND - 7, 2, 7, "h");
    rect(s, 46, GROUND - 7, 2, 7, "h");
    for (let j = 0; j < Math.min(3, Math.floor(r.coins / 50)); j++) draw(s, sprite("jar"), 31 + j * 6, GROUND - 18);

    // the hives of this run, back row first; on a reset they go up in smoke
    const gone = w.reset > 0 ? r.resets : -1;
    const count = w.reset > 0 ? 0 : r.upgrades;
    for (let i = count - 1; i >= 0; i--) {
      const at = hiveAt(i);
      draw(s, sprite("hive"), at.x, at.y);
    }
    if (gone >= 0) for (let i = 0; i < 8; i++) draw(s, sprite("puff", w.reset < 20 ? 1 : 0), 64 + i * 20, GROUND - 14 - (40 - w.reset) / 3);
    for (let b = 0; b < Math.min(6, r.upgrades + 1); b++) {
      const a = w.tick * 0.05 + b * 1.7;
      draw(s, sprite("bee", Math.floor(w.tick / 6) + b), 70 + b * 26 + Math.cos(a) * 8, GROUND - 30 + Math.sin(a * 1.4) * 4);
    }
    keeper(s, 20, GROUND, { pose: "stand", facing: 1, arm: w.pop.left > 12 && w.pop.ink === "g" ? 2.2 : undefined });
    if (w.pop.left > 0) digits(s, w.pop.text, 40 - Math.floor(digitsWidth(w.pop.text) / 2), GROUND - 28 - Math.floor((24 - w.pop.left) / 4), w.pop.ink);
    if (w.reset > 0) draw(s, sprite("star"), 120, 30 + w.reset);

    // this run: honey to spend, and how much each harvest is worth now
    panel(s, 3, 3, 52, 13);
    draw(s, sprite("jar"), 5, 5);
    digits(s, Math.floor(r.coins), 51 - digitsWidth(Math.floor(r.coins)), 7, "k");
    // what stays: the stars and what they add to every harvest
    panel(s, 58, 3, 58, 13);
    draw(s, sprite("star"), 61, 6);
    digits(s, r.points, 71, 7, "k");
    const bonus = `+${Math.round((multiplier(r, P) - 1) * 100)}%`;
    digits(s, bonus, 112 - digitsWidth(bonus), 7, "o");
    // everything ever earned, towards the next star: from n*n thousand to (n+1)*(n+1) thousand
    const n = pointsWorth(r.lifetime, P);
    const from = P.threshold * n * n;
    const to = P.threshold * (n + 1) * (n + 1);
    panel(s, 3, 18, W - 6, 13);
    bar(s, 6, 21, 150, 7, (r.lifetime - from) / (to - from), "o");
    const life = `${Math.floor(r.lifetime)}/${to}`;
    digits(s, life, 160, 22, "k");
    draw(s, sprite("star"), W - 12, 21);
    // what a reset would pay right now
    const pending = pendingGain(r, P);
    if (pending > 0) {
      panel(s, W - 34, 33, 31, 13, Math.floor(w.tick / 15) % 2 === 0 ? "c" : "a");
      draw(s, sprite("star"), W - 31, 36);
      digits(s, `+${pending}`, W - 21, 37, "g");
    }

    if (w.board >= 0) {
      // the board asks first: what the reset pays, and what it takes away
      dither(s, 0, 48, W, H - 48, "k", true);
      panel(s, 64, 50, 112, 48, "c");
      draw(s, sprite("star"), 72, 55);
      digits(s, `+${pending}`, 82, 56, pending >= P.minGain ? "g" : "r");
      draw(s, sprite("jar"), 72, 66);
      digits(s, `${Math.floor(r.coins)}`, 83, 69, "k");
      draw(s, RIGHT, 112, 69);
      digits(s, "0", 120, 69, "r");
      draw(s, sprite("hive"), 70, 82);
      digits(s, `${r.upgrades}`, 87, 84, "k");
      draw(s, RIGHT, 112, 84);
      digits(s, "0", 120, 84, "r");
      // the key to press again, with an arrow pointing up
      keycap(s, 150, 58, Math.floor(w.tick / 12) % 2 === 0, 13);
      draw(s, sprite("arrow"), 154, 59);
      bar(s, 146, 72, 22, 4, 1 - w.board / BOARD_TICKS, "m");
    }
    if (w.refused > 0) digits(s, "x", W / 2 - 1, 60 - (30 - w.refused) / 3, "r");
  },

  state: (w) => phase(w.run, DEFAULT_PARAMS),

  autoplay(tick, w) {
    const t = tick % 720;
    // an early try that is refused, then harvests until two stars are ready, a reset, and a fresh start
    if (between(t, 60, 62) || between(t, 90, 92)) return ["up"];
    if (between(t, 400, 402) || between(t, 440, 442)) return ["up"];
    if (between(t, 390, 470)) return [];
    const every = t < 400 ? 8 : 12;
    if (t % every < 2) return ["a"];
    if (t % every === 4 && w.run.coins >= upgradePrice(w.run, DEFAULT_PARAMS) && w.run.upgrades < 2 * PER_ROW) return ["b"];
    return [];
  },
};
