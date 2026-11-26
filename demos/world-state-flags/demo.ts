/* World state flags, playable: one board at the top is the game's memory, and three things in the world
   ask it instead of keeping notes of their own: the drawbridge, the old beekeeper's greeting and the
   door of the hive house. What a lever, a greeting or a key does to the memory, that a name not on the
   list is refused, that the key counter stops at its top, and whether the door's condition holds are
   this blueprint's reference code. The catalog, the places and the pictures are the demo's own. A rusty
   second lever is wired to a misspelled name, the mistake the blueprint warns about. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, block, bubble, digits, digitsWidth, draw, line, panel, pips, rect, sky, slot, water } from "../../kit/stage.ts";
import { type Catalog, type Condition, type State, DEFAULT_PARAMS, count, holds, initialState, isOn, reduce } from "./reference.ts";

const GROUND = 112;
const START_X = 32;
const ELDER = 18;
const KEYS = [56, 78, 180, 194];
const RUSTY = 98;
const LEVER = 120;
const RIVER_FROM = 134;
const RIVER_TO = 168;
const DOOR = 222;

/** The names the game knows. Nothing else can be set. */
const CATALOG: Catalog = { flags: ["bridge-down", "met-elder"], counters: { keys: 3 } };
/** What the door asks: the bridge is down, the elder was met, three keys are found. */
const DOOR_NEEDS: Condition = { all: ["bridge-down", "met-elder"], atLeast: { keys: 3 } };

const HAT = make(`
..ggg..
.glllg.
ggggggg
`)[0];
const BRIDGE = make(`
k.......k
ktttttttk
k.h...h.k
`)[0];
const LEVER_PIC = make(`
......kk
.....kyk
....kk..
...kk...
..kk....
.kk.....
kmmmmmmk
kmmmmmmk
`)[0];
/** The same lever, rusted: it is wired to a name nobody put on the board's list. */
const RUSTY_PIC = recolor(LEVER_PIC, { m: "t", y: "o" });

const flagPicture = (name: string): Pixels => (name === "bridge-down" ? BRIDGE : HAT);

interface World {
  memory: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** The keys picked up from the ground, by index. */
  taken: boolean[];
  /** What the last use did, shown for a moment: where, and the result. */
  pop: { x: number; result: string; left: number };
  /** Ticks since this walk began. */
  age: number;
  fresh: boolean;
}

const begin = (): World => ({ memory: initialState(DEFAULT_PARAMS), x: START_X, facing: 1, walk: 0, tick: 0, taken: KEYS.map(() => false), pop: { x: 0, result: "", left: 0 }, age: 0, fresh: false });
const near = (x: number, at: number) => Math.abs(x - at) <= 6;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper greets an older beekeeper, picks up keys and pulls a lever that lowers a drawbridge. A board at the top lights a lamp for each thing remembered, counts keys in three pips, and lists the latest changes. A rusty second lever only brings up a red question mark, a fourth key does not count, and once the board holds all three things the door of the hive house opens.",
      de: "Eine Imkerin als Pixel Art begrüßt eine ältere Imkerin, sammelt Schlüssel und zieht einen Hebel, der eine Zugbrücke senkt. Eine Tafel oben zündet für alles, was gemerkt wird, eine Lampe an, zählt Schlüssel in drei Punkten und listet die letzten Änderungen. Ein rostiger zweiter Hebel bringt nur ein rotes Fragezeichen, ein vierter Schlüssel zählt nicht, und sobald die Tafel alle drei Dinge hält, geht die Tür des Bienenhauses auf.",
    },
    caption: {
      en: "One memory for the whole world: the bridge, the greeting and the door all ask the board. A name that is not on the board's list, like the rusty lever's misspelled one, is refused and changes nothing. Keys count up to 3 and stop there. Greeting twice adds nothing new.",
      de: "Ein Gedächtnis für die ganze Welt: Brücke, Gruß und Tür fragen alle die Tafel. Ein Name, der nicht auf der Liste der Tafel steht, wie der falsch geschriebene des rostigen Hebels, wird abgelehnt und ändert nichts. Schlüssel zählen bis 3 und bleiben dort stehen. Zweimal grüßen fügt nichts Neues hinzu.",
    },
    try: {
      en: "Greet the older beekeeper twice: the second time no new line appears in the list at the top. Pull the rusty lever: a red question mark, no lamp, no line. Pick up the fourth key: the pips stay at 3. Pull the good lever again: the bridge rises and the door shuts too.",
      de: "Begrüß die ältere Imkerin zweimal: Beim zweiten Mal erscheint oben keine neue Zeile. Zieh den rostigen Hebel: ein rotes Fragezeichen, keine Lampe, keine Zeile. Heb den vierten Schlüssel auf: Die Punkte bleiben bei 3. Zieh den guten Hebel noch einmal: Die Brücke hebt sich, und die Tür geht auch wieder zu.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "greet, pick up, pull", de: "grüßen, aufheben, ziehen" },
  ],
  posterTicks: 324,

  start: begin,

  step(w, input) {
    let { memory, x, facing, walk, taken } = w;
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    const bridge = isOn(memory, "bridge-down");
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let next = Math.max(8, Math.min(W - 4, x + move));
    // the river can only be crossed on the bridge, and the door only passed when it is open
    if (!bridge && x <= RIVER_FROM - 4 && next > RIVER_FROM - 4) next = RIVER_FROM - 4;
    if (!bridge && x >= RIVER_TO + 4 && next < RIVER_TO + 4) next = RIVER_TO + 4;
    if (!holds(memory, DOOR_NEEDS) && next > DOOR - 8) next = Math.min(next, DOOR - 8);
    x = next;
    if (move !== 0) facing = move;
    walk = stepPhase(walk, move);

    if (input.pressed.a) {
      const key = KEYS.findIndex((k, i) => near(x, k) && !taken[i]);
      let at = x;
      if (near(x, ELDER + 10)) memory = reduce(memory, { kind: "set", flag: "met-elder" }, CATALOG, DEFAULT_PARAMS);
      else if (near(x, RUSTY)) memory = reduce(memory, { kind: "set", flag: "bridge-dwon" }, CATALOG, DEFAULT_PARAMS);
      else if (near(x, LEVER)) memory = reduce(memory, { kind: bridge ? "clear" : "set", flag: "bridge-down" }, CATALOG, DEFAULT_PARAMS);
      else if (key >= 0) {
        memory = reduce(memory, { kind: "add", counter: "keys", by: 1 }, CATALOG, DEFAULT_PARAMS);
        // a key the counter has no room for stays on the ground
        if (memory.result === "changed") taken = taken.map((t, i) => t || i === key);
        at = KEYS[key];
      } else at = -1;
      if (at >= 0) pop = { x: at, result: memory.result, left: 36 };
    }
    // through the open door: the demo starts over
    if (x >= DOOR - 2) return { ...begin(), tick: w.tick + 1, fresh: true };
    return { memory, x, facing, walk, tick: w.tick + 1, taken, pop, age: w.age + 1, fresh: false };
  },

  draw(w, s) {
    const m = w.memory;
    const bridge = isOn(m, "bridge-down");
    sky(s, "day", w.tick / 50);
    block(s, 0, GROUND, RIVER_FROM, H - GROUND, "grass");
    block(s, RIVER_TO, GROUND, W - RIVER_TO, H - GROUND, "grass");
    water(s, RIVER_FROM, GROUND + 6, RIVER_TO - RIVER_FROM, H - GROUND - 6, w.tick);
    // the drawbridge: down across the river, or up on its post
    rect(s, RIVER_TO, GROUND - 30, 3, 30, "h");
    if (bridge) {
      rect(s, RIVER_FROM, GROUND, RIVER_TO - RIVER_FROM + 2, 3, "t");
      line(s, RIVER_TO + 1, GROUND - 30, RIVER_FROM + 2, GROUND, "k");
    } else {
      rect(s, RIVER_TO - 2, GROUND - 34, 3, 34, "t");
      line(s, RIVER_TO + 1, GROUND - 30, RIVER_TO - 1, GROUND - 32, "k");
    }
    // the hive house with its door, open only when what it asks the board for holds
    rect(s, 204, 62, 36, GROUND - 62, "y");
    for (let y = 64; y < GROUND; y += 6) rect(s, 204, y, 36, 2, "o");
    rect(s, 200, 58, 40, 4, "o");
    const open = holds(m, DOOR_NEEDS);
    draw(s, sprite("door", open ? 1 : 0), DOOR - 6, GROUND - 18);
    // what the door asks for, each part lit when the board says it holds
    panel(s, 206, 70, 32, 14, "c");
    const parts: [Pixels, Condition][] = [[BRIDGE, { all: ["bridge-down"] }], [HAT, { all: ["met-elder"] }], [sprite("key"), { atLeast: { keys: 3 } }]];
    parts.forEach(([p, part], i) => draw(s, holds(m, part) ? p : recolor(p, { t: "m", h: "n", g: "m", l: "e", o: "m", k: "n" }), 209 + i * 9 - (i === 2 ? 0 : 1), 75));
    // the levers: the rusty one, wired to a name the board does not know, and the good one
    draw(s, RUSTY_PIC, RUSTY - 4, GROUND - 8);
    draw(s, LEVER_PIC, LEVER - 4, GROUND - 8, { flip: bridge });
    KEYS.forEach((k, i) => {
      if (!w.taken[i]) draw(s, sprite("key"), k - 4, GROUND - 4);
    });

    // the elder: her greeting comes from the board too
    keeper(s, ELDER, GROUND, { pose: "stand", facing: 1, colors: { y: "l", o: "g", c: "d", b: "t", u: "t" }, arm: isOn(m, "met-elder") && w.x < 60 ? 2.4 : undefined });
    bubble(s, ELDER - 2, 64, 16, 14, ELDER + 2);
    if (isOn(m, "met-elder")) draw(s, sprite("heart"), ELDER + 3, 68);
    else digits(s, "?", ELDER + 5, 68, "b");
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing });

    if (w.pop.left > 0) {
      const y = GROUND - 36 - Math.floor((36 - w.pop.left) / 6);
      if (w.pop.result === "changed") digits(s, "+", w.pop.x - 1, y, "g");
      else if (w.pop.result === "unknown-name") digits(s, "?", w.pop.x - 1, y, "r");
      else digits(s, "0", w.pop.x - 1, y, "m");
    }

    // the board: a lamp for each flag, the key counter, and the latest changes
    panel(s, 3, 3, 234, 22);
    CATALOG.flags.forEach((name, i) => {
      const x = 8 + i * 26;
      slot(s, x, 6, 16);
      draw(s, flagPicture(name), x + 8 - 4, 11);
      rect(s, x + 18, 9, 4, 10, "k");
      rect(s, x + 19, 10, 2, 8, isOn(m, name) ? "y" : "n");
    });
    draw(s, sprite("key"), 62, 10);
    pips(s, 74, 11, CATALOG.counters.keys, count(m, "keys"), "y");
    if (w.pop.left > 0 && w.pop.result === "unknown-name") digits(s, "?", 94, 10, "r");
    if (w.pop.left > 0 && w.pop.result === "unchanged" && KEYS.includes(w.pop.x)) digits(s, "x", 94, 10, "r");
    // the history: newest on the right
    rect(s, 102, 6, 1, 16, "d");
    m.history.slice(-6).forEach((change, i) => {
      const x = 106 + i * 21;
      slot(s, x, 6, 16);
      if (change.name === "keys") {
        draw(s, sprite("key"), x + 4, 8);
        const n = String(change.value);
        digits(s, n, x + 13 - digitsWidth(n), 15, "k");
      } else {
        draw(s, flagPicture(change.name), x + 4, 9);
        rect(s, x + 4, 16, 9, 2, change.value ? "y" : "n");
      }
    });
  },

  autoplay(_tick, w) {
    // greet twice, two keys, the rusty lever, the good lever, over the bridge, two more keys, the door
    const m = w.memory;
    const steps: [number, () => boolean][] = [
      [ELDER + 10, () => isOn(m, "met-elder") && w.age > 40],
      [KEYS[0], () => w.taken[0]],
      [KEYS[1], () => w.taken[1]],
      [RUSTY, () => w.pop.result === "unknown-name" || isOn(m, "bridge-down")],
      [LEVER, () => isOn(m, "bridge-down")],
      [KEYS[2], () => w.taken[2]],
      [KEYS[3], () => count(m, "keys") >= 3 && w.pop.result === "unchanged" && w.pop.x === KEYS[3] || w.x > KEYS[3] + 2],
      [DOOR, () => false],
    ];
    const [target] = steps.find(([, done]) => !done()) ?? [DOOR];
    if (Math.abs(w.x - target) <= 1 && target !== DOOR) return w.age % 20 === 16 ? ["a"] : [];
    return [w.x < target ? "right" : "left"];
  },
};
