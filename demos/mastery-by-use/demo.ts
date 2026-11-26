/* Mastery by use, playable: the beekeeper calms hives with her smoker, and her smoking gets better
   by being used. What a puff teaches, how tired it makes her, how fast rest wears the tiredness off
   and when she is a master all come from this blueprint's reference code. The hives, their numbers,
   the walking and the smoke are the demo's own.

   The skill starts at level 9 with 90 of the 106 the last level needs: from level 0 the ten levels
   need 427 in all, minutes of play, and a short loop could never show the top. The rule is the same
   on every level. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import type { Ink } from "../../kit/palette.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, need, phase, reduce, relevance } from "./reference.ts";

const GROUND = 108;
const SPEED = 1.5; // pixels a tick: the demo's own
const START_LEVEL = 9;
const START_XP = 90;
/** The hives, each with the level of the task it is: how hard its bees are to calm. */
const HIVES = [
  { level: 6, x: 36 },
  { level: 8, x: 92 },
  { level: 9, x: 148 },
  { level: 12, x: 204 },
];
const REACH = 24; // how near a hive she must stand for a puff to reach it
const MASTER_TICKS = 150; // how long the master's star shows before the demo starts over

const SMOKER = make(`
...e..
..mm..
.kkkk.
tkmmk.
tkmek.
tkmmk.
.kkkk.
`)[0];

interface World {
  skill: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** The number that rose over the last hive she puffed at. */
  pop: { text: string; ink: Ink; x: number; left: number; star: boolean };
  /** Smoke on its way from her hand to a hive. */
  smoke: { from: number; to: number; left: number; thin: boolean } | null;
  /** Per hive: ticks its bees still sit calm. */
  calm: number[];
  /** Ticks since the skill became mastered. */
  mastered: number;
  restarted: boolean;
}

const fresh = (): World => ({
  skill: { level: START_LEVEL, xp: START_XP, tiredness: 0 },
  x: 128,
  facing: 1,
  walk: 0,
  tick: 0,
  pop: { text: "", ink: "k", x: 0, left: 0, star: false },
  smoke: null,
  calm: HIVES.map(() => 0),
  mastered: 0,
  restarted: false,
});

const nearest = (x: number) => {
  let best = -1;
  HIVES.forEach((h, i) => {
    if (Math.abs(h.x - x) <= REACH && (best < 0 || Math.abs(h.x - x) < Math.abs(HIVES[best].x - x))) best = i;
  });
  return best;
};

/** A gain as the pop shows it: at most two places after the point. */
const shown = (gain: number) => String(Math.round(gain * 100) / 100);

/** What the poster does: [from tick, to tick, what]. A number walks to that place, "puff" puffs every 24 ticks, "spam" every 4. */
const PLAN: [number, number, number | "puff" | "spam" | "rest"][] = [
  [0, 66, "puff"], // spaced puffs at the hive of her own level: 1 each
  [70, 150, "spam"], // the same puff over and over: less each time, until she is worn
  [150, 200, "rest"],
  [200, 252, 56], // to the easy hive, 6
  [252, 282, "puff"],
  [282, 304, 72], // to hive 8
  [304, 348, "puff"],
  [348, 428, 184], // to hive 12
  [428, 700, "puff"],
];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks between four beehives, each with a number on a sign, and puffs smoke at them. Over each puff a number rises: 1 at first, smaller and smaller when she puffs fast, nothing at the hive marked 6. A bar at the top fills until her level reaches 10 and a star shows.",
      de: "Eine Imkerin als Pixel Art geht zwischen vier Bienenstöcken mit je einer Zahl auf einem Schild hin und her und gibt ihnen Rauch. Über jedem Zug steigt eine Zahl auf: erst 1, dann immer weniger, wenn sie schnell hintereinander raucht, und am Stock mit der 6 gar nichts. Ein Balken oben füllt sich, bis ihre Stufe 10 erreicht und ein Stern erscheint.",
    },
    caption: {
      en: "Her smoking starts at level 9 and needs 106 to reach the top level, 10. A rested puff at a hive of her level or above teaches 1, every puff tires her by 0.15 and rest takes off 0.5 a second; worn out she still learns 0.1. Hives 3 levels below her teach nothing.",
      de: "Ihr Räuchern beginnt auf Stufe 9 und braucht 106 bis zur obersten Stufe, der 10. Ein ausgeruhter Zug an einem Stock ihrer Stufe oder darüber bringt 1, jeder Zug ermüdet sie um 0,15, und Ruhe nimmt 0,5 pro Sekunde weg; ganz erschöpft lernt sie noch 0,1. Stöcke 3 Stufen unter ihr bringen nichts.",
    },
    try: {
      en: "Puff at the hive marked 9 as fast as you can: the numbers fall towards 0.1 and the bar at the top right turns red. Stand still for two seconds and the full 1 is back. The hive marked 6 gives nothing and leaves her bar alone, and 12 gives no more than 9.",
      de: "Gib dem Stock mit der 9 so schnell du kannst Rauch: Die Zahlen fallen Richtung 0,1, und der Balken oben rechts wird rot. Bleib zwei Sekunden stehen, und die volle 1 ist zurück. Der Stock mit der 6 bringt nichts und lässt ihren Balken in Ruhe, und die 12 bringt nicht mehr als die 9.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "puff smoke", de: "Rauch geben" },
  ],
  posterTicks: 720,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * SPEED;
    const x = Math.max(8, Math.min(W - 8, w.x + move));
    let facing = move !== 0 ? Math.sign(move) : w.facing;
    // rest: the reference takes tiredness off as time passes
    let skill = reduce(w.skill, { type: "tick", dt: TICK }, DEFAULT_PARAMS);
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    let smoke = w.smoke && w.smoke.left > 1 ? { ...w.smoke, left: w.smoke.left - 1 } : null;
    const calm = w.calm.map((c) => Math.max(0, c - 1));

    if (input.pressed.a) {
      const at = nearest(x);
      const hand = x + 4 * facing;
      if (at < 0) smoke = { from: hand, to: hand + 18 * facing, left: 16, thin: true };
      else {
        const hive = HIVES[at];
        facing = hive.x >= x ? 1 : -1;
        const before = skill;
        skill = reduce(skill, { type: "use", challenge: hive.level }, DEFAULT_PARAMS);
        // what the reference added; over a level, what was missing for the old one plus what is left over
        const gain = skill.level > before.level ? need(before.level, DEFAULT_PARAMS) - before.xp + skill.xp : skill.xp - before.xp;
        const top = phase(skill) === "mastered" && phase(before) !== "mastered";
        pop = { text: gain > 0 ? `+${shown(gain)}` : "0", ink: gain <= 0 ? "m" : gain >= DEFAULT_PARAMS.baseGain - 1e-9 ? "g" : "o", x: hive.x, left: 50, star: top };
        smoke = { from: x + 4 * facing, to: hive.x, left: 16, thin: gain > 0 && gain < 0.2 };
        if (gain > 0) calm[at] = 90;
      }
    }

    const mastered = phase(skill) === "mastered" ? w.mastered + 1 : 0;
    if (mastered > MASTER_TICKS) return { ...fresh(), tick, restarted: true };
    return { skill, x, facing, walk: stepPhase(w.walk, move), tick, pop, smoke, calm, mastered, restarted: false };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    draw(s, sprite("tree"), 2, GROUND - 18);
    draw(s, sprite("bush"), 116, GROUND - 5);
    draw(s, sprite("flower"), 64, GROUND - 7);
    draw(s, sprite("flower"), 172, GROUND - 7);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    const level = w.skill.level;
    const now = phase(w.skill);

    HIVES.forEach((hive, i) => {
      // the stand, the hive, and the sign with the hive's level and what it teaches her now
      rect(s, hive.x - 6, GROUND - 3, 2, 3, "h");
      rect(s, hive.x + 4, GROUND - 3, 2, 3, "h");
      rect(s, hive.x - 7, GROUND - 4, 14, 1, "t");
      draw(s, sprite("hive"), hive.x - 7, GROUND - 14);
      const share = now === "mastered" ? 0 : relevance(hive.level, level, DEFAULT_PARAMS);
      rect(s, hive.x, GROUND - 22, 1, 8, "t");
      panel(s, hive.x - 9, GROUND - 34, 19, 14, share > 0 ? "c" : "d");
      digits(s, hive.level, hive.x - Math.floor(digitsWidth(hive.level) / 2), GROUND - 32, share > 0 ? "k" : "m");
      pips(s, hive.x - 6, GROUND - 25, 3, Math.round(share * 3), "y", "n", 2);
      // its bees: buzzing wide while they are cross, sitting close once calmed
      for (let b = 0; b < 2; b++) {
        if (w.calm[i] > 0) {
          draw(s, sprite("bee", 0), hive.x - 9 + b * 12, GROUND - 13, { flip: b === 0 });
          continue;
        }
        // they move in small hops, every sixth tick, which keeps the poster light
        const hop = Math.floor(w.tick / 6);
        const a = hop * 0.5 + b * 3.1 + i;
        draw(s, sprite("bee", hop + b), hive.x - 3 + Math.cos(a) * 12, GROUND - 20 + Math.sin(a * 1.3) * 6, { flip: Math.sin(a) > 0 });
      }
    });

    // smoke on its way to the hive: thick from a rested hand, thin from a worn one
    if (w.smoke) {
      const t = 1 - w.smoke.left / 16;
      for (let k = 0; k < 3; k++) {
        const u = Math.max(0, t - k * 0.15);
        const px = w.smoke.from + (w.smoke.to - w.smoke.from) * u;
        draw(s, sprite("puff", w.smoke.thin ? 1 : 0), px - 3, GROUND - 17 - Math.sin(u * Math.PI) * 5 - k);
      }
    }

    const worn = now === "worn";
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: worn ? "crouch" : "walk", arm: w.smoke ? 1.7 : undefined });
    draw(s, SMOKER, Math.round(w.x) + (w.facing > 0 ? 2 : -8), GROUND - (worn ? 14 : 18) + (w.smoke ? -2 : 0), { flip: w.facing < 0 });
    if (w.skill.tiredness > 0.6) draw(s, sprite("drop"), Math.round(w.x) + 5 * -w.facing - 2, GROUND - 30 + (Math.floor(w.tick / 10) % 2));
    if (now === "mastered") draw(s, sprite("star"), Math.round(w.x) - 3, GROUND - 36 - (Math.floor(w.tick / 12) % 2));

    if (w.pop.left > 0) {
      const y = GROUND - 44 - Math.floor((50 - w.pop.left) / 5);
      if (w.pop.star) draw(s, sprite("star"), w.pop.x - 3, y - 1);
      else digits(s, w.pop.text, w.pop.x - Math.floor(digitsWidth(w.pop.text) / 2), y, w.pop.ink);
    }

    // the skill: its level of 10, and the experience towards the next one
    panel(s, 3, 3, 120, 23);
    draw(s, SMOKER, 6, 6);
    digits(s, level, 15, 8, "k");
    pips(s, 25, 8, DEFAULT_PARAMS.maxLevel, level, now === "mastered" ? "o" : "y", "n", 3);
    if (now === "mastered") {
      bar(s, 6, 16, 74, 7, 1, "o");
      draw(s, sprite("star"), 84, 16);
    } else {
      const needed = need(level, DEFAULT_PARAMS);
      bar(s, 6, 16, 74, 7, w.skill.xp / needed, "y");
      digits(s, `${Math.floor(w.skill.xp)}/${needed}`, 84, 17, "k");
    }
    // how tired the skill is: light while it learns well, red once it is worn
    panel(s, W - 72, 3, 69, 13);
    draw(s, sprite("drop"), W - 69, 6);
    bar(s, W - 61, 6, 55, 7, w.skill.tiredness, worn ? "r" : "s");
  },

  state: (w) => phase(w.skill),
  restarted: (w) => w.restarted,

  autoplay(tick, w) {
    const t = tick % 720;
    const step = PLAN.find(([from, to]) => between(t, from, to));
    if (!step) return [];
    const [from, , what] = step;
    if (typeof what === "number") return Math.abs(w.x - what) > 1 ? [what > w.x ? "right" : "left"] : [];
    if (what === "puff") return (t - from) % 24 < 2 ? ["a"] : [];
    if (what === "spam") return (t - from) % 4 < 2 ? ["a"] : [];
    return [];
  },
};
