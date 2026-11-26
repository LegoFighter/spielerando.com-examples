/* Minimap and fog of war, playable: a beekeeper with a lantern looks for a jar of honey in a dark
   cellar. What she sees, what she remembers, what the map scroll uncovers and what the minimap
   shows are this blueprint's reference code. The cellar, the door that swings shut behind her once
   she has seen the jar and opens again a little later, and the one scroll a run are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, digits, dither, dot, draw, fill, frame, panel, rect, ring, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Point, type State, explored, fogOf, initialState, minimap, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const CELLAR = [
  "##########################",
  "#.....#.......#..........#",
  "#.....#.......#..........#",
  "#........................#",
  "#.....#.......#..........#",
  "#.....#.......#####.######",
  "##.####.......#..........#",
  "#.....#.......#..........#",
  "#.....#..................#",
  "#.....#.......#..........#",
  "#.............#..........#",
  "#.....#.......#..........#",
  "##########################",
];
const START: Point = [4, 2];
const JAR: Point = [15, 3]; // the cell the diagram follows: 11 cells from the start, in reach of a scroll
const DOOR: Point = [6, 3];
const CELL = 10; // pixels a cell of the big view
const VIEW_W = 150; // the big view's width; the minimap sits to its right
const MINI = 5; // pixels a cell of the minimap
const STEP = 8; // ticks a step from one cell to the next takes: the demo's own
const REOPEN = 150; // ticks the door stays shut: the demo's own

interface World {
  fog: State;
  /** The cell she walked from, and the ticks left of that step. */
  from: Point;
  walk: number;
  facing: number;
  tick: number;
  /** Map scrolls left in this run: one a run. */
  scrolls: number;
  /** Which run this is, from 1. */
  run: number;
  /** The door will swing shut once she has seen the jar and the door is out of her sight. */
  armed: boolean;
  /** Ticks the door stays shut, 0 when it is open. */
  shut: number;
  /** Ticks left of the jolt after walking into a wall. */
  bump: number;
  /** Ticks left of the ring a scroll draws. */
  scrolled: number;
  /** Cells that looked different when seen again than the memory had them, and how long that still shows. */
  surprises: { x: number; y: number; left: number }[];
}

/* the beekeeper from above: the brim of her hat with its band, her shoulders, the lantern in her hand */
const KEEPER_TOP = make(`
....kkkk....
..kkyyyykk..
.kyyyyyyyyk.
kkyyooooyykk
kcyoyyyyoyck
kcyoyywyoyck
kkyoyyyyoykk
.kyyooooyyk.
..kkyyyykk..
....kkkk....
`)[0];

const SCROLL = make(`
.hhhhhhh.
hwwwwwwwh
.wkwwwkw.
.wwkwkww.
.wwwkwww.
.wkwwwkw.
hwwwwwwwh
.hhhhhhh.
`)[0];

const JAR_DIM = recolor(sprite("jar"), { y: "t", w: "d", k: "x", d: "n" });
const JAR_UNSEEN = recolor(sprite("jar"), { y: "n", w: "n", k: "n", d: "n" });

function fresh(): World {
  return { fog: initialState(P, CELLAR, START, JAR), from: START, walk: 0, facing: 1, tick: 0, scrolls: 1, run: 1, armed: true, shut: 0, bump: 0, scrolled: 0, surprises: [] };
}

/** Where she is drawn, in cells, part way along her step. */
function at(w: World): [number, number] {
  const share = w.walk / STEP;
  return [w.fog.player[0] + (w.from[0] - w.fog.player[0]) * share, w.fog.player[1] + (w.from[1] - w.fog.player[1]) * share];
}

type S = Parameters<Demo<World>["draw"]>[1];

/** One cell of the big view, bright when in sight, dim from memory when remembered, black when never seen. */
function tile(s: S, kind: string, lit: boolean, x: number, y: number, mx: number, my: number): void {
  const speck = scatter(mx * 31 + my * 17);
  if (kind === "#") {
    rect(s, x, y, CELL, CELL, lit ? "m" : "z");
    rect(s, x, y, CELL, 1, lit ? "e" : "n");
    const off = my % 2 === 0 ? 0 : 5;
    rect(s, x, y + 5, CELL, 1, lit ? "n" : "x");
    rect(s, x + off, y + 1, 1, 4, lit ? "n" : "x");
    rect(s, x + ((off + 5) % 10), y + 6, 1, 4, lit ? "n" : "x");
    return;
  }
  rect(s, x, y, CELL, CELL, lit ? "d" : "n");
  if (speck < 0.5) rect(s, x + 1 + Math.floor(speck * 14), y + 2 + Math.floor(scatter(mx + my * 9) * 6), 2, 1, lit ? "c" : "z");
  if (kind === "+") {
    // a shut door: planks in a frame
    rect(s, x, y, CELL, CELL, lit ? "h" : "x");
    rect(s, x + 1, y, CELL - 2, CELL, lit ? "t" : "h");
    for (let px = x + 3; px < x + CELL - 1; px += 3) rect(s, px, y, 1, CELL, lit ? "h" : "x");
    rect(s, x + CELL - 3, y + 4, 1, 2, lit ? "y" : "t");
  } else if (kind === "." && mx === DOOR[0] && my === DOOR[1]) {
    // an open door: only the posts of its frame
    rect(s, x, y, CELL, 2, lit ? "t" : "h");
    rect(s, x, y + CELL - 2, CELL, 2, lit ? "t" : "h");
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A dark cellar seen from above, with a beekeeper and her lantern. Cells she sees now are bright, cells she has seen before are dim, and the rest is black. On the right a square minimap shows the cellar around her the same way; a jar of honey lies in the room to the right, and a door behind her swings shut while she is not looking.",
      de: "Ein dunkler Keller von oben, mit einer Imkerin und ihrer Laterne. Felder, die sie gerade sieht, sind hell, Felder, die sie schon gesehen hat, sind matt, der Rest ist schwarz. Rechts zeigt eine quadratische Minikarte den Keller um sie herum genauso; im Raum rechts liegt ein Honigglas, und eine Tür hinter ihr fällt zu, während sie nicht hinsieht.",
    },
    caption: {
      en: "She sees 5 cells far and never through a wall, but the wall itself is seen. Dim cells show what she saw last, not what is there now: the door that shut behind her stays open on the map until she looks at it again. The minimap shows 8 cells to each side, and a scroll fills the memory 12 cells around her without putting anything in sight.",
      de: "Sie sieht 5 Felder weit und nie durch eine Wand, die Wand selbst aber schon. Matte Felder zeigen, was sie zuletzt gesehen hat, nicht was jetzt da ist: Die Tür, die hinter ihr zufiel, bleibt auf der Karte offen, bis sie wieder hinsieht. Die Minikarte zeigt 8 Felder nach jeder Seite, und eine Schriftrolle füllt das Gedächtnis 12 Felder um sie herum, ohne etwas sichtbar zu machen.",
    },
    try: {
      en: "Walk through the door to the jar and come back: the map still shows the door open, and it turns shut only when it is in sight again, with a mark where the map was wrong. Start a new run and the cellar is black again; read the scroll and the jar appears dim through the walls.",
      de: "Geh durch die Tür zum Glas und komm zurück: Die Karte zeigt die Tür noch offen, zu wird sie erst, wenn du sie wieder siehst, mit einem Zeichen dort, wo die Karte falsch lag. Starte einen neuen Lauf, und der Keller ist wieder schwarz; lies die Schriftrolle, und das Glas erscheint matt durch die Wände.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "read the map scroll", de: "Schriftrolle lesen" },
    { buttons: ["b"], en: "new run", de: "neuer Lauf" },
  ],
  posterTicks: 510,

  start: fresh,

  step(w, input) {
    let fog = w.fog;
    let { from, walk, facing, scrolls, run, armed, shut, bump, scrolled } = w;
    const before = fog.memory;
    walk = Math.max(0, walk - 1);
    bump = Math.max(0, bump - 1);
    scrolled = Math.max(0, scrolled - 1);

    if (input.pressed.b) {
      // a new run: the reference wipes the memory and puts her back at the start; the scroll comes back
      fog = reduce(fog, { type: "restart" }, P);
      from = fog.player;
      walk = 0;
      scrolls = 1;
      run++;
      armed = true;
    }
    if (input.pressed.a && scrolls > 0) {
      fog = reduce(fog, { type: "scroll" }, P);
      if (fog.outcome === "ok") {
        scrolls--;
        scrolled = 40;
      }
    }
    const dx = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const dy = dx !== 0 ? 0 : (input.held.down ? 1 : 0) - (input.held.up ? 1 : 0);
    if (walk === 0 && (dx !== 0 || dy !== 0)) {
      const here = fog.player;
      fog = reduce(fog, { type: "move", dx, dy }, P);
      if (fog.outcome === "ok") {
        from = here;
        walk = STEP;
      } else if (fog.outcome === "refused") bump = 10;
      if (dx !== 0) facing = dx;
    }

    // the door: shut once she has seen the jar and cannot see the door; open again a while later
    if (shut > 0) {
      shut--;
      if (shut === 0) fog = reduce(fog, { type: "change", x: DOOR[0], y: DOOR[1], tile: "." }, P);
    } else if (armed && fogOf(fog, JAR[0], JAR[1]) === "visible" && fogOf(fog, DOOR[0], DOOR[1]) !== "visible") {
      const closed = reduce(fog, { type: "change", x: DOOR[0], y: DOOR[1], tile: "+" }, P);
      if (closed.outcome === "ok") {
        fog = closed;
        shut = REOPEN;
        armed = false;
      }
    }

    // where the memory was wrong: a cell seen now that the memory had otherwise
    const surprises = w.surprises.map((m) => ({ ...m, left: m.left - 1 })).filter((m) => m.left > 0);
    if (fog.memory !== before && !input.pressed.b) {
      fog.memory.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const old = before[y]?.[x];
          if (fog.visible[y][x] && !w.fog.visible[y]?.[x] && old !== undefined && old !== " " && old !== row[x]) surprises.push({ x, y, left: 50 });
        }
      });
    }
    return { fog, from, walk, facing, tick: w.tick + 1, scrolls, run, armed, shut, bump, scrolled, surprises };
  },

  draw(w, s) {
    fill(s, "x");
    const fog = w.fog;
    const [px, py] = at(w);
    const cols = fog.tiles[0].length;
    const rows = fog.tiles.length;
    // the big view follows her across, and the cellar fits from top to bottom
    const camX = Math.max(0, Math.min(cols * CELL - VIEW_W, Math.round((px + 0.5) * CELL - VIEW_W / 2)));
    const top = Math.floor((H - rows * CELL) / 2);
    const jolt = w.bump > 0 ? (Math.floor(w.bump / 2) % 2 === 0 ? 1 : -1) : 0;
    for (let y = 0; y < rows; y++) {
      for (let x = Math.floor(camX / CELL); x <= Math.min(cols - 1, Math.floor((camX + VIEW_W) / CELL)); x++) {
        const f = fogOf(fog, x, y);
        if (f === "unseen") continue;
        // in sight the real cell; out of sight what the memory holds, which may be out of date
        tile(s, f === "visible" ? fog.tiles[y][x] : fog.memory[y][x], f === "visible", x * CELL - camX + jolt, top + y * CELL, x, y);
      }
    }
    const jarFog = fogOf(fog, JAR[0], JAR[1]);
    if (jarFog !== "unseen") draw(s, jarFog === "visible" ? sprite("jar") : JAR_DIM, JAR[0] * CELL - camX + 1 + jolt, top + JAR[1] * CELL);
    // the light of her lantern at the edge of her sight
    const cx = (px + 0.5) * CELL - camX + jolt;
    const cy = top + (py + 0.5) * CELL;
    ring(s, cx, cy, P.sightRadius * CELL + 4, "o", true);
    draw(s, KEEPER_TOP, Math.round(cx) - 6, Math.round(cy) - 5);
    rect(s, Math.round(cx) + (w.facing > 0 ? 5 : -7), Math.round(cy) + 3, 2, 2, "w");
    // a scroll: its reach grows out from her, 12 cells, and the memory inside it is filled
    if (w.scrolled > 0) {
      ring(s, cx, cy, (P.scoutRadius * CELL * (40 - w.scrolled)) / 40, "q");
      ring(s, cx, cy, (P.scoutRadius * CELL * (40 - w.scrolled)) / 40 - 1, "v");
    }
    for (const m of w.surprises) {
      const mx = m.x * CELL - camX + 3;
      const my = top + m.y * CELL - 9 - Math.floor((50 - m.left) / 10);
      if (mx < VIEW_W - 3) {
        rect(s, mx - 1, my - 1, 5, 7, "k");
        digits(s, "!", mx, my, "y");
      }
    }

    // the minimap: what the reference's window around her says, cell by cell
    rect(s, VIEW_W, 0, W - VIEW_W, H, "k");
    const map = minimap(fog, P);
    const mx0 = VIEW_W + 2;
    const my0 = 3;
    map.forEach((row, ry) =>
      row.forEach((c, rx) => {
        const x = mx0 + rx * MINI;
        const y = my0 + ry * MINI;
        if (c.fog === "outside") {
          rect(s, x, y, MINI, MINI, "x");
          dither(s, x, y, MINI, MINI, "z");
          return;
        }
        if (c.fog === "unseen") return;
        const lit = c.fog === "visible";
        const ink = c.tile === "#" ? (lit ? "m" : "z") : c.tile === "+" ? (lit ? "o" : "t") : lit ? "c" : "n";
        rect(s, x, y, MINI, MINI, ink);
        // the doorway, open as far as the map knows: its two posts
        const cellX = fog.player[0] - P.mapRadius + rx;
        const cellY = fog.player[1] - P.mapRadius + ry;
        if (c.tile === "." && cellX === DOOR[0] && cellY === DOOR[1]) {
          rect(s, x, y, MINI, 1, lit ? "o" : "t");
          rect(s, x, y + MINI - 1, MINI, 1, lit ? "o" : "t");
        }
        if (c.player) {
          rect(s, x, y, MINI, MINI, "b");
          rect(s, x + 1, y + 1, MINI - 2, MINI - 2, "s");
        }
      }),
    );
    // the jar on the minimap, once it is known
    const jx = JAR[0] - fog.player[0] + P.mapRadius;
    const jy = JAR[1] - fog.player[1] + P.mapRadius;
    if (jarFog !== "unseen" && jx >= 0 && jy >= 0 && jx <= 2 * P.mapRadius && jy <= 2 * P.mapRadius) rect(s, mx0 + jx * MINI + 1, my0 + jy * MINI + 1, 3, 3, jarFog === "visible" ? "y" : "o");
    frame(s, mx0 - 1, my0 - 1, map.length * MINI + 2, map.length * MINI + 2, "n");

    // under the minimap: how much of the cellar is known, the scroll of this run, the jar
    const known = Math.round(explored(fog) * 100);
    panel(s, VIEW_W + 2, 92, W - VIEW_W - 4, 41, "c");
    bar(s, VIEW_W + 6, 97, 48, 7, known / 100, "b");
    digits(s, `${known}%`, VIEW_W + 58, 98, "k");
    draw(s, SCROLL, VIEW_W + 6, 110);
    rect(s, VIEW_W + 18, 113, 4, 4, "k");
    rect(s, VIEW_W + 19, 114, 2, 2, w.scrolls > 0 ? "v" : "n");
    draw(s, jarFog === "visible" ? sprite("jar") : jarFog === "remembered" ? JAR_DIM : JAR_UNSEEN, VIEW_W + 32, 110);
    draw(s, sprite("flag"), VIEW_W + 50, 107);
    digits(s, w.run, VIEW_W + 60, 113, "k");
  },

  state: (w) => phase(w.fog),

  autoplay(tick, w) {
    // [from tick, target cell, button pressed once at that tick]
    const plan: [number, Point | null, Button | null][] = [
      [0, null, null],
      [20, [12, 3], null], // through the door until the jar is in sight and the door is not: it shuts behind her
      [125, [11, 3], null], // back: the map still shows the door open, until it is in sight again
      [160, [6, 3], null], // and it really is shut: she walks into it
      [210, null, "b"], // a new run: all black again
      [225, null, "a"], // the scroll: the jar dim through the walls
      [265, [12, 3], null], // the door is open again; to the jar once more
      [380, null, "b"], // a new run while the jar is in sight
      [400, null, null],
    ];
    let i = 0;
    while (i + 1 < plan.length && tick >= plan[i + 1][0]) i++;
    const [from, target, press] = plan[i];
    if (press) return tick === from ? [press] : [];
    if (!target) return [];
    const [x, y] = w.fog.player;
    if (y !== target[1] && x === START[0]) return [target[1] > y ? "down" : "up"];
    if (x !== target[0]) return [target[0] > x ? "right" : "left"];
    if (y !== target[1]) return [target[1] > y ? "down" : "up"];
    return [];
  },
};
