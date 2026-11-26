/* Ambient barks, playable: an old beekeeper tends her hives and calls out to whoever comes close. Every
   tick the player stands inside her hearing, that is an event; shaking a hive is another, with its own
   lines. Whether she speaks, which line, how long it shows and how long she keeps quiet after it are this
   blueprint's reference code. The dice come from the kit's `scatter`, so every run is the same. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, bar, block, bubble, digits, dot, draw, frame, panel, rect, scatter, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const GROUND = 112;
const HER = 150; // the old beekeeper
const HIVES = [186, 214];
const HEAR_FROM = 100; // her hearing reaches from here to the right edge
const START_X = 56;
const DT = 1 / 60;

/** Every line she can say, by id: a picture each. The same id is the same line in every pool. */
const JAR = 0;
const FLOWER = 1;
const BEE = 2;
const HEART = 3;
const STAR = 4;
const BOLT = 5;
const ALARM = 6;
/** Someone is near: five friendly lines. */
const NEAR = [JAR, FLOWER, BEE, HEART, STAR];
/** A hive is shaken: three lines, one of them (the bee) also in the other pool. */
const SHAKEN = [BEE, BOLT, ALARM];

const DIE = make(`
kkkkkkk
kwwwwwk
kwkwwwk
kwwkwwk
kwwwkwk
kwwwwwk
kkkkkkk
`)[0];

/** Every colour of a picture turned grey: a line she may not say now. */
const GREY = Object.fromEntries((Object.keys(PALETTE) as Ink[]).map((ink) => [ink, ink === "k" ? "n" : ink === "w" || ink === "c" ? "e" : "m"])) as Record<Ink, Ink>;

function linePicture(s: Stage, id: number, cx: number, cy: number, greyed = false): void {
  if (id === ALARM) {
    digits(s, "!", cx - 1, cy - 2, greyed ? "m" : "r");
    return;
  }
  const name = ["jar", "flower", "bee", "heart", "star", "bolt"][id];
  const p = greyed ? recolor(sprite(name), GREY) : sprite(name);
  draw(s, p, cx - Math.floor(p.width / 2), cy - Math.floor(p.height / 2));
}

interface World {
  barks: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** Rolls made so far: the next roll and pick are `scatter` of this. */
  rolls: number;
  /** The last roll: its value, whether it passed, and how long it still shows. */
  roll: { value: number; passed: boolean; left: number };
  /** What the current wait is for: the silence after a line, or the wait after a failed roll. */
  wait: "silence" | "retry";
  /** A shake that came while she could not answer, dropped: ticks it still shows. */
  dropped: number;
  /** Bees out of a shaken hive: ticks left. */
  buzz: number;
  buzzAt: number;
}

/** Two lines said before the demo begins, by the reference itself, so the poster opens with a memory. */
function earlier(): State {
  let s = initialState(DEFAULT_PARAMS);
  const quiet = { trigger: false, pool: NEAR, roll: 1, pick: 0 };
  for (const pick of [0, 0.5]) {
    s = step(s, { trigger: true, pool: NEAR, roll: 0, pick }, DEFAULT_PARAMS, DT);
    for (let t = 0; t < (DEFAULT_PARAMS.lineDuration + DEFAULT_PARAMS.cooldown) * 60 + 2; t++) s = step(s, quiet, DEFAULT_PARAMS, DT);
  }
  return s;
}

const hiveAt = (x: number) => HIVES.findIndex((h) => Math.abs(h - x) < 8);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks up to an older beekeeper in a green hat who stands by two hives. A small die shows a roll, and the older one says something in a speech bubble with a picture in it, a jar or a heart. Then a grey bar over her head runs down while she stays quiet, even when the younger one shakes a hive. At the top, the pictures she said lately are greyed out.",
      de: "Eine Imkerin als Pixel Art geht auf eine ältere Imkerin mit grünem Hut zu, die bei zwei Bienenstöcken steht. Ein kleiner Würfel zeigt einen Wurf, und die Ältere sagt etwas in einer Sprechblase mit einem Bild darin, einem Glas oder einem Herz. Danach läuft ein grauer Balken über ihrem Kopf ab, während sie schweigt, auch wenn die Jüngere an einem Stock rüttelt. Oben sind die Bilder ausgegraut, die sie zuletzt gesagt hat.",
    },
    caption: {
      en: "Standing in her hearing is an event every tick, but she rolls only when she is free: half the rolls pass. A line shows for 2.5 seconds, then she is quiet for 8; a failed roll waits 3. The last 3 lines, greyed at the top, are not said again, in either pool.",
      de: "Wer in ihrer Hörweite steht, ist in jedem Tick ein Ereignis, aber sie würfelt nur, wenn sie frei ist: Die Hälfte der Würfe gelingt. Ein Satz steht 2,5 Sekunden da, dann schweigt sie 8; ein misslungener Wurf wartet 3. Die letzten 3 Sätze, oben ausgegraut, sagt sie nicht noch einmal, in keiner der beiden Listen.",
    },
    try: {
      en: "Shake a hive while she is talking or while the grey bar runs: the shake is dropped, and no late answer comes after the silence. Stay close and watch the die: a red roll starts a short wait, a green one a line. The bee is in both lists, so once she has said it, it is greyed in both.",
      de: "Rüttel an einem Stock, während sie spricht oder der graue Balken läuft: Das Rütteln verfällt, und nach der Stille kommt keine verspätete Antwort. Bleib nah und schau auf den Würfel: Ein roter Wurf startet eine kurze Wartezeit, ein grüner einen Satz. Die Biene steht in beiden Listen, also ist sie in beiden ausgegraut, sobald sie sie gesagt hat.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "shake a hive", de: "am Stock rütteln" },
  ],
  posterTicks: 720,

  start: () => ({ barks: earlier(), x: START_X, facing: 1, walk: 0, tick: 0, rolls: 0, roll: { value: 0, passed: false, left: 0 }, wait: "silence", dropped: 0, buzz: 0, buzzAt: 0 }),

  step(w, input) {
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(8, Math.min(W - 8, w.x + move));
    const hive = hiveAt(x);
    const shake = input.pressed.a && hive >= 0;
    const near = x >= HEAR_FROM;
    // the event of this tick: a shaken hive, else someone standing in her hearing, else nothing
    const pool = shake ? SHAKEN : NEAR;
    const trigger = shake || near;
    const before = w.barks;
    const barks = step(before, { trigger, pool, roll: scatter(w.rolls * 2 + 3), pick: scatter(w.rolls * 2 + 4) }, DEFAULT_PARAMS, DT);
    // whether a roll was made shows in what came back: a line began, or the wait after a failed roll
    const failed = barks.line === null && barks.cooldownLeft === DEFAULT_PARAMS.retryDelay;
    let { rolls, roll, wait, dropped, buzz, buzzAt } = w;
    roll = { ...roll, left: Math.max(0, roll.left - 1) };
    if (barks.started || failed) {
      roll = { value: scatter(w.rolls * 2 + 3), passed: barks.started, left: 60 };
      rolls++;
    }
    if (failed) wait = "retry";
    else if (before.line !== null && barks.line === null) wait = "silence";
    dropped = Math.max(0, dropped - 1);
    if (shake && !barks.started && !failed) dropped = 40;
    buzz = Math.max(0, buzz - 1);
    if (shake) {
      buzz = 50;
      buzzAt = HIVES[hive];
    }
    return { barks, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move), tick: w.tick + 1, rolls, roll, wait, dropped, buzz, buzzAt };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 60);
    draw(s, sprite("tree"), 8, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    for (const h of HIVES) {
      rect(s, h - 6, GROUND - 4, 12, 4, "h");
      draw(s, sprite("hive"), h - 7, GROUND - 14);
    }
    // her hearing: a dotted line on the ground, lit while someone is in it
    const inside = w.x >= HEAR_FROM;
    rect(s, HEAR_FROM, GROUND - 3, 1, 3, inside ? "y" : "m");
    for (let x = HEAR_FROM; x < W; x += 3) dot(s, x, GROUND + 3, inside ? "y" : "n");

    const now = phase(w.barks);
    keeper(s, HER, GROUND, { pose: "stand", facing: w.x < HER ? -1 : 1, colors: { c: "l", y: "e", o: "m", b: "g", u: "g", d: "l" } });
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.dropped > 30 ? "stand" : "walk", arm: w.buzz > 40 ? 2.5 : undefined });
    if (w.buzz > 0) {
      for (let i = 0; i < 4; i++) {
        const t = (50 - w.buzz + i * 9) / 50;
        draw(s, sprite("bee", Math.floor(w.tick / 3) + i), w.buzzAt - 3 + Math.sin(t * 9 + i) * 10, GROUND - 18 - t * 30);
      }
    }

    // what she does now: a line in a bubble with its time, or a quiet wait as a bar
    const top = GROUND - 46;
    if (now === "speaking" && w.barks.line !== null) {
      bubble(s, HER - 11, top, 22, 20, HER - 2);
      linePicture(s, w.barks.line, HER, top + 8);
      bar(s, HER - 8, top + 15, 16, 3, w.barks.lineLeft / DEFAULT_PARAMS.lineDuration, "b");
    } else if (now === "cooldown") {
      const whole = w.wait === "retry" ? DEFAULT_PARAMS.retryDelay : DEFAULT_PARAMS.cooldown;
      if (w.wait === "retry") draw(s, DIE, HER - 15, top + 10);
      bar(s, HER - 6, top + 12, 18, 5, w.barks.cooldownLeft / whole, w.wait === "retry" ? "r" : "m");
    }
    // a shake she could not answer: dropped, crossed out over the hive and on its list
    if (w.dropped > 0) {
      digits(s, "x", w.buzzAt - 1, GROUND - 40, "r");
    }

    // the two lists of lines, with the ones she said lately greyed out
    const recent = w.barks.recent;
    const pools: [number[], number][] = [[NEAR, 4], [SHAKEN, 112]];
    pools.forEach(([pool, left], p) => {
      panel(s, left, 2, 22 + pool.length * 15, 20);
      if (p === 0) {
        for (let x = 0; x < 9; x += 2) dot(s, left + 5 + x, 16, inside ? "y" : "m");
        draw(s, sprite("keeper"), left + 4, 3);
        rect(s, left + 4, 15, 12, 1, "c");
      } else draw(s, sprite("hive"), left + 3, 7);
      pool.forEach((id, i) => {
        const sx = left + 20 + i * 15;
        const said = recent.includes(id);
        slot(s, sx, 5, 14);
        if (said) rect(s, sx + 1, 6, 12, 12, "e");
        linePicture(s, id, sx + 7, 12, said);
        if (w.barks.line === id) frame(s, sx - 1, 4, 16, 16, "b");
      });
    });

    if (w.dropped > 0) {
      rect(s, 115, 13, 5, 7, "w");
      digits(s, "x", 116, 14, "r");
    }

    // the die: where the last roll fell, left of the line it passes, right of it it fails
    panel(s, 178, 2, 60, 20);
    draw(s, DIE, 182, 8);
    const bx = 193;
    const bw = 40;
    rect(s, bx, 9, bw, 7, "k");
    rect(s, bx + 1, 10, Math.round((bw - 2) * DEFAULT_PARAMS.talkChance), 5, "l");
    rect(s, bx + 1 + Math.round((bw - 2) * DEFAULT_PARAMS.talkChance), 10, bw - 2 - Math.round((bw - 2) * DEFAULT_PARAMS.talkChance), 5, "p");
    if (w.roll.left > 0) {
      const mx = bx + 1 + Math.round(w.roll.value * (bw - 3));
      rect(s, mx, 7, 1, 11, w.roll.passed ? "g" : "r");
      rect(s, mx - 1, 6, 3, 1, w.roll.passed ? "g" : "r");
    }
  },

  state: (w) => phase(w.barks),

  autoplay(tick, w) {
    // walk into her hearing, stay while she talks, shake a hive during the line and again in the
    // silence, then walk back out so she is ready again when the loop starts over
    const t = tick % 720;
    const goTo = (x: number) => (Math.abs(w.x - x) < 1 ? [] : [w.x < x ? ("right" as const) : ("left" as const)]);
    if (t < 140) return goTo(HIVES[0]);
    if (t < 146) return ["a"];
    if (t < 300) return goTo(HIVES[1]);
    if (t < 306) return ["a"];
    if (t < 520) return [];
    return goTo(START_X);
  },
};
