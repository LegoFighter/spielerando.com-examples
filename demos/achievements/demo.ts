/* Achievements, playable: honey drips from three combs under a branch, and the beekeeper catches the
   drops in a jar on her hat. Three medals hang on a board: the first drop, a secret one, and
   one for having both. Which medal unlocks and when, that it unlocks only once, what the board may
   show of a secret medal, and which pop-up is on screen and which wait in line are this blueprint's
   reference code. The drops, the catching and the streak are the demo's own; the streak is handed
   to the reference as a counter that keeps its best. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, type Pixels, type Stage, bar, block, digits, digitsWidth, disc, draw, panel, rect, ring, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Defs, MORE, type State, initialState, phase, reduce, valueOf, view } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const BRANCH = 38;
const COMBS = [72, 112, 152];
/** Which comb drips next: neighbours only, so a drop can always be reached. */
const PATTERN = [1, 0, 1, 2, 1, 2, 2, 1, 0, 0, 1, 2];
const EVERY = 30; // ticks between two drops
const FALL = 1.2; // pixels a tick
const SPEED = 2; // her steps, pixels a tick
const JAR_TOP = GROUND - 31; // she balances the jar on her hat

/** The demo's own medals: the blueprint's rule works on any list of goals. */
const DEFS: Defs = {
  stats: { caught: "total", streak: "best" },
  achievements: [
    { id: "first-drop", when: { kind: "stat", stat: "caught", target: 1 } },
    { id: "steady-hands", hidden: true, when: { kind: "stat", stat: "streak", target: 5 } },
    { id: "all", when: { kind: "all", of: ["first-drop", "steady-hands"] } },
  ],
};

const HONEY = recolor(sprite("drop"), { s: "o", b: "y" });
const COMB = make(`
.oooooo.
oyoyoyoo
oooooooo
oyoyoyoo
.oooooo.
..oyoo..
...oo...
`)[0];
const CROWN = make(`
y..y..y
yy.y.yy
yyyyyyy
yoyoyoy
yyyyyyy
`)[0];
const ICONS: Record<string, Pixels> = { "first-drop": HONEY, "steady-hands": sprite("star"), all: CROWN };
const GREY: Record<string, Pixels> = Object.fromEntries(Object.entries(ICONS).map(([id, p]) => [id, recolor(p, { y: "m", o: "m", w: "e", s: "m", b: "m", k: "m" })]));

interface Drop {
  x: number;
  y: number;
}

interface World {
  medals: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  /** Ticks since this game began. */
  tick: number;
  drops: Drop[];
  next: number;
  /** Catches in a row, the demo's own: handed to the reference as the "streak" counter, which keeps the best. */
  streak: number;
  /** Where a drop hit the ground, and for how long the splash still shows. */
  splash: { x: number; left: number };
  /** Ticks left to show the streak over her head. */
  shown: number;
  /** Ticks left of each medal's shine on the board, in the order of the list. */
  shine: number[];
  /** The tick the last pop-up of the last medal ended. */
  doneAt: number;
  games: number;
  /** True on the tick a new game began. */
  fresh: boolean;
}

function fresh(games: number): World {
  return { medals: initialState(P, DEFS), x: 112, facing: 1, walk: 0, moving: false, tick: 0, drops: [], next: 0, streak: 0, splash: { x: 0, left: 0 }, shown: 0, shine: DEFS.achievements.map(() => 0), doneAt: -1, games, fresh: false };
}

/** A medal: blue with a gold rim once earned, grey before, and a question mark while a secret one is still locked. */
function medal(s: Stage, cx: number, cy: number, id: string, unlocked: boolean, revealed: boolean): void {
  disc(s, cx, cy, 7, "k");
  disc(s, cx, cy, 6, unlocked ? "y" : "m");
  disc(s, cx, cy, 5, unlocked ? "b" : "n");
  if (!revealed) {
    digits(s, "?", cx - 1, cy - 2, "e");
    return;
  }
  const icon = unlocked ? ICONS[id] : GREY[id];
  draw(s, icon, cx - Math.floor(icon.width / 2), cy - Math.floor(icon.height / 2));
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper balances a jar on her hat and catches honey dripping from three combs under a branch. A board at the top holds three medals: a honey drop, a secret one marked with a question mark, and a crown. Medals light up on the board the moment they are earned, while their pop-ups slide in at the top right one after another.",
      de: "Eine Imkerin als Pixel Art balanciert ein Glas auf dem Hut und fängt Honig, der von drei Waben unter einem Ast tropft. Eine Tafel oben trägt drei Medaillen: einen Honigtropfen, eine geheime mit Fragezeichen und eine Krone. Die Medaillen leuchten auf der Tafel auf, sobald sie verdient sind, während ihre Meldungen oben rechts nacheinander hereingleiten.",
    },
    caption: {
      en: "Each medal unlocks exactly once. The board lights up at once, the pop-ups follow one at a time for 3 seconds each, and one that unlocks meanwhile waits in line. The secret medal shows no progress until it is earned, and the crown comes in the same moment as the last medal it waits for.",
      de: "Jede Medaille wird genau einmal freigeschaltet. Die Tafel leuchtet sofort, die Meldungen folgen einzeln für je 3 Sekunden, und eine, die inzwischen dazukommt, wartet in der Reihe. Die geheime Medaille zeigt keinen Fortschritt, bis sie verdient ist, und die Krone kommt im selben Moment wie die letzte Medaille, auf die sie wartet.",
    },
    try: {
      en: "Catch one drop: its medal pops up once, and catching more never brings it back. Catch five in a row without letting one fall: the secret medal and the crown light up together on the board, but their pop-ups wait their turn. Press new game to start over with an empty board.",
      de: "Fang einen Tropfen: Seine Medaille meldet sich einmal, und weitere Tropfen bringen sie nie zurück. Fang fünf hintereinander, ohne einen fallen zu lassen: Die geheime Medaille und die Krone leuchten zusammen auf der Tafel, aber ihre Meldungen warten, bis sie dran sind. Drück neues Spiel, um mit leerer Tafel neu zu beginnen.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "new game", de: "neues Spiel" },
  ],
  posterTicks: 642,

  start: () => fresh(0),

  step(w, input) {
    if (input.pressed.b) return { ...fresh(w.games + 1), fresh: true };
    const tick = w.tick + 1;
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * SPEED;
    const x = Math.max(10, Math.min(W - 10, w.x + move));
    let { medals, next, streak, splash, shown } = w;
    const before = medals.unlocked;

    // a new drop forms under a comb now and then, and every drop falls
    let drops = w.drops.map((d) => ({ x: d.x, y: d.y + FALL }));
    if (tick % EVERY === 0) {
      drops.push({ x: COMBS[PATTERN[next % PATTERN.length]], y: BRANCH + 10 });
      next++;
    }
    const kept: Drop[] = [];
    for (const d of drops) {
      if (d.y + 6 >= JAR_TOP && d.y + 6 < JAR_TOP + 4 && Math.abs(d.x - x) <= 6) {
        // caught: the counters go to the reference, which unlocks what is met
        streak++;
        medals = reduce(medals, { type: "record", stat: "caught", value: 1 }, P);
        medals = reduce(medals, { type: "record", stat: "streak", value: streak }, P);
        shown = 40;
      } else if (d.y + 6 >= GROUND) {
        // on the ground: the streak starts over, the best one the reference keeps does not
        streak = 0;
        splash = { x: d.x, left: 14 };
      } else kept.push(d);
    }
    drops = kept;
    medals = reduce(medals, { type: "tick", dt: TICK }, P);

    const shine = w.shine.map((left, i) => (medals.unlocked.includes(DEFS.achievements[i].id) && !before.includes(DEFS.achievements[i].id) ? 40 : Math.max(0, left - 1)));
    const done = phase(medals) === "complete";
    return {
      medals,
      x,
      facing: move !== 0 ? Math.sign(move) : w.facing,
      walk: stepPhase(w.walk, x - w.x),
      moving: x !== w.x,
      tick,
      drops,
      next,
      streak,
      splash: { x: splash.x, left: Math.max(0, splash.left - 1) },
      shown: Math.max(0, shown - 1),
      shine,
      doneAt: done && w.doneAt < 0 ? tick : done ? w.doneAt : -1,
      games: w.games,
      fresh: false,
    };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 60);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the tree and its long branch, with the combs hanging under it
    rect(s, 14, BRANCH, 9, GROUND - BRANCH, "t");
    rect(s, 14, BRANCH, 2, GROUND - BRANCH, "h");
    rect(s, 14, BRANCH, 180, 4, "t");
    rect(s, 14, BRANCH + 3, 180, 1, "h");
    for (const bx of [4, 40, 88, 136, 176]) draw(s, sprite("bush"), bx, BRANCH - 5);
    for (const cx of COMBS) {
      rect(s, cx - 1, BRANCH + 4, 2, 2, "h");
      draw(s, COMB, cx - 4, BRANCH + 5);
    }
    draw(s, sprite("hive"), 206, GROUND - 10);
    for (const d of w.drops) draw(s, HONEY, d.x - 2, d.y);
    if (w.splash.left > 0) draw(s, recolor(sprite("puff", w.splash.left > 7 ? 0 : 1), { e: "y" }), w.splash.x - 3, GROUND - 4);

    // the beekeeper with the jar on her hat
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.moving ? "walk" : "stand" });
    draw(s, sprite("jar"), w.x - 4, JAR_TOP);
    if (w.shown > 0 && w.streak > 1) digits(s, `x${w.streak}`, w.x + 7, JAR_TOP - 2 - Math.floor((40 - w.shown) / 8), "o");

    // the board: what is unlocked, the truth, and the progress the reference lets it show
    panel(s, 3, 3, 96, 26, "c", phase(w.medals) === "complete" ? "o" : "k");
    view(w.medals).forEach((m, i) => {
      const cx = 13 + i * 22;
      if (w.shine[i] > 0 && Math.floor(w.shine[i] / 4) % 2 === 0) ring(s, cx, 12, 9, "y");
      medal(s, cx, 12, m.id, m.unlocked, m.revealed);
      if (m.revealed && !m.unlocked) bar(s, cx - 7, 21, 15, 4, m.fraction, "o");
      if (m.revealed && m.unlocked) rect(s, cx - 7, 22, 15, 2, "y");
    });
    draw(s, sprite("jar"), 76, 5);
    const caught = valueOf(w.medals, "caught");
    digits(s, caught, 88 - Math.floor(digitsWidth(caught) / 2) + 1, 21, "k");

    // the pop-up on screen, sliding in and out, and the ones waiting in line beside it
    const toast = w.medals.toast;
    if (toast !== null) {
      const spent = P.toastTime - w.medals.left;
      const slide = Math.min(1, spent / 0.2, w.medals.left / 0.2);
      const tx = 178 + Math.round((1 - slide) * 64);
      panel(s, tx, 3, 58, 24, "w");
      if (toast === MORE) digits(s, `+${w.medals.more}`, tx + 8, 10, "k");
      else medal(s, tx + 12, 13, toast, true, true);
      // the pop-up's own time running out
      bar(s, tx + 24, 11, 30, 5, w.medals.left / P.toastTime, "b");
    }
    w.medals.queue.forEach((id, i) => {
      const qx = 162 - i * 15;
      panel(s, qx, 6, 13, 16, "c");
      const icon = ICONS[id] ?? HONEY;
      draw(s, icon, qx + 7 - Math.ceil(icon.width / 2), 14 - Math.floor(icon.height / 2));
    });
    if (w.medals.more > 0 && w.medals.toast !== MORE) digits(s, `+${w.medals.more}`, 160 - w.medals.queue.length * 15, 26, "k");
  },

  state: (w) => phase(w.medals),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // all done: a moment to look at the full board, then a new game
    if (w.doneAt >= 0 && w.tick - w.doneAt > 45) return ["b"];
    // under the lowest drop
    const target = w.drops.reduce<Drop | null>((low, d) => (low === null || d.y > low.y ? d : low), null);
    const goal = target ? target.x : 112;
    if (Math.abs(goal - w.x) <= 1) return [];
    return [goal > w.x ? "right" : "left"];
  },
};

