/* Action points, playable: a day in the garden is a turn. Every stepping stone costs a point, taking
   the honey from a hive costs two, and the fallen log across the path costs six, more than any day
   gives. What each action costs the turn, whether it is refused, how many points the next day
   starts with and what a take-back returns are this blueprint's reference code (reduce, phase).
   The path, the hives, the log and the walking are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, disc, draw, line, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 104;
const TILES = 8;
const STRIDE = 28;
const tileX = (i: number) => 22 + i * STRIDE;
const HIVES = [1, 6];
const LOG = 4; // the log lies on this stone and blocks it until it is cleared
const STEP = 1;
const HONEY = 2;
const CLEAR = 6;
const DUSK = 40; // ticks the evening lasts after a day is ended

/** A fallen log, its cut end to the right. */
const LOG_PICTURE = make(`
..hhhhhhhhhhhhkkk..
.htttthtttttthkyyk.
htttttttthtttkyooyk
httthttttttttkyoyyk
.htttttthttttkyyyk.
..hhhhhhhhhhhhkkk..
`)[0];

type Done = { kind: "step"; from: number; cost: number } | { kind: "harvest"; hive: number; cost: number } | { kind: "clear"; cost: number };

interface World {
  turn: State;
  tile: number;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** Honey taken home. */
  honey: number;
  /** The day each hive is full again, by hive tile. */
  fullOn: number[];
  cleared: boolean;
  /** What was done this day, last first out: a take-back undoes the last of it. */
  done: Done[];
  /** The last change over her hat, "x" for a refusal, and how long it still shows. */
  pop: { text: string; ink: "r" | "g" | "k"; left: number };
  dusk: number;
}

function act(w: World, action: Parameters<typeof reduce>[1]): State {
  return reduce(w.turn, action, P);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks along a row of stepping stones, each marked 1, past two hives with a price tag of 2 and a fallen log tagged 6. Yellow pips at the top show the points of the day; they go dark as she acts, a red x pops up when something costs more than is left, and an evening falls between days.",
      de: "Eine Imkerin als Pixel Art geht über eine Reihe Trittsteine, jeder mit einer 1, an zwei Bienenstöcken mit dem Preisschild 2 und einem umgestürzten Stamm mit der 6 vorbei. Gelbe Punkte oben zeigen die Punkte des Tages; sie werden dunkel, wenn sie handelt, ein rotes x erscheint, wenn etwas mehr kostet als übrig ist, und zwischen den Tagen wird es Abend.",
    },
    caption: {
      en: "A day gives 3 points, and at most 1 left over carries into the next, so a day starts with 3 or 4. The log costs 6, more than any day: it can only be cleared on a day nothing else was done, and it takes all of that day.",
      de: "Ein Tag gibt 3 Punkte, und höchstens 1 übriger geht in den nächsten mit, also beginnt ein Tag mit 3 oder 4. Der Stamm kostet 6, mehr als jeder Tag: Er lässt sich nur an einem Tag räumen, an dem noch nichts getan wurde, und nimmt dann den ganzen Tag.",
    },
    try: {
      en: "Walk to the log and try to clear it: refused, because you already walked today. End the day and clear it first thing: all your points go. Take it back, and only what you spent returns, not 6.",
      de: "Geh zum Stamm und versuch, ihn zu räumen: abgelehnt, weil du heute schon gegangen bist. Beende den Tag und räum ihn als Erstes: Alle Punkte sind weg. Nimm es zurück, und nur, was du ausgegeben hast, kommt wieder, nicht 6.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "one stone, 1 point", de: "ein Stein, 1 Punkt" },
    { buttons: ["a"], en: "take honey, clear the log", de: "Honig holen, Stamm räumen" },
    { buttons: ["b"], en: "take back", de: "zurücknehmen" },
    { buttons: ["down"], en: "end the day", de: "Tag beenden" },
  ],
  posterTicks: 690,

  start: () => ({ turn: initialState(P), tile: 1, x: tileX(1), facing: 1, walk: 0, tick: 0, honey: 0, fullOn: HIVES.map(() => 1), cleared: false, done: [], pop: { text: "", ink: "k", left: 0 }, dusk: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    let { turn, tile, facing, honey, cleared, pop, dusk } = w;
    let fullOn = w.fullOn;
    let done = w.done;
    const goal = tileX(tile);
    const moving = Math.abs(w.x - goal) > 0.5;
    const shown = (text: string, ink: "r" | "g" | "k") => ({ text, ink, left: 40 });

    if (!moving && dusk === 0) {
      const dir = input.pressed.right ? 1 : input.pressed.left ? -1 : 0;
      const hive = HIVES.indexOf(tile);
      const logAhead = !cleared && tile + facing === LOG;
      if (dir !== 0) {
        facing = dir;
        const to = tile + dir;
        if (to >= 0 && to < TILES && (cleared || to !== LOG)) {
          turn = act(w, { type: "spend", cost: STEP });
          if (turn.outcome === "ok") {
            done = [...done, { kind: "step", from: tile, cost: STEP }];
            tile = to;
            pop = shown(String(turn.change), "k");
          } else pop = shown("x", "r");
        }
      } else if (input.pressed.a && logAhead) {
        turn = act(w, { type: "spend", cost: CLEAR });
        if (turn.outcome === "ok") {
          done = [...done, { kind: "clear", cost: CLEAR }];
          cleared = true;
          pop = shown(String(turn.change), "k");
        } else pop = shown("x", "r");
      } else if (input.pressed.a && hive >= 0 && fullOn[hive] <= turn.turn) {
        turn = act(w, { type: "spend", cost: HONEY });
        if (turn.outcome === "ok") {
          done = [...done, { kind: "harvest", hive, cost: HONEY }];
          honey++;
          fullOn = fullOn.map((day, i) => (i === hive ? turn.turn + 2 : day));
          pop = shown(String(turn.change), "k");
        } else pop = shown("x", "r");
      } else if (input.pressed.b && done.length > 0) {
        // take the last action back: the reference says how much returns
        const last = done[done.length - 1];
        turn = act(w, { type: "undo", cost: last.cost });
        done = done.slice(0, -1);
        if (last.kind === "step") tile = last.from;
        if (last.kind === "harvest") {
          honey--;
          fullOn = fullOn.map((day, i) => (i === last.hive ? turn.turn : day));
        }
        if (last.kind === "clear") cleared = false;
        pop = shown(`+${turn.change}`, "g");
      } else if (input.pressed.down) {
        turn = act(w, { type: "endTurn" });
        done = [];
        dusk = DUSK;
      }
    }

    const target = tileX(tile);
    const dx = Math.max(-1.5, Math.min(1.5, target - w.x));
    const x = w.x + dx;
    return { turn, tile, x, facing, walk: stepPhase(w.walk, dx), tick, honey, fullOn, cleared, done, pop: pop === w.pop ? { ...pop, left: Math.max(0, pop.left - 1) } : pop, dusk: Math.max(0, dusk - 1) };
  },

  draw(w, s) {
    sky(s, w.dusk > 0 ? "dusk" : "day", w.tick / 60);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the stepping stones, each with its price
    for (let i = 0; i < TILES; i++) {
      const x = tileX(i);
      rect(s, x - 11, GROUND + 2, 22, 9, "n");
      rect(s, x - 10, GROUND + 2, 20, 8, "m");
      rect(s, x - 10, GROUND + 2, 20, 1, "e");
      digits(s, STEP, x - 1, GROUND + 4, "n");
    }
    // the hives on their stands behind the path, with honey and a price tag of 2 while they are full
    HIVES.forEach((t, i) => {
      const x = tileX(t);
      rect(s, x - 6, GROUND - 12, 2, 12, "h");
      rect(s, x + 4, GROUND - 12, 2, 12, "h");
      rect(s, x - 8, GROUND - 13, 16, 2, "t");
      draw(s, sprite("hive"), x - 7, GROUND - 23);
      if (w.fullOn[i] <= w.turn.turn) {
        draw(s, sprite("jar"), x + 6, GROUND - 31);
        panel(s, x - 13, GROUND - 34, 9, 9, "c");
        digits(s, HONEY, x - 10, GROUND - 32, "k");
      }
    });
    if (!w.cleared) {
      const x = tileX(LOG);
      draw(s, LOG_PICTURE, x - 10, GROUND - 6);
      panel(s, x - 4, GROUND - 18, 9, 9, "c");
      digits(s, CLEAR, x - 1, GROUND - 16, "r");
    } else draw(s, sprite("puff", 1), tileX(LOG) - 3, GROUND - 5);

    const moving = Math.abs(w.x - tileX(w.tile)) > 0.5;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: moving ? "walk" : "stand" });
    if (w.pop.left > 0) {
      const y = GROUND - 34 - Math.floor((40 - w.pop.left) / 8);
      if (w.pop.text === "x") {
        // refused: a big red cross over her hat
        for (const d of [0, 1]) {
          line(s, Math.round(w.x) - 3 + d, y - 1, Math.round(w.x) + 3 + d, y + 5, "r");
          line(s, Math.round(w.x) + 3 + d, y - 1, Math.round(w.x) - 3 + d, y + 5, "r");
        }
      } else digits(s, w.pop.text, Math.round(w.x) - Math.floor(digitsWidth(w.pop.text) / 2), y, w.pop.ink);
    }

    // the points of the day: lit ones are left, dark ones are spent
    const shown = Math.max(w.turn.allowance, w.turn.points);
    panel(s, 3, 3, 8 + shown * 8 + 14, 14);
    pips(s, 8, 7, shown, w.turn.points, "y", "n", 6);
    digits(s, w.turn.points, 8 + shown * 8 + 2, 8, "k");
    // the day and the honey taken home
    panel(s, W - 56, 3, 53, 14);
    disc(s, W - 49, 9, 3, w.dusk > 0 ? "o" : "y");
    digits(s, w.turn.turn, W - 42, 8, "k");
    draw(s, sprite("jar"), W - 28, 5);
    digits(s, w.honey, W - 17, 8, "k");
  },

  state: (w) => phase(w.turn),

  autoplay(tick) {
    const hit = SCRIPT.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};

/** The poster's day by day: [tick, button]. */
const SCRIPT: [number, Button][] = [
  // day 1, 3 points: the honey costs 2, a stone 1, and the day is used up; take the stone back: 1 returns
  [20, "a"], [56, "right"], [96, "b"], [136, "down"],
  // day 2 starts with 4, 1 carried over: two stones, then the log: refused, the day is no longer untouched
  [192, "right"], [226, "right"], [262, "a"], [300, "down"],
  // day 3, 4 points: the log takes them all; take it back: 4 return, not 6; clear it again and end the day
  [356, "a"], [400, "b"], [446, "a"], [486, "down"],
  // day 4, 3 points: over the cleared stone to the far hive
  [542, "right"], [572, "right"], [602, "right"],
];
