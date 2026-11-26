/* Recipe discovery, playable: a kitchen with a pot on the stove and six ingredients on a shelf. Put
   some in and stir. Whether the mix is a recipe, whether it is new, how many wrong mixes in a row
   there were and which ingredient the hint points at are this blueprint's reference code, with its
   own four recipes. The kitchen, the shelf and the pot that takes one more than the table allows (so
   that too many can be tried) are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, type Pixels, W, block, bubble, digits, draw, frame, line, panel, pips, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, mixKey, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const SHELF_X = 138;
const SHELF_Y = 76;
const POT_X = 74;
const KEEPER_X = 62;
const SHOW = 48;
const COMPLETE_WAIT = 150; // ticks the full book stays before a new empty one is opened

const HERB = make(`
.l...l.
lgl.lgl
lgg.ggl
.lgggl.
..lgl..
...g...
...g...
`)[0];
const OIL = make(`
..kk..
..kk..
.kyyk.
kyywyk
kyyyyk
kyoyyk
kyyyyk
.kkkk.
`)[0];
const STICK = make(`
......th
.....th.
....th..
...th...
..th....
.th.....
th......
h.......
`)[0];
const CLOTH = make(`
qqqqqqq.
qvqqqvqq
qqqqqqqq
qqvqqqvq
.qqqqqqq
..qqqqq.
`)[0];
const CAULDRON = make(`
.kkkkkkkkkkkkkkkkkkkk.
kmmmmmmmmmmmmmmmmmmmmk
.kkkkkkkkkkkkkkkkkkkk.
.knnnnnnnnnnnnnnnnnnk.
knnnnnnnnnnnnnnnnnnnnk
knnmnnnnnnnnnnnnnnnnnk
knnmnnnnnnnnnnnnnnnnnk
knnnnnnnnnnnnnnnnnnnnk
.knnnnnnnnnnnnnnnnnnk.
..knnnnnnnnnnnnnnnnk..
...kkkkkkkkkkkkkkkk...
...k..............k...
`)[0];

/** The shelf, in the order it stands, and what each looks like. */
const SHELF: { id: string; picture: Pixels }[] = [
  { id: "mushroom", picture: sprite("mushroom") },
  { id: "water", picture: sprite("drop") },
  { id: "herb", picture: HERB },
  { id: "oil", picture: OIL },
  { id: "stick", picture: STICK },
  { id: "cloth", picture: CLOTH },
];
const pictureOf = (id: string) => SHELF.find((i) => i.id === id)?.picture ?? sprite("puff");
/** What each recipe of the blueprint makes, as a picture. */
const MADE: Record<string, Pixels> = {
  tonic: recolor(sprite("potion"), { r: "b", p: "s" }),
  salve: recolor(sprite("jar"), { y: "l", w: "f" }),
  torch: sprite("torch"),
  antidote: recolor(sprite("potion"), { r: "v", p: "q" }),
};
const BLANK = make(`
.ddd.
d...d
...d.
..d..
.....
..d..
`)[0];

interface World {
  book: State;
  cursor: number;
  /** What is in the pot, in the order it went in. */
  pot: string[];
  tick: number;
  /** What the last stir did, the picture that came of it, and for how long that shows. */
  last: { outcome: string; made: string; left: number };
  stir: number;
  /** Ticks a hint has been showing. */
  hintFor: number;
  /** Ticks the book has been complete. */
  doneFor: number;
  fresh: boolean;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper cooks at a stove with a pot, next to a shelf of six ingredients. Four empty pages at the top fill with pictures as she finds recipes; wrong mixes puff grey smoke and light up red dots. After five misses in a row a bubble over her hat shows a drop of water, and the next mix finds the first recipe.",
      de: "Eine Imkerin als Pixel Art kocht an einem Herd mit einem Topf, neben einem Regal mit sechs Zutaten. Vier leere Seiten oben füllen sich mit Bildern, wenn sie Rezepte findet; falsche Mischungen rauchen grau und lassen rote Punkte aufleuchten. Nach fünf Fehlversuchen in Folge zeigt eine Blase über ihrem Hut einen Wassertropfen, und die nächste Mischung findet das erste Rezept.",
    },
    caption: {
      en: "Four recipes, found by mixing, in any order. Two herbs and water is not one herb and water: amounts count. After 5 wrong mixes in a row the game shows one ingredient of the first missing recipe, never the whole recipe, and a find clears it. A mix of more than 4 is turned away.",
      de: "Vier Rezepte, gefunden durch Mischen, in beliebiger Reihenfolge. Zwei Kräuter und Wasser sind nicht ein Kraut und Wasser: Die Menge zählt. Nach 5 falschen Mischungen in Folge zeigt das Spiel eine Zutat des ersten fehlenden Rezepts, nie das ganze, und ein Fund nimmt den Hinweis weg. Eine Mischung aus mehr als 4 wird abgewiesen.",
    },
    try: {
      en: "Put in water and herb, then herb and water: both find the same blue bottle. Stir a recipe you already found: the red dots stay as they are. Put five things in and stir: the pot turns them away with a red cross, and no dot lights up.",
      de: "Gib Wasser und Kraut hinein, dann Kraut und Wasser: Beides findet dieselbe blaue Flasche. Rühr ein Rezept, das du schon gefunden hast: Die roten Punkte bleiben, wie sie sind. Gib fünf Dinge hinein und rühr um: Der Topf weist sie mit einem roten Kreuz ab, und kein Punkt leuchtet auf.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "pick an ingredient", de: "Zutat wählen" },
    { buttons: ["a"], en: "put it in the pot", de: "in den Topf" },
    { buttons: ["b"], en: "stir", de: "umrühren" },
  ],
  posterTicks: 720,

  start: () => ({ book: initialState(P), cursor: 0, pot: [], tick: 0, last: { outcome: "", made: "", left: 0 }, stir: 0, hintFor: 0, doneFor: 0, fresh: false }),

  step(w, input) {
    let { book, cursor, pot, doneFor } = w;
    let last = { ...w.last, left: Math.max(0, w.last.left - 1) };
    let stir = Math.max(0, w.stir - 1);
    let fresh = false;
    if (input.pressed.right) cursor = (cursor + 1) % SHELF.length;
    if (input.pressed.left) cursor = (cursor + SHELF.length - 1) % SHELF.length;
    // the pot takes one more than the table allows, so that too many can be tried
    if (input.pressed.a && pot.length <= P.maxIngredients) pot = [...pot, SHELF[cursor].id];
    if (input.pressed.b && stir === 0) {
      book = reduce(book, { type: "mix", ingredients: pot }, P);
      // a recipe already known: the reference says "known", and its own key names which one
      const found = book.found ?? (book.outcome === "known" ? book.recipes.find((r) => mixKey(r.ingredients) === mixKey(pot))?.id ?? "" : "");
      last = { outcome: book.outcome, made: found, left: SHOW };
      stir = 16;
      pot = [];
    }
    const hintFor = book.hint ? w.hintFor + 1 : 0;
    doneFor = phase(book) === "complete" ? doneFor + 1 : 0;
    if (doneFor >= COMPLETE_WAIT) {
      // a new, empty book: the demo starts over
      book = initialState(P);
      doneFor = 0;
      last = { outcome: "", made: "", left: 0 };
      fresh = true;
    }
    return { book, cursor, pot, tick: w.tick + 1, last, stir, hintFor, doneFor, fresh };
  },

  draw(w, s) {
    const { book } = w;
    sky(s, "room");
    block(s, 0, GROUND, W, H - GROUND, "wood");
    // a window with a bit of garden
    panel(s, 14, 34, 30, 26, "i", "h");
    rect(s, 28, 35, 2, 24, "h");
    rect(s, 15, 46, 28, 2, "h");
    draw(s, sprite("flower"), 18, 52);

    // the stove and the pot
    rect(s, POT_X - 4, GROUND - 22, 30, 22, "h");
    for (let y = GROUND - 20; y < GROUND; y += 5) for (let x = POT_X - 4 + ((y / 5) % 2) * 4; x < POT_X + 21; x += 8) rect(s, x, y, 6, 4, "r");
    rect(s, POT_X + 2, GROUND - 12, 18, 12, "k");
    for (let i = 0; i < 4; i++) rect(s, POT_X + 4 + i * 4, GROUND - 4 - ((w.tick / 5 + i) % 3), 2, 3 + ((w.tick / 5 + i) % 3), i % 2 ? "y" : "o");
    draw(s, CAULDRON, POT_X, GROUND - 34);
    const brew = w.pot.length === 0 ? "n" : w.pot.length > P.maxIngredients ? "r" : "s";
    rect(s, POT_X + 2, GROUND - 33, 18, 1, brew === "n" ? "m" : brew);
    if (w.stir > 0) {
      for (let i = 0; i < 3; i++) rect(s, POT_X + 5 + i * 5, GROUND - 36 - ((w.tick + i * 3) % 6), 2, 2, "w");
    }

    // the beekeeper with a spoon
    const angle = w.stir > 0 ? 1.6 + Math.sin(w.stir * 0.8) * 0.5 : 1.0;
    keeper(s, KEEPER_X, GROUND, { pose: "stand", facing: 1, arm: angle });
    const hx = KEEPER_X + Math.sin(angle) * 4;
    const hy = GROUND - 14 + Math.cos(angle) * 4;
    line(s, hx, hy, POT_X + 8 + (w.stir > 0 ? Math.sin(w.stir) * 2 : 0), GROUND - 31, "t");

    // what is in the pot, one place per ingredient; the last place is one too many
    panel(s, POT_X - 20, 44, 5 * 12 + 3, 15);
    for (let i = 0; i <= P.maxIngredients; i++) {
      const x = POT_X - 18 + i * 12;
      slot(s, x, 46, 11);
      if (i === P.maxIngredients) frame(s, x, 46, 11, 11, "r");
      const id = w.pot[i];
      if (id) {
        const p = pictureOf(id);
        draw(s, p, x + Math.floor((11 - p.width) / 2), 46 + Math.floor((11 - p.height) / 2));
      }
    }

    // what came of the last stir
    if (w.last.left > 0) {
      const rise = Math.floor((SHOW - w.last.left) / 4);
      const cx = POT_X + 11;
      if (w.last.outcome === "discovered" || w.last.outcome === "known") {
        const p = MADE[w.last.made];
        if (p) draw(s, p, cx - Math.floor(p.width / 2), GROUND - 48 - rise);
        if (w.last.outcome === "discovered") {
          draw(s, sprite("star"), cx - 14, GROUND - 46 - rise);
          draw(s, sprite("star"), cx + 8, GROUND - 50 - rise);
        } else digits(s, "=", cx + 7, GROUND - 44 - rise, "k");
      } else if (w.last.outcome === "nothing") {
        draw(s, sprite("puff", w.last.left > 20 ? 0 : 1), cx - 3, GROUND - 42 - rise);
        draw(s, sprite("puff", w.last.left > 26 ? 0 : 1), cx - 9, GROUND - 38 - rise);
      } else if (w.last.outcome === "rejected") {
        digits(s, "x", cx - 1, GROUND - 44, "r");
      }
    }

    // the shelf with its six ingredients and the frame that picks one
    rect(s, SHELF_X - 4, SHELF_Y, 102, 3, "h");
    rect(s, SHELF_X - 2, SHELF_Y + 3, 2, GROUND - SHELF_Y - 3, "h");
    rect(s, SHELF_X + 94, SHELF_Y + 3, 2, GROUND - SHELF_Y - 3, "h");
    rect(s, SHELF_X - 4, SHELF_Y + 20, 102, 3, "h");
    draw(s, sprite("jar"), SHELF_X + 8, SHELF_Y + 10);
    draw(s, sprite("crate"), SHELF_X + 60, SHELF_Y + 10);
    const hinted = book.hint;
    SHELF.forEach((item, i) => {
      const x = SHELF_X + i * 16;
      const p = item.picture;
      draw(s, p, x + Math.floor((14 - p.width) / 2), SHELF_Y - p.height);
      if (hinted === item.id && Math.floor(w.tick / 8) % 2 === 0) frame(s, x - 1, SHELF_Y - 15, 16, 15, "y");
      if (i === w.cursor) frame(s, x - 2, SHELF_Y - 16, 18, 17, "b");
    });

    // the hint: a bubble over her hat with one ingredient in it
    if (hinted) {
      bubble(s, KEEPER_X - 10, GROUND - 52, 20, 16, KEEPER_X);
      const p = pictureOf(hinted);
      draw(s, p, KEEPER_X - Math.floor(p.width / 2), GROUND - 52 + Math.floor((16 - p.height) / 2));
    }

    // the book: four pages, empty until found; and the wrong mixes in a row
    panel(s, 3, 3, 116, 26);
    book.recipes.forEach((r, i) => {
      const x = 7 + i * 28;
      const known = book.known.includes(r.id);
      const flash = w.last.left > 0 && w.last.made === r.id;
      rect(s, x, 6, 24, 20, flash && Math.floor(w.tick / 4) % 2 === 0 ? "y" : "d");
      rect(s, x + 1, 7, 22, 18, "w");
      const p = known ? MADE[r.id] : BLANK;
      draw(s, p, x + 12 - Math.floor(p.width / 2), 16 - Math.floor(p.height / 2));
    });
    panel(s, 122, 3, 40, 14);
    draw(s, recolor(sprite("puff"), { e: "m" }), 125, 7);
    pips(s, 134, 8, P.hintAfter, Math.min(book.failStreak, P.hintAfter), "r", "d", 3);
    if (book.failStreak > P.hintAfter) digits(s, "+", 158, 8, "r");
    if (w.doneFor > 0 && Math.floor(w.tick / 10) % 2 === 0) frame(s, 2, 2, 118, 28, "y");
  },

  state: (w) => phase(w.book),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    const t = tick % 720;
    if (t < 20 || t >= 640 || w.doneFor > 0) return [];
    if (w.stir > 0 || w.last.left > 8) return [];
    // a hint that just came: let it be seen before going on
    if (w.hintFor > 0 && w.hintFor < 60 && w.pot.length === 0) return [];
    // what to mix, one after the other: five that are wrong, then the four recipes
    const plan = [["mushroom"], ["water"], ["water", "herb", "herb"], ["oil"], ["stick"], ["herb", "water"], ["herb", "herb", "oil"], ["oil", "stick", "cloth"], ["herb", "water", "mushroom"]];
    const mixes = w.book.known.length > 0 ? 5 + w.book.known.length : Math.min(w.book.failStreak, 5);
    const want = plan[mixes];
    if (!want) return [];
    const beat = t % 9 < 3;
    if (!beat) return [];
    if (w.pot.length >= want.length) return ["b"];
    const next = SHELF.findIndex((i) => i.id === want[w.pot.length]);
    if (next === w.cursor) return ["a"];
    const step: Button = next > w.cursor ? "right" : "left";
    return [step];
  },
};
