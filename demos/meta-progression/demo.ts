/* Meta-progression, playable: the beekeeper goes on short runs across a meadow full of wasps,
   picking flowers on the way. When a run ends, by a sting too many, by reaching the far hive or by
   giving up, it pays gems; between runs the gems buy three lasting upgrades at the shed. What a run
   pays, that it pays once, the prices, the top level and that nothing can be bought during a run are
   this blueprint's reference code. The meadow, the wasps, the flowers and what each upgrade does to
   a run are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dither, draw, frame, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Outcome, type State, UPGRADES, type UpgradeId, bonus, cost, initialState, phase, reduce } from "./reference.ts";

const GROUND = 108;
const FLOWER_POINTS = 50; // what a flower adds to the run's score: the demo's own
const FLOWERS = [30, 48, 66, 84, 102, 120, 138, 156, 174, 192];
const WASPS = [60, 112, 180];
const STING = 10; // health a sting takes: the demo's own
const START_X = 14;
const GOAL = 218; // the far hive: reaching it finishes the run
/** What each upgrade does to a run, before its bonus: health, smoke reach in pixels, steps a tick. */
const BASE = { vigor: 30, might: 16, swiftness: 1.25 } as const;

const BOOT = make(`
.kkk...
.kbbk..
.kbbk..
.kbbk..
.kbbbkk
kbbbbbk
kkkkkkk
`)[0];
const SMOKE = make(`
..mm...
.meem.m
meeeeem
.meeem.
..mmm..
`)[0];
const WILTED = recolor(sprite("flower"), { p: "m", y: "n", g: "t", l: "h" });
const ICONS: Record<UpgradeId, () => ReturnType<typeof sprite>> = { vigor: () => sprite("heart"), might: () => SMOKE, swiftness: () => BOOT };

interface Run {
  x: number;
  walk: number;
  health: number;
  /** Fixed when the run starts: a run plays with the strength it started with. */
  maxHealth: number;
  reach: number;
  speed: number;
  picked: boolean[];
  /** Per wasp: -1 while it waits, else ticks since it was shooed or stung. */
  wasps: number[];
  stungBy: number[];
  /** Ticks left of the smoke cloud in front of her. */
  smoke: number;
  hurt: number;
}

interface World {
  meta: State;
  /** In the shed: 0 to 2 the upgrades, 3 the gate to the meadow. */
  cursor: number;
  tick: number;
  run: Run;
  /** How the last run ended, for the summary. */
  outcome: Outcome | null;
  /** The score of the last run, kept for the summary. */
  lastScore: number;
  /** Ticks left to show that a buy went through (positive) or was refused (negative). */
  flash: number;
  pop: { value: number; x: number; left: number };
  /** Ticks spent in the current place: shed, run or summary. */
  since: number;
}

function newRun(meta: State): Run {
  return {
    x: START_X,
    walk: 0,
    health: BASE.vigor * bonus(meta, "vigor", DEFAULT_PARAMS),
    maxHealth: BASE.vigor * bonus(meta, "vigor", DEFAULT_PARAMS),
    reach: BASE.might * bonus(meta, "might", DEFAULT_PARAMS),
    speed: BASE.swiftness * bonus(meta, "swiftness", DEFAULT_PARAMS),
    picked: FLOWERS.map(() => false),
    wasps: WASPS.map(() => -1),
    stungBy: [],
    smoke: 0,
    hurt: 0,
  };
}

const fresh = (): World => {
  const meta = initialState(DEFAULT_PARAMS);
  return { meta, cursor: 0, tick: 0, run: newRun(meta), outcome: null, lastScore: 0, flash: 0, pop: { value: 0, x: 0, left: 0 }, since: 0 };
};

function endRun(w: World, meta: State, run: Run, outcome: Outcome): World {
  const after = reduce(meta, { type: "endRun", outcome }, DEFAULT_PARAMS);
  return { ...w, meta: after, run, outcome, lastScore: meta.runScore };
}

function playRun(w: World, input: Parameters<Demo<World>["step"]>[1]): World {
  let meta = w.meta;
  const r = w.run;
  const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * r.speed;
  const x = Math.max(6, Math.min(GOAL, r.x + move));
  let health = r.health;
  let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
  const picked = r.picked.map((done, i) => done || Math.abs(FLOWERS[i] - x) < 3);
  for (let i = 0; i < FLOWERS.length; i++) {
    if (picked[i] && !r.picked[i]) {
      meta = reduce(meta, { type: "score", points: FLOWER_POINTS }, DEFAULT_PARAMS);
      pop = { value: FLOWER_POINTS, x: FLOWERS[i], left: 30 };
    }
  }
  const smoke = input.pressed.a && r.smoke === 0 ? 20 : Math.max(0, r.smoke - 1);
  const stungBy = [...r.stungBy];
  let hurt = Math.max(0, r.hurt - 1);
  const wasps = r.wasps.map((gone, i) => {
    if (gone >= 0) return gone + 1;
    const ahead = WASPS[i] - x;
    if (smoke > 0 && ahead > -4 && ahead < r.reach) return 0; // shooed by the smoke
    if (Math.abs(ahead) < 5) {
      health -= STING;
      stungBy.push(i);
      hurt = 20;
      return 0;
    }
    return -1;
  });
  const run: Run = { ...r, x, walk: stepPhase(r.walk, move), health, picked, wasps, stungBy, smoke, hurt };
  const next = { ...w, run, pop };
  if (health <= 0) return endRun(next, meta, { ...run, health: 0 }, "died");
  if (x >= GOAL) return endRun(next, meta, run, "won");
  if (input.pressed.b) return endRun(next, meta, run, "quit");
  return { ...next, meta };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks across a meadow picking flowers while wasps wait in her way. Three stings end her run, and a board shows the gems the run paid. With the gems she buys a longer health bar at a shed with three upgrades and a gate, and the next run starts stronger.",
      de: "Eine Imkerin als Pixel Art geht über eine Wiese und pflückt Blumen, während ihr Wespen im Weg warten. Drei Stiche beenden ihren Lauf, und eine Tafel zeigt die Edelsteine, die der Lauf gebracht hat. Mit den Edelsteinen kauft sie an einem Schuppen mit drei Verbesserungen und einem Tor einen längeren Lebensbalken, und der nächste Lauf beginnt stärker.",
    },
    caption: {
      en: "A run pays 3 gems plus one for every 100 points, rounded down: 450 points pay 7. Reaching the far hive pays 1.5 times as much, giving up half. The upgrades cost 10, 15, 23, 34 and 51, stop at 5 levels, add a tenth each, and can only be bought at the shed.",
      de: "Ein Lauf bringt 3 Edelsteine und einen für je 100 Punkte, abgerundet: 450 Punkte bringen 7. Wer den Stock am Ende erreicht, bekommt das 1,5-Fache, wer aufgibt, die Hälfte. Die Verbesserungen kosten 10, 15, 23, 34 und 51, enden nach 5 Stufen, geben je ein Zehntel dazu und sind nur am Schuppen zu haben.",
    },
    try: {
      en: "Go through the gate and give up at once: the board shows 0, because a run that did nothing pays nothing. Pick some flowers and give up, then do the same and reach the hive: you get half, then one and a half times. Buy the heart and the next run's bar is longer.",
      de: "Geh durchs Tor und gib sofort auf: Die Tafel zeigt 0, denn ein Lauf ohne Punkte bringt nichts. Pflück ein paar Blumen und gib auf, dann dasselbe bis zum Stock: Du bekommst die Hälfte, dann das Anderthalbfache. Kauf das Herz, und der Balken im nächsten Lauf ist länger.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, choose", de: "gehen, wählen" },
    { buttons: ["a"], en: "buy, go, puff smoke", de: "kaufen, los, Rauch" },
    { buttons: ["b"], en: "give up, back to shed", de: "aufgeben, zum Schuppen" },
  ],
  posterTicks: 600,

  start: fresh,

  step(w, input) {
    const next = act(w, input);
    return { ...next, since: phase(next.meta) === phase(w.meta) ? w.since + 1 : 0 };
  },

  draw(w, s) {
    const where = phase(w.meta);
    if (where === "hub") drawShed(w, s);
    else drawMeadow(w, s);
    if (where === "summary") drawSummary(w, s);
    // the bank, the same in every place: it only changes when a run ends or something is bought
    panel(s, W - 44, 3, 41, 13);
    draw(s, sprite("gem"), W - 41, 6);
    digits(s, w.meta.shards, W - 7 - digitsWidth(w.meta.shards), 7, "k");
  },

  state: (w) => phase(w.meta),

  autoplay(tick, w) {
    const where = phase(w.meta);
    const tap = (b: Button): Button[] => (tick % 12 < 2 ? [b] : []);
    // the summary: after the first run straight into another one, after the second back to the shed
    if (where === "summary") return w.since > 70 ? [w.meta.runs === 1 ? "a" : "b"] : [];
    if (where === "hub") {
      // first: straight to the gate; after two runs: back along the shelf to buy the heart, and stay
      if (w.meta.runs === 0) return w.since < 20 ? [] : w.cursor < 3 ? tap("right") : tap("a");
      if (w.cursor > 0) return w.since < 20 ? [] : tap("left");
      return w.meta.levels.vigor === 0 ? tap("a") : [];
    }
    // the first run walks into every wasp; the second one smokes them away
    const r = w.run;
    const near = WASPS.some((x, i) => r.wasps[i] < 0 && x - r.x > 0 && x - r.x < r.reach - 4);
    return w.meta.runs === 1 && near && r.smoke === 0 ? ["right", "a"] : ["right"];
  },
};

function act(w: World, input: Parameters<Demo<World>["step"]>[1]): World {
  const tick = w.tick + 1;
  const flash = w.flash > 0 ? w.flash - 1 : w.flash < 0 ? w.flash + 1 : 0;
  const now = { ...w, tick, flash };
  const where = phase(w.meta);

  if (where === "run") return playRun(now, input);

  if (where === "summary") {
    if (input.pressed.a) {
      const meta = reduce(w.meta, { type: "startRun" }, DEFAULT_PARAMS);
      return { ...now, meta, run: newRun(meta) };
    }
    if (input.pressed.b) return { ...now, meta: reduce(w.meta, { type: "leave" }, DEFAULT_PARAMS), cursor: 3 };
    return now;
  }

  // the shed
  let cursor = w.cursor;
  if (input.pressed.right) cursor = Math.min(3, cursor + 1);
  if (input.pressed.left) cursor = Math.max(0, cursor - 1);
  if (input.pressed.a) {
    if (cursor === 3) {
      const meta = reduce(w.meta, { type: "startRun" }, DEFAULT_PARAMS);
      return { ...now, cursor, meta, run: newRun(meta) };
    }
    const meta = reduce(w.meta, { type: "buy", upgrade: UPGRADES[cursor] }, DEFAULT_PARAMS);
    return { ...now, cursor, meta, flash: meta === w.meta ? -20 : 20 };
  }
  return { ...now, cursor };
}

function drawShed(w: World, s: Parameters<Demo<World>["draw"]>[1]): void {
  sky(s, "day", w.tick / 40);
  // the shed: a wooden wall with a roof, the three upgrades on its shelf, the gate to the meadow
  rect(s, 50, 34, 140, GROUND - 34, "t");
  for (let x = 50; x < 190; x += 10) rect(s, x, 34, 1, GROUND - 34, "h");
  rect(s, 44, 28, 152, 6, "h");
  block(s, 0, GROUND, W, H - GROUND, "grass");
  draw(s, sprite("tree"), 2, GROUND - 18);
  draw(s, sprite("hive"), 222, GROUND - 10);
  keeper(s, 30, GROUND, { pose: "stand", facing: 1, arm: w.flash > 0 ? 2.4 : undefined });
  UPGRADES.forEach((id, i) => {
    const x = 58 + i * 34;
    const lit = w.cursor === i;
    const level = w.meta.levels[id];
    panel(s, x, 42, 30, 50, "c");
    if (lit) frame(s, x - 2, 40, 34, 54, w.flash < 0 ? "r" : "b");
    if (lit) frame(s, x - 1, 41, 32, 52, w.flash < 0 ? "r" : "b");
    const icon = ICONS[id]();
    draw(s, icon, x + 15 - Math.floor(icon.width / 2), 47);
    pips(s, x + 4, 58, DEFAULT_PARAMS.maxLevel, level, "y", "n", 2);
    const x10 = `x${Math.round(bonus(w.meta, id, DEFAULT_PARAMS) * 10) / 10}`;
    digits(s, x10, x + 15 - Math.floor(digitsWidth(x10) / 2), 66, "n");
    if (level >= DEFAULT_PARAMS.maxLevel) draw(s, sprite("star"), x + 12, 78);
    else {
      const price = cost(level, DEFAULT_PARAMS);
      draw(s, sprite("gem"), x + 3, 78);
      digits(s, price, x + 12, 79, w.meta.shards >= price ? "k" : "r");
    }
  });
  // the gate
  draw(s, sprite("door", w.cursor === 3 ? 1 : 0), 196, GROUND - 18);
  if (w.cursor === 3) frame(s, 193, GROUND - 21, 18, 23, "b");
}

function drawMeadow(w: World, s: Parameters<Demo<World>["draw"]>[1]): void {
  const r = w.run;
  sky(s, "meadow", w.tick / 40);
  block(s, 0, GROUND, W, H - GROUND, "grass");
  draw(s, sprite("hive"), GOAL - 2, GROUND - 10);
  draw(s, sprite("flag"), GOAL + 13, GROUND - 12);
  FLOWERS.forEach((x, i) => {
    if (!r.picked[i]) draw(s, sprite("flower"), x - 2, GROUND - 7);
  });
  WASPS.forEach((x, i) => {
    const gone = r.wasps[i];
    if (gone < 0) draw(s, sprite("wasp", Math.floor(w.tick / 5) + i), x - 5, GROUND - 22 + (Math.floor(w.tick / 10 + i) % 2), { flip: true });
    else if (gone < 40) draw(s, sprite("wasp", Math.floor(w.tick / 3)), x - 5 + gone * 2, GROUND - 22 - gone * 2);
  });
  if (r.smoke > 0) {
    const grow = 1 - r.smoke / 20;
    for (let k = 0; k < 3; k++) draw(s, SMOKE, r.x + 2 + grow * (r.reach - 6) * (0.4 + k * 0.3), GROUND - 22 - k * 2 + (k % 2) * 4);
  }
  const down = phase(w.meta) === "summary" && w.outcome === "died";
  if (down) draw(s, WILTED, r.x - 2, GROUND - 7);
  else if (r.hurt === 0 || Math.floor(w.tick / 3) % 2 === 0) keeper(s, r.x, GROUND, { phase: r.walk, facing: 1, pose: phase(w.meta) === "run" ? "walk" : "stand", arm: r.smoke > 0 ? 1.7 : undefined });
  if (w.pop.left > 0 && phase(w.meta) === "run") digits(s, `+${w.pop.value}`, w.pop.x - 7, GROUND - 30 - Math.floor((30 - w.pop.left) / 4), "g");

  // the run: health as long as this run's strength, and the score so far
  panel(s, 3, 3, 120, 13);
  draw(s, sprite("heart", r.health > 0 ? 0 : 1), 6, 6);
  bar(s, 15, 6, Math.round(r.maxHealth * 2) + 2, 7, r.health / r.maxHealth, "r");
  panel(s, 126, 3, 40, 13);
  draw(s, sprite("flower"), 129, 5);
  const score = phase(w.meta) === "run" ? w.meta.runScore : w.lastScore;
  digits(s, score, 162 - digitsWidth(score), 7, "k");
}

function drawSummary(w: World, s: Parameters<Demo<World>["draw"]>[1]): void {
  dither(s, 0, 18, W, H - 18, "k", true);
  panel(s, 62, 38, 116, 30, "c");
  // how the run ended
  if (w.outcome === "won") draw(s, sprite("flag"), 72, 46);
  else if (w.outcome === "died") draw(s, sprite("heart", 1), 71, 49);
  else draw(s, sprite("puff", 0), 70, 50);
  // its score, an arrow, and what it paid into the bank
  draw(s, sprite("flower"), 88, 48);
  digits(s, w.lastScore, 96, 50, "k");
  rect(s, 122, 52, 8, 1, "k");
  rect(s, 128, 50, 1, 5, "k");
  rect(s, 129, 51, 1, 3, "k");
  draw(s, sprite("gem"), 136, 48);
  const paid = `+${w.meta.lastReward}`;
  digits(s, paid, 146, 50, w.meta.lastReward > 0 ? "g" : "m");
}
