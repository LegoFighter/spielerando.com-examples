/* A lore codex, playable: a cave with old carvings on its walls, each one piece of a story, and a book
   that fills in. Which pieces count as new, what reading clears, when an entry is complete, and what
   the badge on the book says are this blueprint's reference code. The cave, the three stories (an old
   hive in three pieces, a storm in two, a first flower in one) and their pictures are the demo's own.
   The diagram on the page follows the old hive's entry. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, block, digits, disc, draw, frame, panel, rect, sky, slot } from "../../kit/stage.ts";
import { type Catalog, DEFAULT_PARAMS, type State, badge, initialState, nameShown, phase, progress, reduce } from "./reference.ts";

const GROUND = 112;
const START_X = 36;
/** The stories the cave tells, and how many pieces each has. */
const CATALOG: Catalog = { hive: 3, storm: 2, flower: 1 };
const ENTRIES = Object.keys(CATALOG);
const FOLLOWED = "hive";
const LOOP = 588; // the poster's ticks: she leaves the cave on the last one and it starts over
/** The pictures of each story's pieces, and the picture its title shows once its name may be shown. */
const PIECES: Record<string, string[]> = { hive: ["hive", "wasp", "bee"], storm: ["bolt", "drop"], flower: ["flower"] };
/** Where each carving is on the wall: [entry, piece, x]. */
const CARVINGS: [string, number, number][] = [["hive", 0, 40], ["storm", 0, 66], ["hive", 1, 100], ["flower", 0, 126], ["hive", 2, 176], ["storm", 1, 206]];

const CARVED = Object.fromEntries((Object.keys(PALETTE) as Ink[]).map((ink) => [ink, ink === "k" ? "n" : "m"])) as Record<Ink, Ink>;
const BOOK = make(`
.kkkkkkkkk.
kbbbbbbbbbk
kbyyyyyyybk
kbbbbbbbbbk
kbbbyyybbbk
kbbbbbbbbbk
kbbbbbbbbbk
kwwwwwwwwwk
.kkkkkkkkk.
`)[0];

interface World {
  codex: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  open: boolean;
  row: number;
  /** The last carving touched: where, whether it was new, and how long that still shows. */
  glow: { x: number; found: boolean; left: number };
  fresh: boolean;
}

const begin = (): World => ({ codex: initialState(DEFAULT_PARAMS), x: START_X, facing: 1, walk: 0, tick: 0, open: false, row: 0, glow: { x: 0, found: false, left: 0 }, fresh: false });

const picture = (name: string): Pixels => sprite(name);

/** The poster's walk: find a piece, read it, find the next, walk back over one already found, and read the
    old hive to its end. [tick, button] for taps; walking is held in between (see autoplay). */
const TAPS: [number, Button][] = [
  [10, "a"], [44, "a"], // look at the hive carving, then the storm
  [64, "b"], [78, "a"], [92, "right"], [106, "a"], [124, "b"], // read both
  [170, "a"], [204, "a"], // the hive's second piece, and the flower
  [220, "b"], [234, "left"], [248, "a"], [264, "b"], // read the hive again
  [306, "a"], // the same carving once more: already found, nothing new
  [390, "a"], [428, "a"], // the hive's last piece, the storm's second
  [444, "b"], [458, "a"], [472, "right"], [486, "a"], [500, "right"], [514, "a"], [530, "b"],
];
/** Where she walks to, and from which tick: [tick, x]. */
const WALKS: [number, number][] = [[0, 40], [20, 66], [140, 100], [180, 126], [270, 100], [316, 176], [400, 206], [542, 270]];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper with a torch looks at grey carvings on stone tablets in a dark cave: a hive, a lightning bolt, a wasp, a flower. Each one she looks at lights up, and a small book in the corner shows a red number. In the open book three pages fill with pictures, a yellow mark shows what is unread, and the old hive's page gets a gold star once all three pieces are found and read.",
      de: "Eine Imkerin mit Fackel betrachtet in einer dunklen Höhle graue Ritzbilder auf Steintafeln: ein Stock, ein Blitz, eine Wespe, eine Blume. Jedes, das sie ansieht, leuchtet auf, und ein kleines Buch in der Ecke zeigt eine rote Zahl. Im offenen Buch füllen sich drei Seiten mit Bildern, eine gelbe Marke zeigt Ungelesenes, und die Seite des alten Stocks bekommt einen goldenen Stern, sobald alle drei Teile gefunden und gelesen sind.",
    },
    caption: {
      en: "Three stories, in 3, 2 and 1 pieces. A piece is new until you read its story; the red number on the book counts the stories with something unread. Looking at a carving you already have changes nothing. A story gets its gold star only when every piece is found and read.",
      de: "Drei Geschichten, in 3, 2 und 1 Teilen. Ein Teil ist neu, bis du seine Geschichte liest; die rote Zahl auf dem Buch zählt die Geschichten mit Ungelesenem. Siehst du ein Bild an, das du schon hast, ändert sich nichts. Den goldenen Stern bekommt eine Geschichte erst, wenn jedes Teil gefunden und gelesen ist.",
    },
    try: {
      en: "Look at the hive carving, open the book and read: the yellow mark goes. Look at the same carving again: it only glows grey, and its page gets no new mark. Find the hive's next piece: the mark comes back, for that one piece only. Read the hive after its third piece and watch the star.",
      de: "Sieh dir das Stock-Bild an, öffne das Buch und lies: Die gelbe Marke verschwindet. Sieh dasselbe Bild noch einmal an: Es leuchtet nur grau, und seine Seite bekommt keine neue Marke. Finde das nächste Teil des Stocks: Die Marke kommt zurück, nur für dieses eine Teil. Lies den Stock nach seinem dritten Teil und sieh den Stern.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, pick a story", de: "gehen, Geschichte wählen" },
    { buttons: ["b"], en: "open the book", de: "Buch öffnen" },
    { buttons: ["a"], en: "look, read", de: "ansehen, lesen" },
  ],
  posterTicks: LOOP,

  start: begin,

  step(w, input) {
    let { codex, x, facing, walk, open, row } = w;
    let glow = { ...w.glow, left: Math.max(0, w.glow.left - 1) };
    if (input.pressed.b) open = !open;
    if (open) {
      if (input.pressed.right) row = (row + 1) % ENTRIES.length;
      if (input.pressed.left) row = (row + ENTRIES.length - 1) % ENTRIES.length;
      if (input.pressed.a) codex = reduce(codex, { kind: "read", entry: ENTRIES[row] }, CATALOG, DEFAULT_PARAMS);
    } else {
      const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
      const next = Math.max(6, x + move);
      // looking at a carving is finding its piece, again or for the first time
      const near = CARVINGS.find(([, , cx]) => Math.abs(cx - x) <= 6);
      if (input.pressed.a && near) {
        codex = reduce(codex, { kind: "find", entry: near[0], fragment: near[1] }, CATALOG, DEFAULT_PARAMS);
        glow = { x: near[2], found: codex.result === "found", left: 36 };
      }
      x = next;
      if (move !== 0) facing = move;
      walk = stepPhase(walk, move);
      // out of the cave at the far end: the demo starts over
      if (x > W + 10) return { ...begin(), tick: w.tick + 1, fresh: true };
    }
    return { codex, x, facing, walk, tick: w.tick + 1, open, row, glow, fresh: false };
  },

  draw(w, s) {
    sky(s, "cave");
    block(s, 0, GROUND, W, H - GROUND, "stone");
    for (const [entry, piece, cx] of CARVINGS) {
      const has = w.codex.entries[entry]?.found.includes(piece) ?? false;
      const lit = w.glow.left > 0 && w.glow.x === cx;
      panel(s, cx - 9, 58, 18, 20, lit ? (w.glow.found ? "y" : "e") : "n", "k");
      const p = picture(PIECES[entry][piece]);
      draw(s, has ? p : recolor(p, CARVED), cx - Math.floor(p.width / 2), 68 - Math.floor(p.height / 2));
    }
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.open ? "stand" : "walk", arm: 2.4 });
    draw(s, sprite("torch", Math.floor(w.tick / 8)), w.x + w.facing * 4 - 2, GROUND - 28);
    // a new piece flies to the book
    if (w.glow.left > 18 && w.glow.found) {
      const t = (36 - w.glow.left) / 18;
      draw(s, sprite("star"), w.glow.x + (222 - w.glow.x) * t - 3, 60 - 50 * t);
    }

    // the book in the corner, with the badge: how many stories have something unread
    const b = badge(w.codex, CATALOG, DEFAULT_PARAMS);
    draw(s, BOOK, 212, 5);
    if (b.count > 0) {
      disc(s, 228, 6, 5, "r");
      digits(s, b.more ? `${b.count}+` : b.count, 227, 4, "w");
    }

    if (!w.open) return;
    // the open book: a page for each story with its pieces, a mark for what is unread, a star when complete
    panel(s, 18, 24, 204, 84, "c");
    for (const x of [86, 154]) rect(s, x, 26, 1, 80, "d");
    ENTRIES.forEach((entry, i) => {
      const cx = 52 + i * 68;
      const p = progress(w.codex, CATALOG, entry);
      const own = w.codex.entries[entry];
      // the title: the first piece's picture once the name may show, question marks before that
      rect(s, cx - 11, 30, 22, 20, "d");
      if (nameShown(w.codex, CATALOG, entry, DEFAULT_PARAMS)) {
        const t = picture(PIECES[entry][0]);
        draw(s, t, cx - Math.floor(t.width / 2), 40 - Math.floor(t.height / 2));
      } else digits(s, "??", cx - 3, 38, "m");
      const state = phase(w.codex, CATALOG, entry);
      if (state === "new") {
        rect(s, cx + 13, 30, 8, 8, "k");
        rect(s, cx + 14, 31, 6, 6, "y");
      }
      digits(s, `${p.found}/${p.total}`, cx - 5, 54, "k");
      const left = cx - Math.floor((p.total * 20 - 2) / 2);
      for (let n = 0; n < p.total; n++) {
        const sx = left + n * 20;
        slot(s, sx, 64, 18);
        if (own?.found.includes(n)) {
          const q = picture(PIECES[entry][n]);
          draw(s, q, sx + 9 - Math.floor(q.width / 2), 73 - Math.floor(q.height / 2));
          if (!own.read.includes(n)) {
            rect(s, sx + 13, 65, 4, 4, "k");
            rect(s, sx + 14, 66, 2, 2, "y");
          }
        }
      }
      if (state === "done") draw(s, sprite("star"), cx - 3, 88);
      if (i === w.row) {
        frame(s, cx - 32, 27, 64, 78, "b");
        frame(s, cx - 31, 28, 62, 76, "b");
      }
    });
  },

  state: (w) => phase(w.codex, CATALOG, FOLLOWED),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    tick %= LOOP;
    const tap = TAPS.find(([at]) => tick >= at && tick < at + 4);
    if (tap) return [tap[1]];
    if (w.open) return [];
    const target = [...WALKS].reverse().find(([at]) => tick >= at)?.[1] ?? 0;
    if (Math.abs(w.x - target) < 1) return [];
    return [w.x < target ? "right" : "left"];
  },
};
