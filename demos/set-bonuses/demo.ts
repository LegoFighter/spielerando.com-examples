/* Set bonuses, playable: a dressing room. The beekeeper stands on a rug, twice her usual size, with six
   places for gear around her. Pick a place, put the next piece on it, take it off. How many pieces of
   each set she wears, which steps that reaches and what they add up to are this blueprint's reference
   code, with its own two sets. Which pieces fit which place, and how they look on her, are the
   demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, type Pixels, W, block, digits, digitsWidth, draw, frame, line, newStage, panel, pips, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 120;
const DOLL_X = 34; // the left edge of the figure, drawn twice as big
const DOLL_Y = GROUND - 54;
const SLOT_X = 100;
const SLOT_Y = 16;
const SLOT_GAP = 17;
/** Palette colours by their number, to copy the small figure onto the stage pixel by pixel. */
const INK_OF = new Map<number, Ink>(Object.entries(PALETTE).map(([ink, hex]) => [parseInt(hex.slice(1), 16), ink as Ink]));

const WOLF_CAP = make(`
.n....n.
.mn..nm.
.mmmmmm.
mmemmmmm
mmmmmmmm
nnnnnnnn
`)[0];
const WOLF_VEST = make(`
.nn..nn.
nmmnnmmn
nmmmmmmn
nmemmmmn
nmmmmmmn
nmmmmmmn
.nnnnnn.
`)[0];
const WOLF_GLOVES = make(`
..n.n.
.nmnmn
.nmmmn
nmmmmn
nmmmmn
.nmmn.
.nnnn.
`)[0];
const BOOTS = make(`
.nnn....
.nmn....
.nmn....
.nmmnnn.
nmmmmmmn
nnnnnnnn
`)[0];
const EMBER_RING = make(`
..rr..
.oyyo.
o....o
o....o
.o..o.
..oo..
`)[0];
const EMBER_AMULET = make(`
k.....k
.k...k.
..k.k..
...o...
..oro..
...o...
`)[0];
const EMBER_CLOAK = make(`
..rrrr..
.rrrrrr.
rrorrorr
rrrrrrrr
rrrrrrrr
rorrrror
.rrrrrr.
`)[0];
const FLAME = make(`
..r..
.ror.
.ror.
royor
royyr
.ryr.
`)[0];

const PICTURES: Record<string, Pixels> = {
  "wolf-cap": WOLF_CAP,
  "wolf-vest": WOLF_VEST,
  "wolf-gloves": WOLF_GLOVES,
  "wolf-boots": BOOTS,
  "plain-boots": recolor(BOOTS, { m: "t", n: "h" }),
  "ember-ring": EMBER_RING,
  "ember-amulet": EMBER_AMULET,
  "ember-cloak": EMBER_CLOAK,
};
const STATS: { id: string; picture: Pixels }[] = [
  { id: "speed", picture: sprite("bolt") },
  { id: "armor", picture: sprite("shield") },
  { id: "fire", picture: FLAME },
  { id: "luck", picture: sprite("star") },
];

/** The six places, what can go on each, and where on her the line from the place points (in her own pixels). */
const PLACES: { options: string[]; to: [number, number] }[] = [
  { options: ["wolf-cap"], to: [14, 5] },
  { options: ["wolf-vest", "ember-cloak"], to: [15, 14] },
  { options: ["wolf-gloves", "ember-ring"], to: [14, 16] },
  { options: ["wolf-boots", "plain-boots"], to: [15, 24] },
  { options: ["ember-amulet"], to: [13, 12] },
  { options: ["ember-ring"], to: [14, 16] },
];

interface World {
  gear: State;
  cursor: number;
  tick: number;
  /** The bonuses before the last change, and for how long the ones that changed still blink. */
  before: Record<string, number>;
  blink: number;
}

/** The figure in her own 28 by 28 pixels, with what she wears painted over her. */
function doll(gear: State, tick: number): Pixels {
  const f = newStage(28, 28);
  const worn = new Set(gear.slots.filter((s): s is string => s !== null));
  if (worn.has("ember-cloak")) {
    rect(f, 8, 12, 3, 11, "r");
    rect(f, 7, 18, 1, 5, "r");
    rect(f, 9, 21, 2, 2, "o");
  }
  keeper(f, 14, 26, { pose: "stand", facing: 1, arm: Math.sin(tick / 30) * 0.15 });
  if (worn.has("wolf-cap")) {
    rect(f, 12, 4, 4, 1, "m");
    rect(f, 11, 5, 6, 1, "m");
    rect(f, 11, 6, 6, 1, "n");
    rect(f, 10, 7, 8, 1, "n");
    rect(f, 11, 2, 1, 2, "n");
    rect(f, 16, 2, 1, 2, "n");
  }
  if (worn.has("wolf-vest")) {
    rect(f, 11, 12, 6, 6, "m");
    rect(f, 12, 14, 1, 1, "e");
    rect(f, 15, 16, 1, 1, "e");
    rect(f, 11, 12, 6, 1, "n");
  }
  if (worn.has("ember-cloak")) rect(f, 11, 12, 6, 1, "r");
  if (worn.has("ember-amulet")) {
    rect(f, 13, 13, 2, 1, "o");
    rect(f, 13, 14, 2, 1, "r");
  }
  if (worn.has("wolf-gloves")) rect(f, 13, 15, 2, 2, "n");
  if (worn.has("ember-ring")) rect(f, 14, 15, 1, 1, "r");
  const boots = gear.slots[3];
  if (boots === "wolf-boots" || boots === "plain-boots") {
    const [top, edge] = boots === "wolf-boots" ? (["m", "n"] as const) : (["t", "h"] as const);
    rect(f, 10, 23, 8, 3, edge);
    rect(f, 11, 23, 2, 2, top);
    rect(f, 15, 23, 2, 2, top);
  }
  return f;
}

/** The buttons the poster's script taps, in order: a button, or a number of ticks to wait. */
const SCRIPT: (Button | number)[] = [
  20, "a", "down", "a", "down", "a", "down", "a", 50, // cap, vest, gloves, boots: two steps of the wolf set
  "a", 20, // plain boots over the wolf boots: the armor goes
  "up", "a", "down", "down", "a", 20, // the ember ring over the gloves, the amulet: fire
  "down", "a", 30, // the same ring a second time: it counts once
  "up", "up", "up", "up", "a", 50, // the ember cloak over the vest: the whole ember set
  "b", 20, "down", "down", "down", "b", 30, // cloak off, amulet off: nothing left
  "down", "b", "up", "up", "b", "up", "b", "up", "up", "b", 30,
];
const BEAT = 12;
const SCRIPT_TICKS: number[] = [];
{
  let at = 0;
  for (const s of SCRIPT) {
    if (typeof s === "number") at += s;
    else {
      SCRIPT_TICKS.push(at);
      at += BEAT;
    }
  }
}
const SCRIPT_BUTTONS = SCRIPT.filter((s): s is Button => typeof s !== "number");

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper, drawn large, stands on a rug in a dressing room, with six places for gear beside her. She puts on a grey cap, vest, gloves and boots, and the panel on the right lights up speed and then armor. Swapping in red pieces takes the grey bonuses away and brings fire and luck.",
      de: "Eine Imkerin als Pixel Art, groß gezeichnet, steht auf einem Teppich in einer Umkleide, neben ihr sechs Plätze für Ausrüstung. Sie zieht eine graue Mütze, Weste, Handschuhe und Stiefel an, und rechts leuchten erst Tempo, dann Rüstung auf. Rote Teile, gegen die grauen getauscht, nehmen deren Boni weg und bringen Feuer und Glück.",
    },
    caption: {
      en: "The grey set gives +5 speed at 2 pieces and +12 armor on top at 4. The red set gives +10 fire at 2, and +15 more fire and +3 luck at 3. Every bonus is worked out again from what she wears now, so a piece put over another takes its bonus along, and the same ring in two places counts once.",
      de: "Das graue Set gibt +5 Tempo bei 2 Teilen und +12 Rüstung dazu bei 4. Das rote Set gibt +10 Feuer bei 2 und bei 3 noch +15 Feuer und +3 Glück. Jeder Bonus wird neu aus dem berechnet, was sie gerade trägt, deshalb nimmt ein Teil, das über ein anderes kommt, dessen Bonus mit, und derselbe Ring an zwei Plätzen zählt einmal.",
    },
    try: {
      en: "Put all four grey pieces on, then put the brown boots straight over the grey ones: the armor goes at once, the speed stays. Put the red ring on the hand and on the finger: still one red piece. Take a piece off and see its step go dark.",
      de: "Zieh alle vier grauen Teile an und dann die braunen Stiefel direkt über die grauen: Die Rüstung ist sofort weg, das Tempo bleibt. Steck den roten Ring an die Hand und an den Finger: Es bleibt ein rotes Teil. Zieh ein Teil aus und sieh, wie seine Stufe dunkel wird.",
    },
  },
  controls: [
    { buttons: ["up", "down"], en: "pick a place", de: "Platz wählen" },
    { buttons: ["a"], en: "put the next piece on", de: "nächstes Teil anziehen" },
    { buttons: ["b"], en: "take it off", de: "ausziehen" },
  ],
  posterTicks: 666,

  start: () => ({ gear: initialState(P), cursor: 0, tick: 0, before: {}, blink: 0 }),

  step(w, input) {
    let { gear, cursor, before } = w;
    let blink = Math.max(0, w.blink - 1);
    if (input.pressed.down) cursor = (cursor + 1) % PLACES.length;
    if (input.pressed.up) cursor = (cursor + PLACES.length - 1) % PLACES.length;
    const was = gear;
    if (input.pressed.a) {
      // the next piece for this place goes straight over whatever is there: no taking off first
      const options = PLACES[cursor].options;
      const now = gear.slots[cursor];
      const item = options[(options.indexOf(now ?? "") + 1) % options.length];
      gear = reduce(gear, { type: "equip", slot: cursor, item }, P);
    }
    if (input.pressed.b) gear = reduce(gear, { type: "unequip", slot: cursor }, P);
    if (JSON.stringify(gear.bonuses) !== JSON.stringify(was.bonuses)) {
      before = was.bonuses;
      blink = 40;
    }
    return { gear, cursor, tick: w.tick + 1, before, blink };
  },

  draw(w, s) {
    const { gear } = w;
    sky(s, "room");
    block(s, 0, GROUND, W, H - GROUND, "wood");
    // a tall mirror behind her and a rug under her
    rect(s, 38, 26, 48, GROUND - 26, "h");
    rect(s, 40, 28, 44, GROUND - 30, "a");
    rect(s, 44, 32, 3, 14, "w");
    rect(s, 48, 32, 1, 6, "w");
    rect(s, 20, GROUND - 2, 84, 4, "p");
    rect(s, 24, GROUND - 1, 76, 2, "r");

    // the figure, twice as big: every pixel of her own little picture becomes four
    const f = doll(gear, w.tick);
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const i = (y * f.width + x) * 4;
        if (f.data[i + 3] === 0) continue;
        const hex = (f.data[i] << 16) | (f.data[i + 1] << 8) | f.data[i + 2];
        const ink = INK_OF.get(hex);
        if (ink) rect(s, DOLL_X + x * 2, DOLL_Y + y * 2, 2, 2, ink);
      }
    }

    // the six places, each with a line to where it sits on her
    PLACES.forEach((place, i) => {
      const y = SLOT_Y + i * SLOT_GAP;
      const lit = i === w.cursor;
      if (lit) line(s, SLOT_X - 1, y + 7, DOLL_X + place.to[0] * 2 + 1, DOLL_Y + place.to[1] * 2 + 1, "b");
      slot(s, SLOT_X, y, 15, lit);
      const item = gear.slots[i];
      if (item) {
        const p = PICTURES[item];
        draw(s, p, SLOT_X + Math.floor((15 - p.width) / 2), y + Math.floor((15 - p.height) / 2));
      }
    });

    // the sets: pieces worn as pips, and each step lit once it is reached
    panel(s, 124, 6, 112, 72);
    const rows: { set: string; icon: Pixels; y: number }[] = [
      { set: "wolf", icon: WOLF_CAP, y: 12 },
      { set: "ember", icon: EMBER_RING, y: 46 },
    ];
    for (const row of rows) {
      const set = gear.sets.find((g) => g.id === row.set);
      if (!set) continue;
      const count = gear.progress[set.id] ?? 0;
      draw(s, row.icon, 129, row.y);
      pips(s, 141, row.y + 2, set.pieces.length, count, set.id === "wolf" ? "n" : "r", "w", 4);
      set.steps.forEach((step, j) => {
        const reached = count >= step.at;
        const x = 129 + j * 52;
        const y = row.y + 12;
        rect(s, x, y, 50, 13, reached ? "y" : "d");
        rect(s, x + 1, y + 1, 48, 11, reached ? "w" : "c");
        digits(s, step.at, x + 3, y + 4, reached ? "k" : "m");
        let at = x + 9;
        for (const [stat, amount] of Object.entries(step.stats)) {
          const p = STATS.find((st) => st.id === stat)?.picture;
          if (!p) continue;
          draw(s, reached ? p : recolor(p, { y: "d", o: "d", r: "d", b: "d", s: "d", k: "m", e: "d" }), at, y + 6 - Math.floor(p.height / 2));
          at += p.width + 1;
          const text = `+${amount}`;
          digits(s, text, at, y + 4, reached ? "k" : "m");
          at += digitsWidth(text) + 3;
        }
      });
    }

    // what she has from all sets together, worked out from what she wears
    panel(s, 124, 82, 112, 30);
    STATS.forEach((stat, i) => {
      const x = 128 + i * 27;
      const value = gear.bonuses[stat.id] ?? 0;
      const changed = w.blink > 0 && value !== (w.before[stat.id] ?? 0);
      if (changed && Math.floor(w.tick / 5) % 2 === 0) frame(s, x - 2, 85, 26, 24, value > (w.before[stat.id] ?? 0) ? "g" : "r");
      draw(s, value > 0 ? stat.picture : recolor(stat.picture, { y: "d", o: "d", r: "d", b: "d", s: "d", k: "m", e: "d" }), x + 11 - Math.floor(stat.picture.width / 2), 88);
      const text = String(value);
      digits(s, text, x + 11 - Math.floor(digitsWidth(text) / 2), 101, value > 0 ? "k" : "m");
    });
  },

  state: (w) => phase(w.gear),

  autoplay(tick) {
    const t = tick % 666;
    const i = SCRIPT_TICKS.findIndex((at) => t >= at && t < at + 4);
    return i >= 0 ? [SCRIPT_BUTTONS[i]] : [];
  },
};
