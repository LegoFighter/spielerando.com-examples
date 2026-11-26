/* Combo system, playable: a dusty rug hangs on the line in the yard, and the beekeeper beats it with
   a carpet beater. Pressed at the right moment, each whack links to the next and knocks out more
   dust; the fourth is the big one, and after it she has to catch her breath. Which press counts,
   when the chain drops, how much each whack does and how long the rest lasts are this blueprint's
   reference code. The rug, its dust and the clean rugs counted are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { W, bar, block, digits, digitsWidth, dot, draw, keycap, line, panel, pips, rect, ring, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const KX = 102; // where the beekeeper stands
const RUG_X = 112; // the left edge of the rug
const RUG_W = 40;
const RUG_H = 40;
const LINE_Y = 56; // the washing line
const DUST = 100; // how much dust a rug holds: the demo's own

interface Cloud {
  x: number;
  y: number;
  vx: number;
  vy: number;
  left: number;
}

interface World {
  combo: State;
  dust: number;
  rugs: number;
  clouds: Cloud[];
  /** How far the rug still swings from the last whack. */
  swing: number;
  pop: { text: string; big: boolean; left: number };
  /** Chains begun so far: the autoplay plays them in three different ways. */
  chains: number;
  /** The longest chain that went all the way round, and the dust it knocked out. */
  best: number;
  tick: number;
  aHeld: boolean;
  /** Ticks left to show that a press during the rest did nothing. */
  ignored: number;
}

const stateOf = (c: State) => (c.phase === "attack" && c.chain >= P.maxChain ? "finisher" : c.phase);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper beats a striped rug hanging on a washing line in a yard. Four lamps at the top light up one by one as her whacks link into a chain, a green bar shows the moment for the next press, and each whack throws out a bigger cloud of dust with a number over the rug: 10, 13, 16 and 19.",
      de: "Eine Imkerin als Pixel Art klopft einen gestreiften Teppich aus, der im Hof auf der Wäscheleine hängt. Vier Lämpchen oben leuchten nacheinander auf, wenn ihre Schläge eine Kette bilden, ein grüner Balken zeigt den Moment für den nächsten Druck, und jeder Schlag wirft eine größere Staubwolke mit einer Zahl über dem Teppich: 10, 13, 16 und 19.",
    },
    caption: {
      en: "Each whack lasts 0.24 seconds. A press during it is kept for its end; after it, the green bar gives you 0.3 seconds for the next one. Miss it and the chain is back at 0. The fourth whack ends the chain with a rest of 0.55 seconds that ignores every press.",
      de: "Jeder Schlag dauert 0,24 Sekunden. Ein Druck währenddessen wird für sein Ende gemerkt; danach gibt dir der grüne Balken 0,3 Sekunden für den nächsten. Verpasst du ihn, ist die Kette wieder bei 0. Der vierte Schlag beendet die Kette mit einer Pause von 0,55 Sekunden, in der jeder Druck ins Leere geht.",
    },
    try: {
      en: "Press once, wait for the green bar, press again: the lamps go 1, 2, 3, 4 and the numbers climb by 3. Then hammer the button as fast as you can: still only one lamp per whack, never faster. Press during the rest after the fourth: the key shows over her hat with a red cross, and nothing happens.",
      de: "Drück einmal, warte auf den grünen Balken, drück wieder: Die Lämpchen gehen 1, 2, 3, 4, und die Zahlen steigen um 3. Dann hämmere so schnell du kannst auf die Taste: trotzdem nur ein Lämpchen pro Schlag, nie schneller. Drück in der Pause nach dem vierten: Die Taste erscheint mit rotem Kreuz über ihrem Hut, und nichts passiert.",
    },
  },
  controls: [{ buttons: ["a"], en: "whack the rug", de: "Teppich klopfen" }],
  posterTicks: 600,

  start: () => ({ combo: initialState(P), dust: DUST, rugs: 0, clouds: [], swing: 0, pop: { text: "", big: false, left: 0 }, chains: 0, best: 0, tick: 0, aHeld: false, ignored: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const before = w.combo;
    const combo = step(before, { pressed: input.pressed.a }, P, TICK);
    let { dust, rugs, chains, best } = w;
    let clouds = w.clouds.map((c) => ({ ...c, x: c.x + c.vx, y: c.y + c.vy, vy: c.vy + 0.02, left: c.left - 1 })).filter((c) => c.left > 0);
    let swing = w.swing * 0.9;
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    let ignored = Math.max(0, w.ignored - 1);
    if (input.pressed.a && before.phase === "recovery") ignored = 24;
    if (combo.hit > 0) {
      if (combo.chain === 1) chains++;
      // the dust that comes out is what the whack is worth; a bigger whack, a bigger cloud
      const out = Math.min(dust, combo.hit);
      dust -= out;
      swing = combo.chain >= P.maxChain ? 7 : 3 + combo.chain;
      const n = Math.round(combo.hit / 2);
      for (let i = 0; i < n; i++) {
        const r = scatter(tick * 31 + i);
        clouds.push({ x: RUG_X + 4 + r * (RUG_W - 8), y: LINE_Y + 6 + scatter(tick * 17 + i) * (RUG_H - 12), vx: 0.4 + scatter(tick + i * 7) * 0.9, vy: -0.5 - scatter(tick * 3 + i) * 0.5, left: 30 + Math.floor(r * 20) });
      }
      pop = { text: String(combo.hit), big: combo.chain >= P.maxChain, left: 40 };
      if (combo.chain >= P.maxChain) best = Math.max(best, combo.landed);
    }
    // a clean rug is taken in and a dusty one hung up
    if (dust <= 0 && combo.phase === "idle") {
      dust = DUST;
      rugs++;
      clouds = [];
    }
    return { combo, dust, rugs, clouds, swing, pop, chains, best, tick, aHeld: input.held.a, ignored };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 60);
    // a fence at the back, the line on two posts, the hives further off
    for (let x = 0; x < W; x += 12) rect(s, x + 2, GROUND - 22, 3, 22, "d");
    rect(s, 0, GROUND - 18, W, 2, "d");
    rect(s, 0, GROUND - 9, W, 2, "d");
    draw(s, sprite("hive"), 14, GROUND - 10);
    draw(s, sprite("hive"), 210, GROUND - 10);
    block(s, 0, GROUND, W, 27, "grass");
    rect(s, RUG_X - 30, LINE_Y - 2, 3, GROUND - LINE_Y + 2, "t");
    rect(s, RUG_X + RUG_W + 12, LINE_Y - 2, 3, GROUND - LINE_Y + 2, "t");
    line(s, RUG_X - 28, LINE_Y, RUG_X + RUG_W + 13, LINE_Y, "k");

    // the rug, swinging after a whack, its dust showing as dots that thin out
    const sway = Math.round(Math.sin(w.tick / 2) * w.swing);
    for (let y = 0; y < RUG_H; y++) {
      const off = Math.round((sway * y) / RUG_H);
      rect(s, RUG_X + off, LINE_Y + 1 + y, RUG_W, 1, y % 10 < 2 ? "r" : y % 10 < 4 ? "y" : "b");
    }
    for (let i = 0; i < Math.round((w.dust / DUST) * 70); i++) {
      const y = Math.floor(scatter(i + 900) * RUG_H);
      dot(s, RUG_X + Math.round((sway * y) / RUG_H) + Math.floor(scatter(i + 800) * RUG_W), LINE_Y + 1 + y, "d");
    }
    for (let x = 0; x < RUG_W; x += 3) dot(s, RUG_X + sway + x + 1, LINE_Y + RUG_H + 1, "y");
    for (const c of w.clouds) draw(s, sprite("puff", c.left < 12 ? 1 : 0), c.x - 3, c.y - 2);

    // the beekeeper and the beater: raised before a whack lands, brought down as it plays out
    const now = stateOf(w.combo);
    const swinging = w.combo.phase === "attack";
    const progress = swinging ? 1 - w.combo.timer / P.attackTime : 1;
    const angle = swinging ? (w.combo.chain >= P.maxChain ? 3.1 - progress * 1.6 : 2.6 - progress * 1.1) : w.combo.phase === "recovery" ? 1.25 : 1.1;
    keeper(s, KX, GROUND, { pose: now === "recovery" ? "crouch" : "stand", facing: 1, arm: angle });
    const sy = GROUND - (now === "recovery" ? 9 : 14);
    const hx = KX + Math.sin(angle) * 4;
    const hy = sy + Math.cos(angle) * 4;
    const ex = KX + Math.sin(angle) * 15;
    const ey = sy + Math.cos(angle) * 15;
    line(s, hx, hy, ex, ey, "t");
    ring(s, ex + Math.sin(angle) * 2, ey + Math.cos(angle) * 2, 2.5, "h");

    if (w.pop.left > 0) {
      const y = LINE_Y - 12 - Math.floor((40 - w.pop.left) / 5);
      digits(s, w.pop.text, RUG_X + RUG_W / 2 - Math.floor(digitsWidth(w.pop.text) / 2), y, w.pop.big ? "r" : "k");
    }
    // a press during the rest: the key shows over her hat, crossed out
    if (w.ignored > 0) {
      keycap(s, KX - 5, GROUND - 40, true);
      digits(s, "x", KX + 6, GROUND - 39, "r");
    }

    // the chain: a lamp for each whack, the time left for the next press, the rest after the last
    panel(s, 3, 3, 76, 20);
    pips(s, 8, 7, P.maxChain, w.combo.chain, w.combo.chain >= P.maxChain ? "r" : "y", "n", 4);
    if (w.combo.phase === "link") bar(s, 6, 15, 70, 5, w.combo.timer / P.linkWindow, "g");
    else if (w.combo.phase === "attack") bar(s, 6, 15, 70, 5, w.combo.timer / P.attackTime, w.combo.queued ? "o" : "w");
    else if (w.combo.phase === "recovery") bar(s, 6, 15, 70, 5, w.combo.timer / P.finisherRecovery, "m");
    digits(s, w.combo.landed, 38, 7, "k");
    // rugs beaten clean
    panel(s, 84, 3, 30, 12);
    rect(s, 88, 6, 8, 6, "b");
    rect(s, 88, 7, 8, 1, "r");
    digits(s, w.rugs, 100, 6, "k");
    keycap(s, W - 13, 4, w.aHeld);
  },

  state: (w) => stateOf(w.combo),

  autoplay(_tick, w) {
    const c = w.combo;
    const tap = !w.aHeld;
    // three ways in turn: press in each window; press during each whack; press once and let it drop
    const way = (w.chains + 2) % 3;
    if (c.phase === "idle") return tap && w.tick % 50 === 0 ? ["a"] : [];
    if (c.phase === "recovery") return way === 1 && w.tick % 8 === 0 ? ["a"] : [];
    if (way === 0 && c.phase === "link" && c.timer < P.linkWindow - 0.1) return tap ? ["a"] : [];
    if (way === 1 && c.phase === "attack" && c.timer < P.attackTime - 0.08) return tap ? ["a"] : [];
    return [];
  },
};
