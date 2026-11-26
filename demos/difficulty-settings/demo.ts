/* Difficulty settings, playable: beetles crawl into the honey pantry and the beekeeper swats them.
   A dial at the top picks relaxed, normal or hard, and can be locked. How much a bite takes from her,
   how tough a beetle is, how many coins it leaves, what a beetle keeps when the dial turns in the
   middle of a fight, and whether the dial may turn at all are this blueprint's reference code. The
   beetles, the swatting and her strength are the demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, frame, panel, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, LEVELS, type Level, type State, damageTaken, enemyHealth, initialState, lootAmount, phase, reduce, rescaleHealth } from "./reference.ts";

const P = DEFAULT_PARAMS;
const FLOOR = 112;
const HER = 62;
const REACH = 16; // a beetle this close bites, and can be swatted
const STRENGTH = 60; // her health: the demo's own
const BITE = 10; // what a beetle's bite is worth on normal
const BEETLE = 80; // a beetle's health on normal
const DROP = 4; // the coins a beetle leaves on normal
const SWAT = 20; // what a swat takes off a beetle, the same on every setting
const BITE_EVERY = 50;
const ICONS = { relaxed: sprite("flower"), normal: sprite("bee"), hard: sprite("wasp") } as const;

/** A beaten beetle, grey and on its back. */
const ON_BACK = turned(recolor(sprite("beetle", 0), { r: "n", p: "m" }), 2);

/** Her broom, bristles up: turned for the swing and for resting on the floor. */
const BROOM = make(`
.yyy.
yyyyy
yoyoy
.ooo.
..t..
..t..
..t..
..t..
..h..
`)[0];
const BROOM_FORWARD = turned(BROOM, 1);
const BROOM_DOWN = turned(BROOM, 2);

interface Beetle {
  x: number;
  hp: number;
  max: number;
  /** Ticks until it bites again. */
  bite: number;
  /** Ticks it has lain on its back, or -1 while it lives. */
  down: number;
}

interface World {
  dial: State;
  hp: number;
  coins: number;
  beetle: Beetle | null;
  /** Ticks until the next beetle comes in. */
  wait: number;
  beaten: number;
  /** A number over her or over the beetle: what a bite took, what a beetle left. */
  hurt: { value: number; left: number };
  loot: { value: number; x: number; left: number };
  swing: number;
  /** Ticks left to show that the locked dial did not turn. */
  refused: number;
  /** Ticks since she was knocked out, or -1. */
  out: number;
  tick: number;
  runs: number;
  fresh: boolean;
}

function newRun(runs: number): World {
  return { dial: initialState(P), hp: STRENGTH, coins: 0, beetle: null, wait: 1, beaten: 0, hurt: { value: 0, left: 0 }, loot: { value: 0, x: 0, left: 0 }, swing: 0, refused: 0, out: -1, tick: 0, runs, fresh: false };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper guards shelves of honey jars in a pantry while beetles crawl in from the right. A dial at the top shows a flower, a bee and a wasp for relaxed, normal and hard. When the dial moves, the beetle's health bar keeps its share but its numbers change, and its bites take 5, 10 or 15. On hard with the dial locked she is worn down and a new game begins.",
      de: "Eine Imkerin als Pixel Art bewacht in einer Vorratskammer Regale mit Honiggläsern, während von rechts Käfer hereinkrabbeln. Ein Regler oben zeigt Blume, Biene und Wespe für entspannt, normal und schwer. Wenn er sich bewegt, behält der Lebensbalken des Käfers seinen Anteil, aber seine Zahlen ändern sich, und seine Bisse nehmen 5, 10 oder 15. Auf schwer mit gesperrtem Regler wird sie zermürbt, und ein neues Spiel beginnt.",
    },
    caption: {
      en: "One choice, three numbers: on relaxed a bite of 10 takes 5, a beetle of 80 has 60 and a drop of 4 coins pays 5; on hard 15, 100 and 3. Turning the dial mid-fight keeps the beetle's share of health, and a locked dial stays where it is.",
      de: "Eine Wahl, drei Zahlen: Auf entspannt nimmt ein Biss von 10 nur 5, ein Käfer mit 80 hat 60, und ein Fund von 4 Münzen bringt 5; auf schwer 15, 100 und 3. Dreht man mitten im Kampf, behält der Käfer seinen Anteil am Leben, und ein gesperrter Regler bleibt, wo er ist.",
    },
    try: {
      en: "Swat a beetle down to half, then turn the dial: its bar stays at half while its numbers grow or shrink. Watch the bites: 5, 10 or 15. Lock the dial on hard and try to turn it back to relaxed: it does not move, and the beetles keep biting hard.",
      de: "Schlag einen Käfer bis zur Hälfte, dann dreh den Regler: Sein Balken bleibt bei der Hälfte, während seine Zahlen wachsen oder schrumpfen. Achte auf die Bisse: 5, 10 oder 15. Sperr den Regler auf schwer und versuch, zurück auf entspannt zu drehen: Er rührt sich nicht, und die Käfer beißen weiter hart.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "turn the dial", de: "Regler drehen" },
    { buttons: ["a"], en: "swat", de: "schlagen" },
    { buttons: ["b"], en: "lock the dial", de: "Regler sperren" },
  ],
  posterTicks: 501,

  start: () => newRun(0),

  step(w, input) {
    const tick = w.tick + 1;
    // knocked out: a moment on the floor, then a new game with the dial unlocked
    if (w.out >= 0) return w.out > 70 ? { ...newRun(w.runs + 1), fresh: true } : { ...w, out: w.out + 1, tick, fresh: false };

    let { dial, hp, coins, beetle, wait, beaten, hurt, loot, swing, refused } = w;
    const before = dial.level;
    // the dial: the reference decides whether it turns
    const turn = input.pressed.left ? -1 : input.pressed.right ? 1 : 0;
    if (turn !== 0) {
      const wanted = LEVELS[Math.max(0, Math.min(2, LEVELS.indexOf(dial.level) + turn))];
      dial = reduce(dial, { type: "choose", level: wanted }, P);
      if (dial.locked && wanted !== dial.level) refused = 30;
    }
    if (input.pressed.b) dial = reduce(dial, { type: "lock" }, P);
    const level: Level = dial.level;
    // a beetle that is already here keeps its share of health when the dial turns
    if (beetle && beetle.down < 0 && level !== before) {
      const max = enemyHealth(BEETLE, level, P);
      beetle = { ...beetle, hp: rescaleHealth(beetle.hp, beetle.max, max), max };
    }

    // beetles come in from the right, one at a time
    if (!beetle) {
      wait--;
      if (wait <= 0) {
        const max = enemyHealth(BEETLE, level, P);
        beetle = { x: 228, hp: max, max, bite: 20, down: -1 };
      }
    } else if (beetle.down >= 0) {
      beetle = beetle.down > 40 ? null : { ...beetle, down: beetle.down + 1 };
      if (!beetle) wait = 30;
    } else {
      const close = beetle.x - HER <= REACH;
      beetle = { ...beetle, x: close ? beetle.x : beetle.x - 2, bite: close ? beetle.bite - 1 : beetle.bite };
      if (close && beetle.bite <= 0) {
        const taken = damageTaken(BITE, level, P);
        hp = Math.max(0, hp - taken);
        hurt = { value: taken, left: 40 };
        beetle = { ...beetle, bite: BITE_EVERY };
      }
    }

    if (input.pressed.a && swing === 0) {
      swing = 10;
      if (beetle && beetle.down < 0 && beetle.x - HER <= REACH + 2) {
        const left = Math.max(0, beetle.hp - SWAT);
        beetle = { ...beetle, hp: left, x: beetle.x + 4 };
        if (left === 0) {
          // on its back: it leaves coins, as many as the setting says for this roll
          const value = lootAmount(DROP, level, scatter(beaten * 7 + 3), P);
          coins += value;
          loot = { value, x: beetle.x, left: 50 };
          beaten++;
          beetle = { ...beetle, down: 0 };
        }
      }
    }

    return {
      dial,
      hp,
      coins,
      beetle,
      wait,
      beaten,
      hurt: { value: hurt.value, left: Math.max(0, hurt.left - 1) },
      loot: { ...loot, left: Math.max(0, loot.left - 1) },
      swing: Math.max(0, swing - 1),
      refused: Math.max(0, refused - 1),
      out: hp <= 0 ? 0 : -1,
      tick,
      runs: w.runs,
      fresh: false,
    };
  },

  draw(w, s) {
    sky(s, "room");
    // shelves of honey behind her, a crack in the wall where the beetles come from
    for (const sy of [44, 72]) {
      rect(s, 4, sy, 42, 3, "t");
      rect(s, 4, sy + 3, 42, 1, "h");
      for (let j = 0; j < 4; j++) draw(s, sprite("jar"), 6 + j * 10, sy - 9);
    }
    // a window onto the garden
    rect(s, 104, 36, 30, 26, "h");
    rect(s, 106, 38, 26, 22, "i");
    rect(s, 106, 52, 26, 8, "l");
    rect(s, 118, 38, 2, 22, "h");
    rect(s, 106, 48, 26, 2, "h");
    draw(s, sprite("crate"), 196, FLOOR - 10);
    draw(s, sprite("crate"), 206, FLOOR - 20);
    draw(s, sprite("crate"), 206, FLOOR - 10);
    rect(s, 226, FLOOR - 16, 14, 16, "x");
    rect(s, 224, FLOOR - 12, 2, 12, "x");
    block(s, 0, FLOOR, W, H - FLOOR, "wood");

    const level = w.dial.level;
    // the beekeeper with her broom
    if (w.out >= 0) keeper(s, HER, FLOOR, { pose: "crouch", facing: 1, colors: { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } });
    else {
      const arm = w.swing > 5 ? 2.6 : w.swing > 0 ? 1.4 : 0.4;
      keeper(s, HER, FLOOR, { pose: "stand", facing: 1, arm });
      const gx = Math.round(HER - 0.5 + Math.sin(arm) * 4);
      const gy = Math.round(FLOOR - 14 + Math.cos(arm) * 4);
      if (w.swing > 5) draw(s, BROOM, gx - 2, gy - 8);
      else if (w.swing > 0) draw(s, BROOM_FORWARD, gx, gy - 2);
      else draw(s, BROOM_DOWN, gx - 2, gy);
    }
    if (w.hurt.left > 0) digits(s, `-${w.hurt.value}`, HER - 5, FLOOR - 36 - Math.floor((40 - w.hurt.left) / 6), "r");

    const b = w.beetle;
    if (b) {
      const up = b.down >= 0;
      if (up) draw(s, ON_BACK, b.x - 6, FLOOR - 8);
      else draw(s, sprite("beetle", Math.floor(w.tick / 6)), b.x - 6, FLOOR - 8, { flip: true });
      if (!up) {
        bar(s, b.x - 12, FLOOR - 16, 24, 4, b.hp / b.max, "r");
        const text = `${b.hp}/${b.max}`;
        digits(s, text, b.x - Math.floor(digitsWidth(text) / 2), FLOOR - 23, "k");
      }
    }
    if (w.loot.left > 0) {
      const rise = Math.floor((50 - w.loot.left) / 5);
      draw(s, sprite("coin", Math.floor(w.tick / 6)), w.loot.x - 9, FLOOR - 28 - rise);
      digits(s, `+${w.loot.value}`, w.loot.x, FLOOR - 26 - rise, "g");
    }

    // her strength and the coins
    panel(s, 3, 3, 62, 13);
    draw(s, sprite("heart", w.out >= 0 ? 1 : 0), 6, 6);
    bar(s, 15, 6, 30, 7, w.hp / STRENGTH, "r");
    digits(s, w.hp, 48, 7, "k");
    panel(s, W - 40, 3, 37, 13);
    draw(s, sprite("coin"), W - 37, 5);
    digits(s, w.coins, W - 26, 7, "k");

    // the dial: three settings, a frame on the chosen one, and the lock
    const dx = 80;
    panel(s, dx, 3, 82, 20, "c", w.dial.locked ? "o" : "k");
    LEVELS.forEach((l, i) => {
      const x = dx + 4 + i * 19;
      rect(s, x, 6, 16, 14, l === level ? "a" : "d");
      const icon = ICONS[l];
      draw(s, icon, x + 8 - Math.ceil(icon.width / 2), 13 - Math.ceil(icon.height / 2));
      if (l === level) frame(s, x - 1, 5, 18, 16, w.refused > 0 && Math.floor(w.refused / 4) % 2 === 0 ? "r" : "b");
    });
    const lock = sprite("lock");
    draw(s, w.dial.locked ? lock : recolor(lock, { y: "d", k: "m" }), dx + 63, 9);
    // what a bite takes on this setting, from the reference
    draw(s, sprite("heart"), dx + 92, 6);
    digits(s, `-${damageTaken(BITE, level, P)}`, dx + 101, 7, "r");
  },

  state: (w) => phase(w.dial),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // beetle one: start on normal, turn to relaxed at half health, finish it; beetle two: hard,
    // locked in the fight, a try to go back that fails, and she is worn down
    if (w.out >= 0) return [];
    const b = w.beetle;
    const t = w.tick;
    const tap = t % 14 === 0;
    if (w.beaten === 0) {
      if (b && b.down < 0 && b.hp <= b.max / 2 && w.dial.level === "normal" && tap) return ["left"];
      return b && b.down < 0 && b.x - HER <= REACH + 2 && t % 22 === 0 ? ["a"] : [];
    }
    if (!w.dial.locked) {
      if (w.dial.level !== "hard") return tap ? ["right"] : [];
      if (b && b.down < 0 && b.hp < b.max && tap) return ["b"];
    } else if (b && b.down < 0 && b.hp < b.max * 0.6 && w.refused === 0 && t % 40 === 0) return ["left"];
    return b && b.down < 0 && b.x - HER <= REACH + 2 && b.hp > b.max * 0.4 && t % 26 === 0 ? ["a"] : [];
  },
};
