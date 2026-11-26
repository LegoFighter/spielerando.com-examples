/* A clue journal, playable: the honey store has been emptied, and the blueprint's own example case lies
   around the room in pictures: muddy boots, a wet cloak, a torn letter, a page of a ledger, the cellar
   key, and a can of lamp oil that belongs to nothing. Which clues are kept, which pairs make a deduction,
   when the journal hints, and when the case can be closed are this blueprint's reference code with its
   EXAMPLE_CASE. The room, the pictures and the walking are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, block, digits, disc, draw, frame, line, panel, pips, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, EXAMPLE_CASE, type State, initialState, known, phase, reduce } from "./reference.ts";

const GROUND = 112;
const START_X = 24;
/** Where each clue lies in the room, by the case's own names. */
const SPOT: Record<string, number> = { "muddy-boots": 24, "wet-cloak": 52, "torn-letter": 80, "ledger-page": 108, "cellar-key": 140, "lantern-oil": 172 };
/** The journal's places, in the order the frame walks them: the clues, the deductions, the seal. */
const PLACES = [...EXAMPLE_CASE.clues, ...EXAMPLE_CASE.links.map((l) => l.makes), "close"];
const SOLVED_TICKS = 72;

const PICTURES: Record<string, Pixels> = {
  "muddy-boots": make(`
.kk...kk.
.hk...hk.
.hk...hk.
.hk...hk.
hhkk.hhkk
hthk.hthk
kkkk.kkkk
`)[0],
  "wet-cloak": make(`
...kkk...
..kuuuk..
.kuuuuuk.
.kuuuuuk.
kuuuuuuuk
kuusuuuuk
kuusuuusk
kuuuuuusk
kkkkkkkkk
..s...s..
`)[0],
  "torn-letter": make(`
kkkkkk...
kwwwwwk..
kwkkkwwk.
kwwwwwwk.
kwkkkkwk.
kwwwwk.k.
kkkkk....
`)[0],
  "ledger-page": make(`
kkkkkkkk
kdddddok
kdkkkdok
kdddddok
kdkkkdok
kdddddok
kdkkdkok
kdddddok
kkkkkkkk
`)[0],
  "cellar-key": sprite("key"),
  "lantern-oil": recolor(sprite("potion"), { r: "y", p: "w" }),
  "came-over-the-marsh": make(`
.g...g....
.gl..g..g.
.g.l.gl.g.
.g...g..g.
ssbsssbsss
sbbbsbbbbs
bbsbbbbsbb
`)[0],
  "owed-money": sprite("coin"),
  "entered-the-cellar": make(`
kkkkkkkkkk
kxxxxxxxxk
kxtttttxxk
kxxxtttttk
kxxxxxtttk
kxxxxxxxtk
kkkkkkkkkk
`)[0],
};
const SEAL = make(`
..rrrr..
.rrrrrr.
rrryyrrr
rryyyyrr
rryyyyrr
rrryyrrr
.rrrrrr.
..rrrr..
`)[0];

interface World {
  journal: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  open: boolean;
  cursor: number;
  /** The first of two pages picked to connect, or "". */
  picked: string;
  /** Ticks since the journal was last opened or closed. */
  since: number;
  /** What the last connection or close did, and how long that still shows. */
  flash: { what: "made" | "miss" | "same" | "early" | ""; at: number; left: number };
  solvedFor: number;
  fresh: boolean;
}

const begin = (): World => ({ journal: initialState(DEFAULT_PARAMS, EXAMPLE_CASE), x: START_X, facing: 1, walk: 0, tick: 0, open: false, cursor: 0, picked: "", since: 0, flash: { what: "", at: 0, left: 0 }, solvedFor: 0, fresh: false });

/** Where a journal place is drawn: [x, y] of its slot. */
function placeAt(i: number): [number, number] {
  if (i < 6) return [26 + (i % 3) * 26, 34 + Math.floor(i / 3) * 28];
  if (i < 9) return [132 + (i - 6) * 26, 34];
  return [190, 66];
}

/** The journal's script for the poster, by ticks since it opened: three connections that miss, the hint,
    the pair it names, closing too early, and the two deductions that close the case. */
const JOURNAL: [number, Button][] = [];
{
  const presses: Button[] = [
    "a", "right", "right", "a", // boots and letter: a miss
    "a", "right", "right", "right", "a", // letter and oil: a miss
    "a", "left", "left", "a", // oil and ledger: the third miss, and the hint
    "left", "left", "left", "a", "right", "a", // the pair the hint names: over the marsh
    "left", "left", "a", // the seal: too early
    "right", "right", "right", "a", "right", "a", // letter and ledger: money owed
    "right", "a", "right", "right", "a", // the key and the marsh: into the cellar
    "right", "right", "right", "a", // the seal: solved
  ];
  let at = 16;
  for (const b of presses) {
    JOURNAL.push([at, b]);
    at += b === "a" ? 14 : 8;
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper picks up clues in a room with an empty honey shelf: muddy boots, a wet cloak, a torn letter, a ledger page, a key, a can of oil. An open journal shows them as pictures. Three wrong pairs fill three red pips and two pictures light up yellow; that pair makes a marsh. Two more pairs make a coin and a cellar door, and a red seal closes the case.",
      de: "Eine Imkerin als Pixel Art sammelt in einem Raum mit leerem Honigregal Spuren: schlammige Stiefel, einen nassen Umhang, einen zerrissenen Brief, eine Seite aus einem Kassenbuch, einen Schlüssel, eine Dose Öl. Ein offenes Notizbuch zeigt sie als Bilder. Drei falsche Paare füllen drei rote Punkte, zwei Bilder leuchten gelb; dieses Paar ergibt einen Sumpf. Zwei weitere Paare ergeben Münze und Kellertür, und ein rotes Siegel schließt den Fall.",
    },
    caption: {
      en: "The blueprint's own example case. A fitting pair is written down as a new picture, which can be connected like a clue. After 3 misses in a row the journal makes one pair you already hold blink, never a clue you have not found. The oil fits nothing and stays anyway. The seal works only once the coin and the cellar are worked out.",
      de: "Der eigene Beispielfall des Blueprints. Ein passendes Paar wird als neues Bild notiert, das sich wie eine Spur verbinden lässt. Nach 3 Fehlversuchen hintereinander lässt das Notizbuch ein Paar blinken, das du schon hast, nie eine Spur, die du nicht gefunden hast. Das Öl passt zu nichts und bleibt trotzdem. Das Siegel wirkt erst, wenn Münze und Keller herausgefunden sind.",
    },
    try: {
      en: "Press the seal before anything is worked out: it shakes and no red pip is added. Connect three pairs that do not fit and watch which two pictures blink. Connect the boots and the cloak twice: the second time nothing is counted, neither a find nor a miss.",
      de: "Drück das Siegel, bevor etwas herausgefunden ist: Es wackelt, und kein roter Punkt kommt dazu. Verbinde drei Paare, die nicht passen, und sieh, welche zwei Bilder blinken. Verbinde Stiefel und Umhang zweimal: Beim zweiten Mal zählt nichts, weder ein Fund noch ein Fehlversuch.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, move the frame", de: "gehen, Rahmen bewegen" },
    { buttons: ["a"], en: "pick up, connect", de: "aufheben, verbinden" },
    { buttons: ["b"], en: "open the journal", de: "Notizbuch öffnen" },
  ],
  posterTicks: 639,

  start: begin,

  step(w, input) {
    let { journal, x, facing, walk, open, cursor, picked, solvedFor } = w;
    let since = w.since + 1;
    let flash = { ...w.flash, left: Math.max(0, w.flash.left - 1) };
    if (journal.closed) {
      solvedFor++;
      if (solvedFor > SOLVED_TICKS) return { ...begin(), tick: w.tick + 1, fresh: true };
      return { ...w, tick: w.tick + 1, since, flash, solvedFor };
    }
    if (input.pressed.b) {
      open = !open;
      since = 0;
      picked = "";
    } else if (open) {
      if (input.pressed.right) cursor = (cursor + 1) % PLACES.length;
      if (input.pressed.left) cursor = (cursor + PLACES.length - 1) % PLACES.length;
      if (input.pressed.a) {
        const here = PLACES[cursor];
        if (here === "close") {
          journal = reduce(journal, { type: "close" }, DEFAULT_PARAMS);
          if (journal.outcome === "refused") flash = { what: "early", at: cursor, left: 30 };
        } else if (known(journal).includes(here)) {
          if (picked === "") picked = here;
          else if (picked === here) picked = "";
          else {
            const before = journal.made.length;
            journal = reduce(journal, { type: "connect", a: picked, b: here }, DEFAULT_PARAMS);
            const what = journal.outcome === "refused" ? "miss" : journal.made.length > before ? "made" : "same";
            flash = { what, at: what === "made" ? PLACES.indexOf(journal.made[journal.made.length - 1]) : cursor, left: 36 };
            picked = "";
          }
        }
      }
    } else {
      const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
      x = Math.max(6, Math.min(W - 40, x + move));
      if (move !== 0) facing = move;
      walk = stepPhase(walk, move);
      if (input.pressed.a) {
        const clue = Object.keys(SPOT).find((c) => Math.abs(SPOT[c] - x) <= 5);
        if (clue) journal = reduce(journal, { type: "find", clue }, DEFAULT_PARAMS);
      }
    }
    return { journal, x, facing, walk, tick: w.tick + 1, open, cursor, picked, since, flash, solvedFor, fresh: false };
  },

  draw(w, s) {
    // the room: a door, a hook, a desk, the cellar's trapdoor, a lamp, and the honey shelf, empty
    sky(s, "room");
    block(s, 0, GROUND, W, H - GROUND, "wood");
    draw(s, sprite("door"), 4, GROUND - 18);
    rect(s, 50, 70, 5, 2, "h");
    rect(s, 94, GROUND - 16, 30, 3, "h");
    rect(s, 96, GROUND - 13, 2, 13, "h");
    rect(s, 120, GROUND - 13, 2, 13, "h");
    rect(s, 130, GROUND, 20, 3, "k");
    rect(s, 131, GROUND, 18, 2, "h");
    rect(s, 166, GROUND - 12, 14, 2, "h");
    rect(s, 172, GROUND - 10, 2, 10, "h");
    for (let y = 60; y <= 90; y += 15) rect(s, 196, y, 40, 3, "t");
    for (let i = 0; i < 3; i++) {
      const jar = sprite("jar");
      for (let py = 0; py < jar.height; py += 2) rect(s, 200 + i * 12, 51 + py, 8, 1, "c");
    }
    for (const clue of EXAMPLE_CASE.clues) {
      if (w.journal.found.includes(clue)) continue;
      const p = PICTURES[clue];
      const y = clue === "wet-cloak" ? 72 : clue === "ledger-page" ? GROUND - 16 - p.height : clue === "lantern-oil" ? GROUND - 12 - p.height : GROUND - p.height;
      draw(s, p, SPOT[clue] - Math.floor(p.width / 2), y);
    }
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.open ? "stand" : "walk" });

    // the journal: the clues on the left page, the deductions and the seal on the right
    const j = w.journal;
    if (w.open || j.closed) {
      panel(s, 12, 16, 216, 104, "c");
      rect(s, 119, 18, 2, 100, "d");
      const blink = Math.floor(w.tick / 8) % 2 === 0;
      PLACES.forEach((name, i) => {
        const [sx, sy] = placeAt(i);
        if (name === "close") {
          slot(s, sx, sy, 24);
          draw(s, j.closed ? SEAL : recolor(SEAL, { r: "m", y: "e" }), sx + 8 + (w.flash.what === "early" && w.flash.left > 0 ? Math.round(Math.sin(w.flash.left) * 2) : 0), sy + 8);
        } else {
          slot(s, sx, sy, 22);
          if (known(j).includes(name)) {
            const p = PICTURES[name];
            draw(s, p, sx + 11 - Math.floor(p.width / 2), sy + 11 - Math.floor(p.height / 2));
          } else if (i >= 6) digits(s, "?", sx + 10, sy + 9, "m");
          if (j.hint.some(([a, b]) => a === name || b === name)) {
            frame(s, sx, sy, 22, 22, "y");
            if (blink) frame(s, sx - 1, sy - 1, 24, 24, "y");
          }
          if (w.picked === name) frame(s, sx - 2, sy - 2, 26, 26, "o");
        }
        if (w.open && !j.closed && i === w.cursor) {
          const size = name === "close" ? 24 : 22;
          frame(s, sx - 3, sy - 3, size + 6, size + 6, "b");
          frame(s, sx - 2, sy - 2, size + 4, size + 4, "b");
        }
      });
      // the misses in a row, and what the last try did
      pips(s, 134, 72, DEFAULT_PARAMS.hintAfter, Math.min(j.misses, DEFAULT_PARAMS.hintAfter), "r");
      if (w.flash.left > 0) {
        const [fx, fy] = placeAt(w.flash.at);
        if (w.flash.what === "miss" || w.flash.what === "early") {
          for (const d of [0, 1]) {
            line(s, fx + 20 + d, fy - 6, fx + 26 + d, fy, "r");
            line(s, fx + 26 + d, fy - 6, fx + 20 + d, fy, "r");
          }
        }
        if (w.flash.what === "made") disc(s, fx + 22, fy, 3, "y");
      }
      if (j.closed) {
        for (let i = 0; i < 3; i++) draw(s, sprite("star"), 140 + i * 14, 96 - Math.min(6, Math.floor(w.solvedFor / 6)));
      }
    } else {
      // the journal shut, in the corner: how many clues it holds
      panel(s, 206, 4, 30, 14, "t", "k");
      rect(s, 210, 6, 1, 10, "h");
      digits(s, j.found.length, 222, 8, "c");
    }
  },

  state: (w) => phase(w.journal),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const j = w.journal;
    if (!w.open) {
      // pick up every clue on the way, then open the journal
      const next = EXAMPLE_CASE.clues.find((c) => !j.found.includes(c));
      if (next === undefined) return w.since % 2 === 0 ? ["b"] : [];
      if (j.found.length === 0 && w.since < 24) return []; // a moment to see the empty room first
      if (Math.abs(SPOT[next] - w.x) <= 1) return w.tick % 2 === 0 ? ["a"] : [];
      return [SPOT[next] > w.x ? "right" : "left"];
    }
    const hit = JOURNAL.find(([at]) => w.since >= at && w.since < at + 3);
    return hit ? [hit[1]] : [];
  },
};
