/* Grid building placement, playable: a garden plot seen from above. Pick a hive, a flower bed, a
   shed or a pond, steer the pointer, and the preview snaps to the plot and turns red where it may
   not go. Where the preview sits, whether it fits, why not, what is placed, what a removal frees and
   what it pays back are all this blueprint's reference code. The plot, the rocks, the four things
   and the pointer are the demo's own. */

import { type Demo, between } from "../../kit/demo.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, digits, digitsWidth, dither, dot, draw, frame, line, panel, rect, scatter, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Input as PlaceInput, type State, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const CELL = 14; // pixels a cell is drawn wide; the reference works in its own 32 units a cell
const X0 = 36; // the plot's top left corner on the stage
const Y0 = 20;
const SPEED = 1.5; // pixels a tick the pointer moves: the demo's own
const ROCKS: [number, number][] = [[8, 2], [3, 5], [10, 6], [5, 1]];

type Kind = "shed" | "bed" | "pond" | "hive";
/** What each press of b does, in turn: pick a thing, turn the pick a quarter, or put it away. */
const CYCLE: { kind: Kind | null; input: Partial<PlaceInput> }[] = [
  { kind: "shed", input: { pick: { w: 2, h: 2 } } },
  { kind: "bed", input: { pick: { w: 3, h: 1 } } },
  { kind: "bed", input: { rotate: true } },
  { kind: "pond", input: { pick: { w: 3, h: 2 } } },
  { kind: "hive", input: { pick: { w: 1, h: 1 } } },
  { kind: null, input: { cancel: true } },
];

interface World {
  plot: State;
  /** The pointer on the stage, in pixels. */
  x: number;
  y: number;
  /** Where in CYCLE the last press of b left off, or -1 before the first. */
  turn: number;
  /** What each building on the plot is, by its number. */
  kinds: Record<string, Kind>;
  tick: number;
  /** The last change of coins, shown for a while, and where. */
  pop: { value: number; left: number; x: number; y: number };
  /** Ticks left of the shake that shows a refused press. */
  shake: number;
  /** A puff of dust where something was just put down or taken away. */
  puff: { x: number; y: number; left: number };
}

/** The pointer in the reference's units. */
const cursor = (w: { x: number; y: number }) => ({ cursorX: ((w.x - X0) * P.cellSize) / CELL, cursorY: ((w.y - Y0) * P.cellSize) / CELL });
const unitsAt = (cellX: number, cellY: number) => ({ cursorX: cellX * P.cellSize, cursorY: cellY * P.cellSize });

/** The garden as it is when the demo starts: built with the blueprint's own reduce. */
function garden(): { plot: State; kinds: Record<string, Kind> } {
  let plot = initialState(P, ROCKS);
  const kinds: Record<string, Kind> = {};
  const build: [Kind, number, number, number, number][] = [
    ["pond", 3, 2, 1.5, 1],
    ["shed", 2, 2, 10, 1],
    ["hive", 1, 1, 6.5, 6.5],
    ["hive", 1, 1, 7.5, 6.5],
  ];
  for (const [kind, w, h, cx, cy] of build) {
    plot = reduce(plot, { ...unitsAt(cx, cy), pick: { w, h } }, P);
    const id = plot.nextId;
    plot = reduce(plot, { ...unitsAt(cx, cy), place: true }, P);
    if (plot.event === "placed") kinds[id] = kind;
  }
  return { plot: reduce(plot, { ...unitsAt(5.5, 3.5), cancel: true }, P), kinds };
}

/* ---- pictures from above ---- */

const HIVE = make(`
.kkkkkkkkkk.
kyyyyyyyyyyk
kyooooooooyk
kyoyyyyyyoyk
kyoyooooyoyk
kyoyoyyoyoyk
kyoyoyyoyoyk
kyoyooooyoyk
kyoyyyyyyoyk
kyooooooooyk
kyyyyyyyyyyk
.kkkkkkkkkk.
`)[0];

/* the beekeeper from above: the wide brim of her hat with its band, her shoulders and arms under
   it, and in her gloves the plan of the garden */
const KEEPER_TOP = make(`
....oooooo....
..ooyyyyyyoo..
.oyyyyyyyyyyo.
.oyyyoooyyyyo.
ccoyyoyyoyyocc
ccoyyoywoyyocc
ccoyyoyyoyyocc
.coyyyoooyyyoc
..oyyyyyyyyyo.
...ooyyyyyoo..
..c..ooooo.c..
..c........c..
..yywwwwwwyy..
...wkwkkwkw...
...wwwwwwww...
`)[0];

const POINTER = make(`
k.....
kk....
kwk...
kwwk..
kwwwk.
kwwkkk
kkwk..
...k..
`)[0];

/* a treetop seen from above */
function treetop(s: Parameters<Demo<World>["draw"]>[1], cx: number, cy: number, r: number): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = x * x + y * y;
      if (d > r * r + r) continue;
      dot(s, cx + x, cy + y, d > (r - 1) * (r - 1) ? "g" : (x + y) % 3 === 0 && x < 0 ? "l" : "g");
    }
  }
  for (let i = 0; i < 6; i++) dot(s, cx - r / 2 + Math.floor(scatter(cx + i) * r), cy - r / 2 + Math.floor(scatter(cy + i * 7) * r), "l");
}

function building(s: Parameters<Demo<World>["draw"]>[1], kind: Kind, x: number, y: number, w: number, h: number, tick: number): void {
  if (kind === "hive") {
    draw(s, HIVE, x + 1, y + 1);
    return;
  }
  if (kind === "bed") {
    rect(s, x + 1, y + 1, w - 1, h - 1, "h");
    rect(s, x + 2, y + 2, w - 3, h - 3, "t");
    const long = w >= h;
    const n = Math.floor((long ? w : h) / 7);
    for (let i = 0; i < n; i++) {
      const fx = long ? x + 5 + i * 7 : x + 7;
      const fy = long ? y + 7 : y + 5 + i * 7;
      const petal = (["p", "y", "w", "q"] as const)[i % 4];
      rect(s, fx - 1, fy, 3, 1, petal);
      rect(s, fx, fy - 1, 1, 3, petal);
      dot(s, fx, fy, "o");
      dot(s, fx + 2, fy + 2, "g");
    }
    return;
  }
  if (kind === "shed") {
    // a roof of planks with its ridge across the middle
    rect(s, x + 1, y + 1, w - 1, h - 1, "k");
    const half = Math.floor((h - 1) / 2);
    rect(s, x + 2, y + 2, w - 3, half - 1, "t");
    rect(s, x + 2, y + 1 + half, w - 3, h - 2 - half - 1, "h");
    for (let px = x + 4; px < x + w - 2; px += 4) {
      rect(s, px, y + 2, 1, half - 1, "h");
      rect(s, px, y + 1 + half, 1, h - 2 - half - 1, "k");
    }
    rect(s, x + 1, y + half, w - 1, 1, "o");
    return;
  }
  // a pond with a rim of grass, a glint that moves and a lily pad
  rect(s, x + 1, y + 1, w - 1, h - 1, "l");
  water(s, x + 3, y + 3, w - 5, h - 5, tick);
  for (const [cx, cy] of [[x + 3, y + 3], [x + w - 3, y + 3], [x + 3, y + h - 3], [x + w - 3, y + h - 3]]) dot(s, cx, cy, "l");
  rect(s, x + w - 12, y + h - 9, 4, 3, "g");
  dot(s, x + w - 11, y + h - 9, "p");
}

/** A small picture of a pick for the strip at the top: its footprint, four pixels a cell. */
function icon(s: Parameters<Demo<World>["draw"]>[1], kind: Kind | null, turned: boolean, x: number, y: number): void {
  if (kind === null) {
    // put away: an empty hand, drawn as the pointer
    draw(s, POINTER, x - 3, y - 4);
    return;
  }
  const size = { shed: [2, 2], bed: [3, 1], pond: [3, 2], hive: [1, 1] }[kind];
  const w = (turned ? size[1] : size[0]) * 4;
  const h = (turned ? size[0] : size[1]) * 4;
  const ink = { shed: "h", bed: "p", pond: "b", hive: "y" } as const;
  rect(s, x - w / 2 - 1, y - h / 2 - 1, w + 2, h + 2, "k");
  rect(s, x - w / 2, y - h / 2, w, h, ink[kind]);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A garden plot seen from above, twelve cells by eight, with rocks, a pond, a shed and two hives on it. A pointer carries a see-through outline of the next thing to build; it jumps from cell to cell and turns red over a rock, past the edge, or when the coins at the top are not enough.",
      de: "Ein Gartenbeet von oben, zwölf mal acht Felder, mit Steinen, einem Teich, einem Schuppen und zwei Bienenstöcken darauf. Ein Zeiger trägt den durchsichtigen Umriss des nächsten Bauwerks; er springt von Feld zu Feld und wird rot über einem Stein, über dem Rand oder wenn die Münzen oben nicht reichen.",
    },
    caption: {
      en: "Every cell costs 10 coins, so the shed of two by two costs 40. The same check colours the outline and decides the press: red cells are the ones in the way, and a refused press changes neither the plot nor the coins. Taking a building down frees all its cells and gives half its price back.",
      de: "Jedes Feld kostet 10 Münzen, der Schuppen mit zwei mal zwei also 40. Dieselbe Prüfung färbt den Umriss und entscheidet den Druck: Rote Felder stehen im Weg, und ein abgelehnter Druck ändert weder das Beet noch die Münzen. Wer ein Bauwerk abreißt, macht alle seine Felder frei und bekommt die Hälfte des Preises zurück.",
    },
    try: {
      en: "Pick the shed and slide the pointer slowly across a cell: the outline stays put and then jumps a whole cell, centred on the pointer. Push one corner onto a rock and it turns red at that one cell. Press build on red and the coins stay as they are.",
      de: "Nimm den Schuppen und schieb den Zeiger langsam über ein Feld: Der Umriss bleibt stehen und springt dann um ein ganzes Feld, mittig zum Zeiger. Schieb eine Ecke auf einen Stein, und er wird genau an diesem Feld rot. Drück auf Rot Bauen, und die Münzen bleiben, wie sie sind.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "move the pointer", de: "Zeiger bewegen" },
    { buttons: ["b"], en: "next building, turn", de: "nächstes Bauwerk, drehen" },
    { buttons: ["a"], en: "build, or take down", de: "bauen oder abreißen" },
  ],
  posterTicks: 690,

  start: () => ({ ...garden(), x: X0 + 5.5 * CELL, y: Y0 + 3.5 * CELL, turn: -1, tick: 0, pop: { value: 0, left: 0, x: 0, y: 0 }, shake: 0, puff: { x: 0, y: 0, left: 0 } }),

  step(w, input) {
    const dx = (input.held.right ? SPEED : 0) - (input.held.left ? SPEED : 0);
    const dy = (input.held.down ? SPEED : 0) - (input.held.up ? SPEED : 0);
    const x = Math.max(4, Math.min(W - 4, w.x + dx));
    const y = Math.max(Y0 - 4, Math.min(H - 2, w.y + dy));
    let turn = w.turn;
    let order: Partial<PlaceInput> = {};
    if (input.pressed.b) {
      turn = (turn + 1) % CYCLE.length;
      order = CYCLE[turn].input;
    }
    const picked = input.pressed.b ? CYCLE[turn].kind !== null : w.plot.selected !== null;
    if (input.pressed.a) order = { ...order, ...(picked ? { place: true } : { remove: true }) };

    const id = w.plot.nextId;
    const plot = reduce(w.plot, { ...cursor({ x, y }), ...order }, P);
    let kinds = w.kinds;
    let { pop, shake, puff } = w;
    if (plot.event === "placed") kinds = { ...kinds, [id]: CYCLE[turn].kind as Kind };
    if (plot.event === "removed") {
      const gone = Object.keys(kinds).filter((k) => !plot.cells.includes(Number(k)));
      kinds = Object.fromEntries(Object.entries(kinds).filter(([k]) => !gone.includes(k)));
    }
    if (plot.coins !== w.plot.coins) pop = { value: plot.coins - w.plot.coins, left: 50, x, y };
    else pop = { ...pop, left: Math.max(0, pop.left - 1) };
    if (plot.event === "placed" || plot.event === "removed") puff = { x, y, left: 12 };
    else puff = { ...puff, left: Math.max(0, puff.left - 1) };
    shake = plot.event === "refused" ? 14 : Math.max(0, shake - 1);
    return { plot, x, y, turn, kinds, tick: w.tick + 1, pop, shake, puff };
  },

  draw(w, s) {
    const plot = w.plot;
    // the meadow around the plot
    rect(s, 0, 0, W, H, "l");
    for (let i = 0; i < 90; i++) {
      const gx = Math.floor(scatter(i + 900) * W);
      const gy = Math.floor(scatter(i + 1900) * H);
      rect(s, gx, gy, 1, 2, "g");
    }
    treetop(s, 14, 40, 10);
    treetop(s, 222, 104, 11);
    treetop(s, 226, 34, 8);
    draw(s, KEEPER_TOP, 11, 70);

    // the plot: one cell a square of earth, with a line between
    rect(s, X0 - 1, Y0 - 1, plot.width * CELL + 2, plot.height * CELL + 2, "h");
    for (let row = 0; row < plot.height; row++) {
      for (let col = 0; col < plot.width; col++) {
        const cx = X0 + col * CELL;
        const cy = Y0 + row * CELL;
        rect(s, cx, cy, CELL, CELL, "c");
        rect(s, cx + 1, cy + 1, CELL - 1, CELL - 1, "d");
        if (plot.cells[row * plot.width + col] === 1) draw(s, sprite("rock"), cx + 2, cy + 4);
      }
    }
    // the buildings, each drawn over the cells that hold its number
    for (const [key, kind] of Object.entries(w.kinds)) {
      const id = Number(key);
      let x0 = plot.width;
      let y0 = plot.height;
      let x1 = -1;
      let y1 = -1;
      plot.cells.forEach((c, i) => {
        if (c !== id) return;
        x0 = Math.min(x0, i % plot.width);
        x1 = Math.max(x1, i % plot.width);
        y0 = Math.min(y0, Math.floor(i / plot.width));
        y1 = Math.max(y1, Math.floor(i / plot.width));
      });
      if (x1 >= 0) building(s, kind, X0 + x0 * CELL, Y0 + y0 * CELL, (x1 - x0 + 1) * CELL, (y1 - y0 + 1) * CELL, w.tick);
    }

    // the preview: green where it may go; red where it may not, solid on the cells that are in the way
    const g = plot.ghost;
    if (g) {
      const jolt = w.shake > 0 ? (Math.floor(w.shake / 2) % 2 === 0 ? 2 : -2) : 0;
      const gx = X0 + g.x * CELL + jolt;
      const gy = Y0 + g.y * CELL;
      for (let row = g.y; row < g.y + g.h; row++) {
        for (let col = g.x; col < g.x + g.w; col++) {
          const inside = col >= 0 && row >= 0 && col < plot.width && row < plot.height;
          const inWay = !inside || plot.cells[row * plot.width + col] !== 0;
          const cx = X0 + col * CELL + jolt;
          const cy = Y0 + row * CELL;
          if (g.ok) dither(s, cx + 1, cy + 1, CELL - 1, CELL - 1, "g");
          else if (inWay) {
            // a cross over each cell that is in the way, so what is under it still shows
            frame(s, cx + 1, cy + 1, CELL - 1, CELL - 1, "r");
            for (const d of [0, 1]) {
              line(s, cx + 2 + d, cy + 2, cx + CELL - 2, cy + CELL - 3 - d, "r");
              line(s, cx + CELL - 2 - d, cy + 2, cx + 2, cy + CELL - 3 - d, "r");
            }
          } else dither(s, cx + 1, cy + 1, CELL - 1, CELL - 1, "r");
        }
      }
      frame(s, gx, gy, g.w * CELL + 1, g.h * CELL + 1, g.ok ? "g" : "r");
      frame(s, gx - 1, gy - 1, g.w * CELL + 3, g.h * CELL + 3, "k");
      // too few coins: a coin in the middle of the outline
      if (g.why === "poor") draw(s, sprite("coin", 0), gx + (g.w * CELL) / 2 - 3, gy + (g.h * CELL) / 2 - 3);
    }
    draw(s, POINTER, Math.round(w.x), Math.round(w.y));
    if (w.puff.left > 0) {
      const f = w.puff.left > 6 ? 0 : 1;
      for (const [ox, oy] of [[-12, -4], [8, -6], [-4, 8], [10, 6]]) draw(s, sprite("puff", f), w.puff.x + ox, w.puff.y + oy);
    }

    // the top: coins, the picks in the order b goes through them, and the price of this one
    panel(s, 2, 2, 40, 15);
    draw(s, sprite("coin", 0), 5, 5);
    digits(s, plot.coins, 16, 7, "k");
    panel(s, 48, 2, 112, 15);
    CYCLE.forEach((entry, i) => {
      const ix = 57 + i * 16;
      const on = i === w.turn && (plot.selected !== null || entry.kind === null);
      if (on) frame(s, ix - 8, 3, 16, 13, "b");
      icon(s, entry.kind, i === 2, ix, 9);
    });
    if (g) {
      const price = String(g.cost);
      panel(s, 164, 2, 26, 15);
      digits(s, price, 177 - Math.floor(digitsWidth(price) / 2), 7, g.why === "poor" ? "r" : "k");
    }
    if (w.pop.left > 0) {
      const text = w.pop.value > 0 ? `+${w.pop.value}` : String(w.pop.value);
      const py = Math.max(Y0 + 2, w.pop.y - 14 - Math.floor((50 - w.pop.left) / 5));
      rect(s, w.pop.x - 2, py - 2, digitsWidth(text) + 4, 9, "k");
      digits(s, text, w.pop.x, py, w.pop.value > 0 ? "l" : "p");
    }
  },

  state: (w) => phase(w.plot),

  autoplay(tick, w) {
    // where the pointer should be at each part of the loop, and the button pressed once it is there
    const plan: [number, number, number, "a" | "b" | null][] = [
      [0, 5.5, 3.5, null],
      [20, 5.5, 3.5, "b"], // the shed, on free ground: green
      [60, 8, 2.5, null], // one corner on a rock: red at that one cell
      [110, 8, 5, "a"], // free again, and built: now the outline sits on the new shed
      [170, 4.5, 5, "b"], // to the left; the flower bed lies across a rock
      [230, 0.4, 5, "a"], // pushed left, one end hangs past the edge: refused
      [300, 0.4, 5, "b"], // turned a quarter, it fits
      [340, 0.4, 5, "b"], // the pond, the biggest pick, past the edge
      [380, 4.5, 3, "a"], // free ground, but too few coins: refused
      [460, 4.5, 3, "b"], // a hive is cheap enough
      [500, 4.5, 3, "b"], // put away
      [540, 8, 5, "a"], // take the new shed down: half of its price comes back
      [610, 5.5, 3.5, null],
    ];
    let at = 0;
    while (at + 1 < plan.length && tick >= plan[at + 1][0]) at++;
    const [, cx, cy, press] = plan[at];
    const end = at + 1 < plan.length ? plan[at + 1][0] : Infinity;
    const tx = X0 + cx * CELL;
    const ty = Y0 + cy * CELL;
    const held: ("left" | "right" | "up" | "down" | "a" | "b")[] = [];
    if (tx - w.x > SPEED / 2) held.push("right");
    if (w.x - tx > SPEED / 2) held.push("left");
    if (ty - w.y > SPEED / 2) held.push("down");
    if (w.y - ty > SPEED / 2) held.push("up");
    // press once the pointer has arrived, and let the result show until the next part
    const there = held.length === 0;
    if (press && there && between(tick, end - 22, end - 18)) held.push(press);
    return held;
  },
};
