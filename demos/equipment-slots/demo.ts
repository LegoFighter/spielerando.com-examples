/* Equipment slots, playable: in a smithy the beekeeper tries on gear. Six slots stand around her,
   each with the outline of what it takes, and her chest of ten places is on the right. Which slot an
   item goes to, what has to come off, whether the chest can take it, and the total power of what she
   wears are this blueprint's reference code. The smithy, the gear and the pictures are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, type Pixels, type Stage, block, digits, digitsWidth, draw, fill, frame, panel, rect, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Item, SLOTS, type SlotName, type State, initialState, reduce, totalPower } from "./reference.ts";

const P = DEFAULT_PARAMS;
const FLOOR = 118;
const KEEPER_X = 60;
const STAND = 106;

const PICTURES: Record<string, Pixels> = {
  cap: make(`
..kkkk..
.kbbbbk.
kbbbbbbk
kkkkkkkk
`)[0],
  helmet: make(`
..kkkk..
.kmeemk.
kmmeemmk
kmmmmmmk
kmkkkkmk
km....mk
`)[0],
  mail: make(`
.kk..kk.
kmmkkmmk
kmememek
kmmmmmmk
kmememek
kmmmmmmk
.kmmmmk.
`)[0],
  sword: sprite("sword"),
  short: recolor(sprite("sword"), { e: "m", w: "e", o: "t" }),
  great: make(`
...e...
..eee..
..ewe..
..ewe..
..ewe..
..ewe..
..ewe..
..ewe..
..ewe..
..ewe..
ooooooo
...t...
...t...
...t...
...o...
`)[0],
  shield: sprite("shield"),
  wood: recolor(sprite("shield"), { b: "t", s: "d" }),
  ringBlue: make(`
..ss..
.kbbk.
ky..yk
ky..yk
.kyyk.
..kk..
`)[0],
  ringPink: make(`
..pp..
.krrk.
ky..yk
ky..yk
.kyyk.
..kk..
`)[0],
};

const CROSS = make(`
rr...rr
.rr.rr.
..rrr..
.rr.rr.
rr...rr
`)[0];

/** The picture of each item, by its id. */
const LOOK: Record<string, string> = { cap: "cap", cap2: "cap", iron: "helmet", tin: "helmet", mail: "mail", sword: "sword", short: "short", great: "great", shield: "shield", wood: "wood", r1: "ringBlue", r2: "ringPink", r3: "ringPink" };

const GEAR: Record<string, Item> = {
  cap: { id: "cap", kind: "head", power: 1 },
  cap2: { id: "cap2", kind: "head", power: 1 },
  iron: { id: "iron", kind: "head", power: 4 },
  tin: { id: "tin", kind: "head", power: 2 },
  mail: { id: "mail", kind: "body", power: 6 },
  sword: { id: "sword", kind: "weapon", power: 5 },
  short: { id: "short", kind: "weapon", power: 3 },
  great: { id: "great", kind: "weapon", twoHanded: true, power: 9 },
  shield: { id: "shield", kind: "shield", power: 3 },
  wood: { id: "wood", kind: "shield", power: 2 },
  r1: { id: "r1", kind: "ring", power: 2 },
  r2: { id: "r2", kind: "ring", power: 1 },
  r3: { id: "r3", kind: "ring", power: 1 },
};

/** Where each slot stands around her, and the outline it shows while empty. */
const SLOT_AT: Record<SlotName, { x: number; y: number; ghost: string }> = {
  head: { x: 14, y: 34, ghost: "helmet" },
  body: { x: 14, y: 58, ghost: "mail" },
  mainHand: { x: 14, y: 82, ghost: "sword" },
  ringLeft: { x: 88, y: 34, ghost: "ringBlue" },
  ringRight: { x: 88, y: 58, ghost: "ringBlue" },
  offHand: { x: 88, y: 82, ghost: "shield" },
};
/** The outline an empty slot shows: its picture in one dim colour. */
const GHOSTS: Record<string, Pixels> = Object.fromEntries(Object.entries(PICTURES).map(([name, pic]) => [name, recolor(pic, { k: "n", m: "n", e: "n", w: "n", b: "n", s: "n", y: "n", o: "n", t: "n", r: "n", p: "n" })]));
/** The slots by the frame's column and row: two columns round the figure, then the chest. */
const DOLL: SlotName[][] = [["head", "body", "mainHand"], ["ringLeft", "ringRight", "offHand"]];
const BAG_X = 134;
const BAG_Y = 56;
const CELL = 19;
const BAG_COLS = 5;

interface World {
  gear: State;
  /** The frame: columns 0 and 1 are the slots round the figure, 2 to 6 the chest. */
  col: number;
  row: number;
  tick: number;
  /** What the last press did, and how long ago. */
  fx: { outcome: State["outcome"]; t: number; change: number } | null;
}

/** She wears a cap, a sword and a shield; the chest is full, ten things in ten places. */
function start(): State {
  const s = initialState(P);
  const bag = ["iron", "great", "r1", "mail", "r2", "cap2", "wood", "short", "r3", "tin"].map((id) => ({ ...GEAR[id] }));
  return { ...s, bag, equipped: { ...s.equipped, head: { ...GEAR.cap }, mainHand: { ...GEAR.sword }, offHand: { ...GEAR.shield } } };
}

const picture = (item: Item) => PICTURES[LOOK[item.id] ?? "cap"];

function itemIn(s: Stage, item: Item, x: number, y: number) {
  const pic = picture(item);
  draw(s, pic, x + Math.floor((CELL - 1 - pic.width) / 2), y + Math.floor((CELL - 1 - pic.height) / 2));
  digits(s, item.power, x + CELL - 2 - digitsWidth(item.power), y + CELL - 6, "k");
}

/** What the frame is on: a slot round the figure, or a place in the chest. */
const target = (w: World): { slot: SlotName } | { bag: number } => (w.col < 2 ? { slot: DOLL[w.col][w.row] } : { bag: w.row * BAG_COLS + (w.col - 2) });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in a smithy between six gear slots, each showing the faint outline of what it takes: head, body, two rings, main hand and off hand. On the right a full chest of ten places holds helmets, swords, shields and rings. A frame picks a piece, she puts it on, and what she wore goes back into the chest; once the chest blinks red and nothing moves.",
      de: "Eine Imkerin als Pixel Art steht in einer Schmiede zwischen sechs Ausrüstungsplätzen, jeder zeigt blass den Umriss dessen, was hineinpasst: Kopf, Körper, zwei Ringe, Waffenhand und Schildhand. Rechts hält eine volle Truhe mit zehn Plätzen Helme, Schwerter, Schilde und Ringe. Ein Rahmen wählt ein Teil, sie legt es an, und was sie trug, kommt in die Truhe zurück; einmal blinkt die Truhe rot, und nichts bewegt sich.",
    },
    caption: {
      en: "Each slot takes one kind of thing, and the old piece goes to the place the new one came from. The two-handed sword needs both hands, so the shield must come off too. With a full chest that is one item too many, and the whole swap is refused.",
      de: "Jeder Platz nimmt eine Art von Ding, und das alte Teil kommt dorthin, wo das neue herkam. Das Zweihandschwert braucht beide Hände, also muss auch der Schild ab. Bei voller Truhe ist das ein Teil zu viel, und der ganze Tausch wird abgelehnt.",
    },
    try: {
      en: "Put on the iron helmet: it works even in a full chest, the cap takes its place. Take the big sword: refused, nothing moves. Put on a ring to free a place, then the big sword: sword and shield both go into the chest. The number at the top only counts what she wears.",
      de: "Setz den Eisenhelm auf: Das klappt auch bei voller Truhe, die Mütze nimmt seinen Platz ein. Nimm das große Schwert: abgelehnt, nichts bewegt sich. Steck einen Ring an, um einen Platz frei zu machen, dann das große Schwert: Schwert und Schild kommen beide in die Truhe. Die Zahl oben zählt nur, was sie trägt.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "move the frame", de: "Rahmen bewegen" },
    { buttons: ["a"], en: "put on, take off", de: "anlegen, ablegen" },
  ],
  posterTicks: 570,

  start: () => ({ gear: start(), col: 2, row: 0, tick: 0, fx: null }),

  step(w, input) {
    let { gear, col, row, fx } = w;
    const cols = 2 + BAG_COLS;
    if (input.pressed.right) col = (col + 1) % cols;
    if (input.pressed.left) col = (col + cols - 1) % cols;
    const rows = col < 2 ? 3 : 2;
    if (input.pressed.down) row = (row + 1) % rows;
    if (input.pressed.up) row = (row + rows - 1) % rows;
    row = Math.min(row, rows - 1);
    if (input.pressed.a) {
      const before = totalPower(gear);
      const at = target({ ...w, col, row });
      gear = reduce(gear, "bag" in at ? { type: "equip", from: at.bag } : { type: "unequip", slot: at.slot }, P);
      fx = { outcome: gear.outcome, t: 0, change: totalPower(gear) - before };
    } else if (fx) fx = { ...fx, t: fx.t + 1 };
    return { gear, col, row, tick: w.tick + 1, fx };
  },

  draw(w, s) {
    // a smithy: a wall of stone blocks, a wooden floor
    fill(s, "m");
    for (let y = 0; y < FLOOR; y += 8) {
      rect(s, 0, y, W, 1, "n");
      for (let x = (y / 8) % 2 === 0 ? 0 : 10; x < W; x += 20) rect(s, x, y, 1, 8, "n");
    }
    block(s, 0, FLOOR, W, H - FLOOR, "wood");

    // the figure's corner: a rug she stands on, the slots round her
    panel(s, 6, 26, 106, 94, "c", "k");
    rect(s, 38, STAND, 44, 3, "r");
    const worn = w.gear.equipped;
    keeper(s, KEEPER_X, STAND, { pose: "stand", colors: worn.body ? { c: "m", b: "n" } : {}, arm: worn.mainHand ? 1.2 : undefined });
    if (worn.head) draw(s, picture(worn.head), KEEPER_X - 5, STAND - 26);
    if (worn.offHand) draw(s, picture(worn.offHand), KEEPER_X - 10, STAND - 17);
    if (worn.mainHand) {
      const pic = picture(worn.mainHand);
      draw(s, pic, KEEPER_X + 5, STAND - 10 - pic.height + 2);
    }
    if (worn.ringLeft) rect(s, KEEPER_X + 3, STAND - 11, 2, 2, "y");
    if (worn.ringRight) rect(s, KEEPER_X - 4, STAND - 11, 2, 2, "y");

    for (const name of SLOTS) {
      const at = SLOT_AT[name];
      const lit = w.col < 2 && DOLL[w.col][w.row] === name;
      slot(s, at.x, at.y, CELL - 1, lit);
      const item = worn[name];
      if (item) itemIn(s, item, at.x, at.y);
      else {
        // an empty slot shows the outline of what it takes
        const ghost = GHOSTS[at.ghost];
        draw(s, ghost, at.x + Math.floor((CELL - 1 - ghost.width) / 2), at.y + Math.floor((CELL - 1 - ghost.height) / 2));
      }
    }

    // the total: what she wears, never what is in the chest
    const total = totalPower(w.gear);
    draw(s, sprite("bolt"), 44, 31);
    digits(s, total, 52, 32, "k");
    if (w.fx && w.fx.t < 50 && w.fx.change !== 0) digits(s, w.fx.change > 0 ? `+${w.fx.change}` : String(w.fx.change), 64, 32 - Math.floor(w.fx.t / 12), w.fx.change > 0 ? "g" : "r");

    // the chest and its ten places
    const refused = w.fx && w.fx.outcome === "bag-full" && w.fx.t < 60;
    draw(s, sprite("chest", 1), BAG_X + 41, BAG_Y - 18);
    panel(s, BAG_X - 5, BAG_Y - 5, BAG_COLS * CELL + 9, 2 * CELL + 9, "c", refused ? "r" : "k");
    if (refused) frame(s, BAG_X - 4, BAG_Y - 4, BAG_COLS * CELL + 7, 2 * CELL + 7, "r");
    w.gear.bag.forEach((item, i) => {
      const x = BAG_X + (i % BAG_COLS) * CELL;
      const y = BAG_Y + Math.floor(i / BAG_COLS) * CELL;
      const lit = w.col >= 2 && w.row * BAG_COLS + (w.col - 2) === i;
      slot(s, x, y, CELL - 1, lit);
      if (item) itemIn(s, item, x, y);
    });
    // free places in the chest, as pips under it
    const free = w.gear.bag.filter((x) => x === null).length;
    for (let i = 0; i < P.bagSlots; i++) rect(s, BAG_X + i * 9 + 1, BAG_Y + 2 * CELL + 8, 6, 3, i < P.bagSlots - free ? (refused ? "r" : "t") : "l");
    // a refused swap: a cross over what was asked for, and nothing has moved
    if (refused && Math.floor(w.tick / 8) % 2 === 0) {
      const at = target(w);
      const x = "bag" in at ? BAG_X + (at.bag % BAG_COLS) * CELL : SLOT_AT[at.slot].x;
      const y = "bag" in at ? BAG_Y + Math.floor(at.bag / BAG_COLS) * CELL : SLOT_AT[at.slot].y;
      draw(s, CROSS, x + 5, y - 7);
    }
  },

  autoplay(tick) {
    const script: [number, Button][] = [
      [36, "a"], // the iron helmet: a swap one for one, fine in a full chest
      [96, "right"], [120, "a"], // the big sword: sword and shield would both have to go, and there is one place
      [196, "right"], [216, "a"], // a ring frees a place
      [270, "left"], [290, "a"], // now the big sword: sword and shield go into the chest
      [360, "right"], [380, "a"], // the shield back on: the big sword has to go
      [446, "left"], [466, "a"], // and the sword into the free hand
    ];
    const hit = script.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};
