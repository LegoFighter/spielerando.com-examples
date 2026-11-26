/* Grid backpack, playable: the beekeeper packs a crate on her market cart, eight cells wide and five
   deep, and every thing covers a rectangle of its own. Pick a thing up with the frame, nudge it a cell
   at a time, turn it; the next thing on the table hops in as soon as there is a spot its whole shape
   fits. Whether a move, a turn or a new thing fits, and where it goes, are this blueprint's reference
   code. The cart, the table and the things are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite, turned } from "../../kit/sprites.ts";
import { H, W, type Pixels, type Stage, block, digits, disc, draw, frame, rect, sky } from "../../kit/stage.ts";
import { type Action, DEFAULT_PARAMS, type Placed, type State, freeCells, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 118;
const CELL = 13;
const GX = 122;
const GY = 38;
const TABLE_X = 16;
const TABLE_Y = 98;

interface Thing {
  /** Its shape as it comes, cells wide and tall. */
  w: number;
  h: number;
  pic: Pixels;
  ink: "a" | "y" | "c" | "e" | "o" | "t" | "d" | "p" | "l" | "q" | "s" | "f";
}

const pair = (pic: Pixels): Pixels => {
  const out: Pixels = { width: pic.width * 2 + 2, height: pic.height, data: new Uint8ClampedArray((pic.width * 2 + 2) * pic.height * 4) };
  for (let y = 0; y < pic.height; y++) {
    out.data.set(pic.data.subarray(y * pic.width * 4, (y + 1) * pic.width * 4), y * out.width * 4);
    out.data.set(pic.data.subarray(y * pic.width * 4, (y + 1) * pic.width * 4), (y * out.width + pic.width + 2) * 4);
  }
  return out;
};

const THINGS: Record<string, Thing> = {
  shield: { w: 2, h: 2, pic: sprite("shield"), ink: "a" },
  hive: { w: 2, h: 2, pic: sprite("hive"), ink: "f" },
  jar: { w: 1, h: 1, pic: sprite("jar"), ink: "c" },
  sword: { w: 1, h: 3, pic: sprite("sword"), ink: "e" },
  torch: { w: 1, h: 2, pic: sprite("torch"), ink: "d" },
  rod: { w: 4, h: 1, pic: make(`
.tttttttttttttttttttttttttttttttttttttt.
tthtttthttttttthttttttthttttttthttttttht
.tttttttttttttttttttttttttttttttttttttt.
`)[0], ink: "d" },
  key: { w: 2, h: 1, pic: sprite("key"), ink: "s" },
  plank: { w: 4, h: 1, pic: make(`
dddddddddddddddddddddddddddddddddddddddd
yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy
ddyddddyddddddyddddddddyddddddydddddyddd
tttttttttttttttttttttttttttttttttttttttt
`)[0], ink: "t" },
  potion: { w: 1, h: 1, pic: sprite("potion"), ink: "p" },
  bread: { w: 2, h: 1, pic: make(`
...oooooooooo...
.ooyyoyyyoyyyoo.
oyyyyyyyyyyyyyyo
oyyyyyyyyyyyyyyo
.oooooooooooooo.
`)[0], ink: "c" },
  apples: { w: 2, h: 1, pic: pair(sprite("apple")), ink: "l" },
  crate: { w: 2, h: 2, pic: sprite("crate"), ink: "y" },
  flower: { w: 1, h: 2, pic: sprite("flower"), ink: "f" },
  mushrooms: { w: 2, h: 1, pic: pair(sprite("mushroom")), ink: "q" },
};
const TURNED: Record<string, Pixels> = Object.fromEntries(Object.entries(THINGS).map(([id, t]) => [id, turned(t.pic, 1)]));

/** What is in the crate at the start, and what waits on the table, in turn. */
const PACKED: [string, number, number][] = [["shield", 0, 0], ["hive", 3, 0], ["jar", 6, 0], ["sword", 7, 0], ["torch", 6, 1], ["rod", 0, 2], ["key", 0, 3], ["plank", 3, 3], ["potion", 0, 4], ["bread", 3, 4], ["apples", 6, 4]];
const QUEUE = ["crate", "flower", "mushrooms"];

interface World {
  crate: State;
  /** The cell the frame is on. */
  cx: number;
  cy: number;
  /** The thing picked up with the frame, or "". */
  held: string;
  /** How many of the waiting things are in the crate already. */
  next: number;
  /** The waiting thing found no spot the last time it tried. */
  waiting: boolean;
  /** Ticks left to show that a nudge or a turn did not fit. */
  refused: number;
  /** Ticks since the last thing hopped in from the table, and since the crate was packed. */
  hopped: number;
  packed: number;
  tick: number;
}

function fresh(): State {
  let s = initialState(P);
  for (const [id, x, y] of PACKED) s = reduce(s, { type: "place", id, w: THINGS[id].w, h: THINGS[id].h, x, y }, P);
  return s;
}

/** The next thing on the table tries to hop in, at the first spot its whole shape fits. */
function offer(w: World): World {
  if (w.next >= QUEUE.length) return w;
  const id = QUEUE[w.next];
  const tried = reduce(w.crate, { type: "auto", id, w: THINGS[id].w, h: THINGS[id].h }, P);
  if (tried.outcome !== "ok") return { ...w, waiting: true };
  return { ...w, crate: tried, next: w.next + 1, waiting: false, hopped: 0, packed: w.next + 1 >= QUEUE.length ? 0 : w.packed };
}

const at = (s: State, x: number, y: number) => s.items.find((i) => x >= i.x && x < i.x + i.w && y >= i.y && y < i.y + i.h);

function thing(s: Stage, item: Placed, x: number, y: number, lit: "held" | "refused" | null) {
  const t = THINGS[item.id];
  const w = item.w * CELL - 1;
  const h = item.h * CELL - 1;
  rect(s, x, y, w, h, "k");
  rect(s, x + 1, y + 1, w - 2, h - 2, t.ink);
  const pic = item.w === t.w ? t.pic : TURNED[item.id];
  draw(s, pic, x + Math.floor((w - pic.width) / 2), y + Math.floor((h - pic.height) / 2));
  if (lit) {
    frame(s, x - 1, y - 1, w + 2, h + 2, lit === "held" ? "b" : "r");
    frame(s, x, y, w, h, lit === "held" ? "w" : "r");
  }
}

const CROSS = make(`
rr...rr
.rr.rr.
..rrr..
.rr.rr.
rr...rr
`)[0];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper packs a crate on a cart, eight cells wide and five deep, full of things of different shapes: a long rod, a sword three cells tall, a shield and a hive two by two. A box waits on the table with a red cross although eleven cells are free. She nudges the hive one cell to the right and the box hops into the gap.",
      de: "Eine Imkerin als Pixel Art packt eine Kiste auf einem Karren, acht Felder breit und fünf tief, voller Dinge in verschiedenen Formen: eine lange Stange, ein Schwert drei Felder hoch, ein Schild und ein Bienenstock zwei mal zwei. Auf dem Tisch wartet eine Kiste mit rotem Kreuz, obwohl elf Felder frei sind. Sie schiebt den Bienenstock ein Feld nach rechts, und die Kiste hüpft in die Lücke.",
    },
    caption: {
      en: "Eleven cells are free, but no two by two square is, so the box waits. A thing fits only where its whole shape is inside the crate and on free cells; a nudge counts the cells it leaves as free, and a refused nudge or turn moves nothing.",
      de: "Elf Felder sind frei, aber kein Quadrat aus zwei mal zwei, also wartet die Kiste. Ein Ding passt nur, wo seine ganze Form in der Kiste auf freien Feldern liegt; beim Schieben zählen die Felder, die es verlässt, als frei, und ein abgelehntes Schieben oder Drehen bewegt nichts.",
    },
    try: {
      en: "Pick up the hive and push it down: it flashes red and stays. Push it one cell right, onto two of its own cells: it moves, and the box hops in. Then pick up the tall sword at the right edge and turn it: it would stick out, so it is refused.",
      de: "Nimm den Bienenstock und schieb ihn nach unten: Er blinkt rot und bleibt. Schieb ihn ein Feld nach rechts, auf zwei seiner eigenen Felder: Er bewegt sich, und die Kiste hüpft hinein. Nimm dann das hohe Schwert am rechten Rand und dreh es: Es würde hinausragen, also wird es abgelehnt.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "move the frame, or push", de: "Rahmen bewegen, schieben" },
    { buttons: ["a"], en: "pick up, let go", de: "nehmen, loslassen" },
    { buttons: ["b"], en: "turn", de: "drehen" },
  ],
  posterTicks: 456,

  start: () => offer({ crate: fresh(), cx: 0, cy: 0, held: "", next: 0, waiting: false, refused: 0, hopped: 99, packed: 99, tick: 0 }),

  step(w, input) {
    let world: World = { ...w, tick: w.tick + 1, refused: Math.max(0, w.refused - 1), hopped: Math.min(99, w.hopped + 1), packed: Math.min(999, w.packed + 1) };
    // a packed crate rolls off to the market, and an empty one like it comes back
    if (world.next >= QUEUE.length && world.packed > 150) return { ...demo.start(), tick: world.tick };
    const dx = (input.pressed.right ? 1 : 0) - (input.pressed.left ? 1 : 0);
    const dy = (input.pressed.down ? 1 : 0) - (input.pressed.up ? 1 : 0);
    const held = world.held ? world.crate.items.find((i) => i.id === world.held) : undefined;
    const tryIt = (action: Action) => {
      const next = reduce(world.crate, action, P);
      if (next.outcome === "ok") world = offer({ ...world, crate: next });
      else world = { ...world, refused: 24 };
    };
    if (held && (dx !== 0 || dy !== 0)) {
      tryIt({ type: "move", id: held.id, x: held.x + dx, y: held.y + dy });
      const moved = world.crate.items.find((i) => i.id === held.id);
      if (moved) world = { ...world, cx: moved.x, cy: moved.y };
    } else if (dx !== 0 || dy !== 0) {
      world = { ...world, cx: (world.cx + dx + P.width) % P.width, cy: (world.cy + dy + P.height) % P.height };
    }
    if (input.pressed.a) {
      const under = at(world.crate, world.cx, world.cy);
      world = { ...world, held: world.held ? "" : under ? under.id : "" };
    }
    if (input.pressed.b) {
      const target = held ?? at(world.crate, world.cx, world.cy);
      if (target) tryIt({ type: "turn", id: target.id });
    }
    // a moment after one thing hopped in, the next one on the table tries
    if (world.hopped === 40) world = offer(world);
    return world;
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    draw(s, sprite("tree"), 8, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");

    // the table with what waits to be packed
    rect(s, TABLE_X, TABLE_Y, 64, 3, "t");
    rect(s, TABLE_X + 3, TABLE_Y + 3, 2, GROUND - TABLE_Y - 3, "h");
    rect(s, TABLE_X + 59, TABLE_Y + 3, 2, GROUND - TABLE_Y - 3, "h");
    for (let i = w.next; i < QUEUE.length; i++) {
      const id = QUEUE[i];
      const t = THINGS[id];
      const x = i === w.next ? TABLE_X + 6 : TABLE_X + 40 + (i - w.next - 1) * 10;
      const tiny = i !== w.next;
      if (tiny) {
        draw(s, t.pic, x, TABLE_Y - t.pic.height);
        continue;
      }
      thing(s, { id, w: t.w, h: t.h, x: 0, y: 0 }, x, TABLE_Y - t.h * CELL, null);
      if (w.waiting && Math.floor(w.tick / 10) % 2 === 0) draw(s, CROSS, x + t.w * CELL / 2 - 4, TABLE_Y - t.h * CELL - 9);
    }

    keeper(s, 100, GROUND, { pose: "stand", facing: 1, arm: w.held ? 1.9 : undefined });

    // the cart: wheels under the crate, and the crate's cells seen from above
    disc(s, GX + 14, GROUND - 6, 6, "k");
    disc(s, GX + 14, GROUND - 6, 3, "t");
    disc(s, GX + P.width * CELL - 14, GROUND - 6, 6, "k");
    disc(s, GX + P.width * CELL - 14, GROUND - 6, 3, "t");
    rect(s, GX - 4, GY - 4, P.width * CELL + 7, P.height * CELL + 7, "h");
    rect(s, GX - 3, GY - 3, P.width * CELL + 5, P.height * CELL + 5, "t");
    for (let y = 0; y < P.height; y++) for (let x = 0; x < P.width; x++) {
      rect(s, GX + x * CELL, GY + y * CELL, CELL - 1, CELL - 1, "c");
      rect(s, GX + x * CELL, GY + y * CELL + CELL - 2, CELL - 1, 1, "d");
    }
    for (const item of w.crate.items) {
      const lit = item.id === w.held ? (w.refused > 0 && Math.floor(w.tick / 4) % 2 === 0 ? "refused" : "held") : null;
      const pop = item.id === QUEUE[w.next - 1] && w.hopped < 8 ? 8 - w.hopped : 0;
      thing(s, item, GX + item.x * CELL, GY + item.y * CELL - pop, lit);
    }
    // a refused turn of a thing that was not picked up: it flashes where it lies
    if (!w.held && w.refused > 0 && Math.floor(w.tick / 4) % 2 === 0) {
      const item = at(w.crate, w.cx, w.cy);
      if (item) thing(s, item, GX + item.x * CELL, GY + item.y * CELL, "refused");
    }
    if (!w.held) {
      frame(s, GX + w.cx * CELL - 1, GY + w.cy * CELL - 1, CELL + 1, CELL + 1, "b");
      frame(s, GX + w.cx * CELL - 2, GY + w.cy * CELL - 2, CELL + 3, CELL + 3, "b");
    }

    // free cells, counted by the reference: a little empty cell and the number
    rect(s, GX, 14, 9, 9, "k");
    rect(s, GX + 1, 15, 7, 7, "c");
    const free = freeCells(w.crate, P);
    digits(s, free, GX + 12, 16, w.waiting ? "r" : "k");
    if (w.next >= QUEUE.length) for (let i = 0; i < 3; i++) draw(s, sprite("star"), GX + 40 + i * 12, 14 - (Math.floor((w.tick + i * 5) / 6) % 3 === 0 ? 1 : 0));
  },

  autoplay(tick) {
    const script: [number, Button][] = [
      [60, "right"], [76, "right"], [92, "right"], // the frame to the hive
      [116, "a"], // pick it up
      [150, "down"], // pushed down it would land on the rod: refused, and it stays
      [200, "right"], // one cell right, onto two of its own cells: it moves, and the box hops in
      [250, "a"], // let go; the next things find their spots by themselves
      [276, "right"], [290, "right"], [304, "right"], // to the tall sword at the edge
      [330, "b"], // turned it would stick out of the crate: refused
    ];
    const hit = script.find(([at]) => tick >= at && tick < at + 4);
    return hit ? [hit[1]] : [];
  },
};
