/* Procedural dungeons, playable: a cellar under the meadow, floor after floor, each one dug from a
   seed while you watch. Where the rooms go, how they are joined, whether the dungeon passes its check,
   the retry from the same random sequence and the plain dungeon at the end are this blueprint's
   reference code, one `step` at a time. The beekeeper walking to the stairs, the pace of the digging
   and the deeper floors wanting their stairs farther away are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { make } from "../../kit/sprites.ts";
import { H, W, digits, digitsWidth, draw, fill, frame, panel, rect, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Params, type Room, type State, carve, distances, initialState, phase, step } from "./reference.ts";

const CELL = 5; // pixels a cell: the blueprint's 40 by 24 cells fill the stage left of the panel
const MX = 2;
const MY = 13;
const CHECK_TICKS = 24; // how long the check's flood takes to spread, for the eye
const HOLD = 24; // and how long its answer shows before the job goes on
const WALK = 2; // ticks a step of the beekeeper takes

/** The stairs on each floor want to be farther from the start: the blueprint's 25 on the first, 30
    more on each floor down. With the blueprint's own 25 no seed from 1 to 5000 ever failed its check
    (we ran them), so the retry and the plain dungeon would never show; deeper floors ask for more. */
const want = (floor: number) => DEFAULT_PARAMS.minExitDistance + 30 * (floor - 1);
const paramsOf = (floor: number): Params => ({ ...DEFAULT_PARAMS, minExitDistance: want(floor) });

interface World {
  job: State;
  floor: number;
  /** Ticks until the next step of the job. */
  wait: number;
  /** Ticks the check has been spreading. */
  checked: number;
  /** A try that failed its check, shown fading for a moment. */
  failed: { rooms: Room[]; links: [number, number][]; left: number };
  /** The beekeeper's cell once the dungeon is ready, and ticks left of her step. */
  x: number;
  y: number;
  walk: number;
  /** The rooms of this floor as they were before it was dug again: outlines the new rooms land in. */
  previous: { rooms: Room[]; attempt: number };
  restarted: boolean;
  tick: number;
}

const middle = (r: Room): [number, number] => [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)];

function dig(floor: number, previous: { rooms: Room[]; attempt: number } = { rooms: [], attempt: 0 }, tick = 0): World {
  return { job: initialState(paramsOf(floor), floor), floor, wait: 10, checked: 0, failed: { rooms: [], links: [], left: 0 }, x: -1, y: -1, walk: 0, previous, restarted: false, tick };
}

/* the beekeeper from above, small: the brim of her hat and its crown */
const KEEPER_TOP = make(`
..kkk..
.kyyyk.
kyyoyyk
kyoyoyk
kyyoyyk
.kyyyk.
..kkk..
`)[0];

/* stairs going down, from above */
const STAIRS = make(`
kkkkkkk
kmmmmmk
knnnnnk
kzzzzzk
kxxxxxk
kkkkkkk
`)[0];

/* a measure, for the distance the stairs must be away */
const RULER = make(`
k.......k
kkkkkkkkk
k.......k
`)[0];

const SEED = make(`
..g..
.ll..
.ttt.
ttttt
.ttt.
`)[0];

type S = Parameters<Demo<World>["draw"]>[1];

function cellRect(s: S, x: number, y: number, ink: Parameters<typeof rect>[5]): void {
  rect(s, MX + x * CELL, MY + y * CELL, CELL, CELL, ink);
}

/** Floor and walls from rows of "#" and "."; walls next to floor get a lit top edge. */
function drawGrid(s: S, grid: readonly string[], floor: "d" | "n" | "p"): void {
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== ".") continue;
      cellRect(s, x, y, floor);
      if (floor === "d" && scatter(x * 41 + y * 7) < 0.25) rect(s, MX + x * CELL + 1 + (x % 3), MY + y * CELL + 2, 1, 1, "c");
      if (grid[y - 1]?.[x] === "#") rect(s, MX + x * CELL, MY + y * CELL - 1, CELL, 1, "m");
    }
  });
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A dungeon seen from above is dug while you watch: rooms drop onto dark rock one by one, corridors join them from left to right, and a yellow flood spreads from the first room to check that every room can be reached. The beekeeper, a small hat, walks from the start to the stairs; on the next floor down the check fails, the rooms flash red and vanish, and new ones are dug until a try passes.",
      de: "Ein Dungeon von oben entsteht, während du zusiehst: Räume fallen nacheinander in dunklen Fels, Gänge verbinden sie von links nach rechts, und eine gelbe Flut breitet sich vom ersten Raum aus und prüft, ob jeder Raum erreichbar ist. Die Imkerin, ein kleiner Hut, geht vom Start zur Treppe; im Stockwerk darunter fällt die Prüfung durch, die Räume blinken rot und verschwinden, und neue werden gegraben, bis ein Versuch besteht.",
    },
    caption: {
      en: "The seed is the floor's number, so the same floor is always the same dungeon. 40 by 24 cells, 8 rooms that never touch. The first floor wants the stairs at least 25 steps away, as the blueprint says; each floor down here wants 30 more. A failed try goes on with the next random numbers, and after 20 failures the plain row of rooms is used.",
      de: "Der Startwert ist die Nummer des Stockwerks, also ist dasselbe Stockwerk immer derselbe Dungeon. 40 mal 24 Felder, 8 Räume, die sich nie berühren. Das erste Stockwerk will die Treppe mindestens 25 Schritte entfernt, wie der Blueprint sagt; jedes tiefere hier 30 mehr. Ein gescheiterter Versuch macht mit den nächsten Zufallszahlen weiter, und nach 20 Fehlschlägen kommt die schlichte Reihe von Räumen.",
    },
    try: {
      en: "Press dig again on any floor and watch: the same rooms drop in the same order and the stairs end up in the same place. Go down to the third floor, which wants the stairs 85 steps away on a map this size: try after try fails, the counter climbs to 20, and then the plain row of rooms appears instead of the game hanging.",
      de: "Drück auf einem Stockwerk Neu graben und sieh zu: Dieselben Räume fallen in derselben Reihenfolge, und die Treppe landet am selben Ort. Geh ins dritte Stockwerk, das die Treppe 85 Schritte entfernt will, auf einer Karte dieser Größe: Versuch um Versuch scheitert, der Zähler steigt auf 20, und dann erscheint die schlichte Reihe von Räumen, statt dass das Spiel hängen bleibt.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "walk to the stairs", de: "zur Treppe gehen" },
    { buttons: ["b"], en: "dig again, same seed", de: "neu graben, gleicher Wert" },
    { buttons: ["a"], en: "next floor down", de: "nächstes Stockwerk" },
  ],
  posterTicks: 720,

  start: () => dig(1),

  step(w, input) {
    const tick = w.tick + 1;
    // dug again: the rooms of the finished dungeon, and the try that made them, are kept as outlines
    const done = w.job.phase === "ready" && !w.job.fallback ? { rooms: w.job.rooms, attempt: w.job.attempt } : w.previous;
    if (input.pressed.b) return { ...dig(w.floor, done, tick), restarted: true };
    if (input.pressed.a) return { ...dig(w.floor + 1, undefined, tick), restarted: true };
    const params = paramsOf(w.floor);
    let { job, wait, checked, failed, x, y, walk } = w;
    failed = { ...failed, left: Math.max(0, failed.left - 1) };

    if (job.phase !== "ready") {
      if (job.phase === "checking" && checked < CHECK_TICKS + HOLD) checked += job.attempt > 2 ? 8 : 1;
      else if (--wait <= 0) {
        // later tries go faster, so twenty of them still take only a few seconds
        const quick = job.attempt > 2;
        for (let n = 0; n < (quick ? 10 : 1) && job.phase !== "ready"; n++) {
          const before = job;
          job = step(job, params);
          if (before.phase === "checking" && job.phase === "placing") failed = { rooms: before.rooms, links: before.links, left: quick ? 6 : 24 };
          if (job.phase === "checking") {
            checked = 0;
            break;
          }
          if (before.phase === "checking") break;
        }
        wait = job.phase === "placing" ? (quick ? 1 : 2) : job.phase === "linking" ? (quick ? 1 : 3) : 1;
        if (job.phase === "ready") [x, y] = middle(job.rooms[job.start]);
      }
      return { ...w, job, wait, checked, failed, x, y, walk, restarted: false, tick };
    }

    // ready: walk over the floor to the stairs
    walk = Math.max(0, walk - 1);
    const dx = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const dy = dx !== 0 ? 0 : (input.held.down ? 1 : 0) - (input.held.up ? 1 : 0);
    if (walk === 0 && (dx !== 0 || dy !== 0) && job.grid[y + dy]?.[x + dx] === ".") {
      x += dx;
      y += dy;
      walk = WALK;
    }
    const [ex, ey] = middle(job.rooms[job.exit]);
    if (x === ex && y === ey) return { ...dig(w.floor + 1, undefined, tick), restarted: true };
    return { ...w, job, failed, x, y, walk, restarted: false, tick };
  },

  draw(w, s) {
    fill(s, "x");
    const job = w.job;
    const { width, height, minExitDistance } = paramsOf(w.floor);
    // rock
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (scatter(x * 13 + y * 31 + w.floor) < 0.12) rect(s, MX + x * CELL + 1, MY + y * CELL + 2, 3, 2, "z");
    frame(s, MX - 1, MY - 1, width * CELL + 2, height * CELL + 2, "n");

    let far = -1;
    if (job.phase === "ready") {
      drawGrid(s, job.grid, "d");
      const [sx, sy] = middle(job.rooms[job.start]);
      const [ex, ey] = middle(job.rooms[job.exit]);
      far = distances(job.grid, [sx, sy])[ey][ex];
      rect(s, MX + sx * CELL - 1, MY + sy * CELL - 1, CELL + 2, CELL + 2, "l");
      draw(s, STAIRS, MX + ex * CELL - 1, MY + ey * CELL - 1);
      draw(s, KEEPER_TOP, MX + w.x * CELL - 1, MY + w.y * CELL - 1);
    } else {
      // the dungeon as far as the job has got: rooms, then corridors, then the check's flood
      const grid = carve(job.rooms, job.phase === "placing" ? [] : job.links, width, height);
      drawGrid(s, grid, "n");
      job.rooms.forEach((r, i) => frame(s, MX + r.x * CELL, MY + r.y * CELL, r.w * CELL, r.h * CELL, i === job.rooms.length - 1 && job.phase === "placing" ? "w" : "m"));
      // dug again from the same seed: the old rooms as dotted outlines, and the new ones land right in them
      for (const r of w.job.attempt === w.previous.attempt ? w.previous.rooms : []) {
        for (let px = 0; px < r.w * CELL; px += 2) {
          rect(s, MX + r.x * CELL + px, MY + r.y * CELL - 1, 1, 1, "q");
          rect(s, MX + r.x * CELL + px, MY + (r.y + r.h) * CELL, 1, 1, "q");
        }
        for (let py = 0; py < r.h * CELL; py += 2) {
          rect(s, MX + r.x * CELL - 1, MY + r.y * CELL + py, 1, 1, "q");
          rect(s, MX + (r.x + r.w) * CELL, MY + r.y * CELL + py, 1, 1, "q");
        }
      }
      if (job.phase === "checking" && job.rooms.length > 0) {
        const dist = distances(grid, middle(job.rooms[0]));
        const reach = (Math.min(w.checked, CHECK_TICKS) / CHECK_TICKS) * 90;
        dist.forEach((row, y) => row.forEach((d, x) => {
          if (d >= 0 && d <= reach) cellRect(s, x, y, d <= reach - 3 ? "o" : "y");
        }));
        if (w.checked >= CHECK_TICKS) far = Math.max(...job.rooms.map((r) => dist[middle(r)[1]][middle(r)[0]]));
      }
    }
    if (w.failed.left > 0) {
      const grid = carve(w.failed.rooms, w.failed.links, width, height);
      grid.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) if (row[x] === ".") rect(s, MX + x * CELL + 1, MY + y * CELL + 1, CELL - 2, CELL - 2, w.failed.left % 6 < 3 ? "r" : "p");
      });
    }

    // the panel: floor, seed, which try, and how far the stairs must be (and are)
    const PX = MX + width * CELL + 3;
    panel(s, PX, 2, W - PX - 2, H - 4, "c");
    draw(s, STAIRS, PX + 3, 6);
    digits(s, w.floor, PX + 13, 7, "k");
    draw(s, SEED, PX + 4, 19);
    digits(s, job.seed, PX + 13, 19, "k");
    // tries: this one of at most 20, and the plain dungeon marked when it had to be used
    const tries = `${job.attempt}/${DEFAULT_PARAMS.maxAttempts}`;
    digits(s, tries, PX + 3, 32, job.fallback ? "r" : "k");
    for (let i = 0; i < DEFAULT_PARAMS.maxAttempts; i++) rect(s, PX + 2 + (i % 10) * 3, 40 + Math.floor(i / 10) * 3, 2, 2, i < job.attempt ? (job.fallback || (i < job.attempt - 1) ? "r" : "o") : "d");
    // the stairs' distance: wanted, and found once known
    draw(s, RULER, PX + 3, 54);
    digits(s, minExitDistance, PX + 13, 53, "k");
    if (far >= 0) {
      const ok = far >= minExitDistance;
      rect(s, PX + 3, 62, digitsWidth(far) + 4, 9, "k");
      digits(s, far, PX + 5, 64, ok ? "l" : job.fallback ? "y" : "r");
    }
    // the four parts of the job, the one at work lit
    (["placing", "linking", "checking", "ready"] as const).forEach((p, i) => {
      const on = job.phase === p;
      rect(s, PX + 3 + i * 8, 78, 6, 6, on ? "b" : "d");
      if (on) rect(s, PX + 4 + i * 8, 79, 4, 4, "s");
    });
  },

  state: (w) => phase(w.job),
  restarted: (w) => w.restarted,

  autoplay(tick, w) {
    // the first floor is dug, then dug again from the same seed; then she walks down the stairs, and
    // the next floor needs three tries
    if (tick === 150) return ["b"];
    if (w.job.phase !== "ready" || tick < 290) return [];
    // walk downhill on the reference's own distances from the stairs
    const dist = distances(w.job.grid, middle(w.job.rooms[w.job.exit]));
    const here = dist[w.y][w.x];
    const ways: [Button, number, number][] = [["right", 1, 0], ["left", -1, 0], ["down", 0, 1], ["up", 0, -1]];
    for (const [button, dx, dy] of ways) if (dist[w.y + dy]?.[w.x + dx] === here - 1) return [button];
    return [];
  },
};
