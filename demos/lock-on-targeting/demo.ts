/* Lock-on targeting, playable: a clearing seen from above, the beekeeper in the middle, four wasps
   flying their rounds and an apple tree whose crown blocks the view. Which wasp a press locks onto,
   what a flick of the arrows switches to, how long the lock waits for a wasp behind the tree or too
   far out, and where the lock goes when a wasp is calmed and flies home are this blueprint's
   reference code. The wasps' flight, the tree's shadow and the smoke are the demo's own. */

import { type Button, type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, bar, digits, disc, dot, draw, panel, rect, ring } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, type Target, initialState, phase, step, wrap } from "./reference.ts";

const P = DEFAULT_PARAMS;
const SCALE = 3.5; // pixels for one of the blueprint's units, so that the reach of 16 fits on the stage
const CX = 120; // where the beekeeper stands, in pixels
const CY = 76;
const TREE = { x: 10, y: 4, r: 2.2 }; // the crown that blocks the view, in units
const HIVE = { x: 27, y: 13 }; // where calmed wasps fly to, in units
const TURN = 0.045; // radians a tick the arrows turn her while nothing is locked: the demo's own
const AWAY = 330; // ticks a calmed wasp stays at the hive
const LOOP = 720;

/** The wasps' rounds: a centre, two radii, how many rounds in the loop, and where they start. */
const PATHS = [
  { cx: 0, cy: 0, rx: 8, ry: 7, k: 2, at: 0.3 },
  { cx: TREE.x, cy: TREE.y, rx: 4.2, ry: 4.2, k: 3, at: 0.55 },
  { cx: -6, cy: -2, rx: 13, ry: 5, k: 1, at: 0.0 },
  { cx: -9, cy: 8, rx: 3, ry: 2.5, k: 4, at: 0.2 },
];

interface World {
  lock: State;
  aim: number;
  tick: number;
  /** For each wasp, the tick it was calmed, or -1 while it flies its round. */
  calmed: number[];
  /** Wasps calmed so far. */
  score: number;
  /** Ticks left of the smoke cloud on its way, and where it goes. */
  smoke: { left: number; x: number; y: number };
  held: { lock: boolean; left: boolean; right: boolean };
}

function pathAt(i: number, tick: number) {
  const p = PATHS[i];
  const a = (p.at + (p.k * tick) / LOOP) * Math.PI * 2 * (i % 2 === 0 ? 1 : -1);
  return { x: p.cx + Math.cos(a) * p.rx, y: p.cy + Math.sin(a) * p.ry, dir: Math.sin(a) * (i % 2 === 0 ? -1 : 1) * Math.sign(p.rx) };
}

/** A clear line from the beekeeper to a point: the tree's crown is not in the way. */
function clear(x: number, y: number): boolean {
  const len = Math.hypot(x, y);
  const along = (TREE.x * x + TREE.y * y) / (len * len);
  if (along <= 0 || along >= 1) return true;
  return Math.hypot(TREE.x - x * along, TREE.y - y * along) > TREE.r;
}

/** The wasps that are there now, as the blueprint's targets. A calmed one is gone. */
function targetsAt(w: World, tick: number): Target[] {
  const out: Target[] = [];
  PATHS.forEach((_, i) => {
    if (w.calmed[i] >= 0) return;
    const p = pathAt(i, tick);
    out.push({ id: i + 1, x: p.x, y: p.y, visible: clear(p.x, p.y) });
  });
  return out;
}

const toScreen = (x: number, y: number) => ({ x: CX + x * SCALE, y: CY - y * SCALE });
const bearingTo = (t: { x: number; y: number }) => Math.atan2(t.y, t.x);

/** Where a calmed wasp is drawn: on its way to the hive, inside it, then on its way back. */
function homeward(i: number, w: World) {
  const since = w.tick - w.calmed[i];
  const from = pathAt(i, w.calmed[i]);
  const back = pathAt(i, w.calmed[i] + AWAY);
  if (since < 50) {
    const s = since / 50;
    return { x: from.x + (HIVE.x - from.x) * s, y: from.y + (HIVE.y - from.y) * s + Math.sin(s * Math.PI) * 3, shown: true };
  }
  if (since > AWAY - 50) {
    const s = (since - (AWAY - 50)) / 50;
    return { x: HIVE.x + (back.x - HIVE.x) * s, y: HIVE.y + (back.y - HIVE.y) * s, shown: true };
  }
  return { x: HIVE.x, y: HIVE.y, shown: false };
}

function drawCone(s: Stage, aim: number) {
  const cone = (P.coneHalfAngle * Math.PI) / 180;
  for (const side of [-1, 1]) {
    const a = aim + side * cone;
    for (let r = 4; r <= P.lockRange; r += 0.7) {
      const p = toScreen(Math.cos(a) * r, Math.sin(a) * r);
      dot(s, p.x, p.y, "g");
    }
  }
  for (let r = 3; r <= P.lockRange; r += 1.6) {
    const p = toScreen(Math.cos(aim) * r, Math.sin(aim) * r);
    dot(s, p.x, p.y, "k");
  }
  const tip = toScreen(Math.cos(aim) * (P.lockRange + 0.8), Math.sin(aim) * (P.lockRange + 0.8));
  disc(s, tip.x, tip.y, 1.5, "k");
}

/** Corners of a sight around a wasp. */
function sight(s: Stage, x: number, y: number, ink: "r" | "o", open: number) {
  const r = 8 + open;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = Math.round(x + sx * r);
    const cy = Math.round(y + sy * (r - 2));
    rect(s, Math.min(cx, cx - sx * 3), cy, 4, 1, ink);
    rect(s, cx, Math.min(cy, cy - sy * 3), 1, 4, ink);
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A clearing seen from above: a pixel art beekeeper in the middle, four wasps flying rounds, an apple tree and a hive. A red sight sits on one wasp and her aim follows it; when that wasp flies behind the tree the sight turns orange and a small bar runs, and it turns red again when the wasp comes out. A puff of smoke sends a wasp home, and the sight jumps to the nearest one.",
      de: "Eine Lichtung von oben: eine Imkerin als Pixel Art in der Mitte, vier Wespen, die ihre Runden fliegen, ein Apfelbaum und ein Bienenstock. Ein rotes Visier sitzt auf einer Wespe, und ihr Blick folgt ihr; fliegt die Wespe hinter den Baum, wird das Visier orange und ein kleiner Balken läuft, und es wird wieder rot, wenn sie hervorkommt. Ein Rauchstoß schickt eine Wespe heim, und das Visier springt zur nächsten.",
    },
    caption: {
      en: "A press locks the wasp in the wedge that weighs best: nearer counts, but so does closer to where she looks. The lock reaches 12 units, holds a wasp out to 16, and waits 1.5 seconds for one behind the tree or too far out before it lets go. A wasp that is gone never keeps the sight.",
      de: "Ein Druck rastet die Wespe im Keil ein, die am besten abschneidet: Näher zählt, aber auch näher an ihrer Blickrichtung. Einrasten geht bis 12 Einheiten, gehalten wird eine Wespe bis 16, und hinter dem Baum oder zu weit draußen wartet die Sicht 1,5 Sekunden, bevor sie loslässt. Eine Wespe, die weg ist, behält das Visier nie.",
    },
    try: {
      en: "Lock onto the wasp that circles the tree and wait: behind the crown the sight turns orange but stays, because it comes back within 1.5 seconds. Lock the far wasp on the left and watch it fly out past the outer ring: then the sight lets go. Hold an arrow while locked: the sight moves one wasp, not all of them.",
      de: "Rast auf die Wespe ein, die um den Baum kreist, und warte: Hinter der Krone wird das Visier orange, bleibt aber, weil sie innerhalb von 1,5 Sekunden zurückkommt. Rast auf die ferne Wespe links ein und sieh zu, wie sie über den äußeren Ring hinausfliegt: Dann lässt das Visier los. Halte einen Pfeil, während du eingerastet bist: Das Visier wandert eine Wespe weiter, nicht alle.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "turn, or switch wasp", de: "drehen oder wechseln" },
    { buttons: ["a"], en: "lock on, let go", de: "einrasten, loslassen" },
    { buttons: ["b"], en: "smoke the locked wasp", de: "Wespe ausräuchern" },
  ],
  posterTicks: LOOP,

  start: () => ({ lock: initialState(), aim: bearingTo(pathAt(1, 0)), tick: 0, calmed: [-1, -1, -1, -1], score: 0, smoke: { left: 0, x: 0, y: 0 }, held: { lock: false, left: false, right: false } }),

  step(w, input) {
    const tick = w.tick + 1;
    // calmed wasps come back from the hive after a while
    const calmed = w.calmed.map((at) => (at >= 0 && tick - at >= AWAY ? -1 : at));
    let next: World = { ...w, tick, calmed };
    let targets = targetsAt(next, tick);
    let { score } = w;
    let smoke = { ...w.smoke, left: Math.max(0, w.smoke.left - 1) };

    // smoke on the locked wasp sends it home: it is gone from the list from this tick on
    if (input.pressed.b && phase(w.lock) === "locked" && w.lock.targetId !== null) {
      const i = w.lock.targetId - 1;
      const at = pathAt(i, tick);
      calmed[i] = tick;
      score++;
      smoke = { left: 14, x: at.x, y: at.y };
      next = { ...next, calmed };
      targets = targetsAt(next, tick);
    }

    const locked = phase(w.lock) !== "free";
    // free: the arrows turn her; locked: they flick the sight
    let aim = w.aim;
    if (!locked) aim = wrap(aim + ((input.held.left ? 1 : 0) - (input.held.right ? 1 : 0)) * TURN);
    const switchDir: -1 | 0 | 1 = locked ? (input.held.left && !input.held.right ? 1 : input.held.right && !input.held.left ? -1 : 0) : 0;
    const lock = step(w.lock, { lockHeld: input.held.a, switchDir, aim, player: { x: 0, y: 0 }, targets }, P, TICK);
    // her eyes follow a wasp she is locked on and can see
    const held = targets.find((t) => t.id === lock.targetId);
    if (held && phase(lock) === "locked") aim = bearingTo(held);
    return { ...next, lock, aim, score, smoke, held: { lock: input.held.a, left: input.held.left, right: input.held.right } };
  },

  draw(w, s) {
    // the meadow from above
    rect(s, 0, 0, W, H, "f");
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(((i * 97) % 233) + 3);
      const y = Math.floor(((i * 61) % 127) + 4);
      dot(s, x, y, i % 3 === 0 ? "l" : "c");
      if (i % 9 === 0) draw(s, sprite("flower"), x, y);
    }
    // the reach: a wasp can be locked inside the solid ring and held inside the dotted one
    ring(s, CX, CY, P.lockRange * SCALE, "l");
    ring(s, CX, CY, P.breakRange * SCALE, "l", true);
    // the hive
    const hive = toScreen(HIVE.x, HIVE.y);
    draw(s, sprite("hive"), hive.x - 7, hive.y - 5);
    // the tree's shadow on the grass behind it, where nothing can be seen
    const t = toScreen(TREE.x, TREE.y);
    const back = Math.atan2(TREE.y, TREE.x);
    for (let r = Math.hypot(TREE.x, TREE.y); r < P.breakRange + 1; r += 0.5) {
      const spread = (TREE.r * r) / Math.hypot(TREE.x, TREE.y);
      for (let o = -spread; o <= spread; o += 0.5) {
        const p = toScreen(Math.cos(back) * r - Math.sin(back) * o, Math.sin(back) * r + Math.cos(back) * o);
        if (p.x >= 0 && p.x < W && p.y >= 0 && p.y < H && (Math.round(p.x) + Math.round(p.y)) % 2 === 0) dot(s, p.x, p.y, "l");
      }
    }

    const state = phase(w.lock);
    if (state === "free") drawCone(s, w.aim);
    else {
      // a line to the locked wasp, when it can be seen
      const target = targetsAt(w, w.tick).find((x) => x.id === w.lock.targetId);
      if (target && state === "locked") {
        const p = toScreen(target.x, target.y);
        for (let i = 2; i < 12; i++) dot(s, CX + ((p.x - CX) * i) / 12, CY + ((p.y - CY) * i) / 12, "p");
      }
    }

    keeper(s, CX, CY + 12, { pose: "stand", facing: Math.cos(w.aim) >= 0 ? 1 : -1, arm: w.smoke.left > 0 ? 1.6 : undefined });

    // the wasps, and the calmed ones on their way home
    PATHS.forEach((_, i) => {
      let x: number;
      let y: number;
      let flip: boolean;
      if (w.calmed[i] >= 0) {
        const h = homeward(i, w);
        if (!h.shown) return;
        x = h.x;
        y = h.y;
        flip = false;
      } else {
        const p = pathAt(i, w.tick);
        x = p.x;
        y = p.y;
        flip = p.dir < 0;
      }
      const at = toScreen(x, y);
      draw(s, sprite("wasp", Math.floor(w.tick / 4) + i), at.x - 5, at.y - 3, { flip });
    });

    // the tree's crown over everything on the ground
    disc(s, t.x + 1, t.y + 2, TREE.r * SCALE + 1, "g");
    disc(s, t.x, t.y, TREE.r * SCALE, "g");
    disc(s, t.x - 2, t.y - 2, TREE.r * SCALE - 3, "l");
    draw(s, sprite("apple"), t.x - 3, t.y - 4);

    // the sight: red while locked, orange and blinking while it waits, with the time it still waits
    if (state !== "free" && w.lock.targetId !== null) {
      const i = w.lock.targetId - 1;
      const p = pathAt(i, w.tick);
      const at = toScreen(p.x, p.y);
      if (state === "locked") sight(s, at.x, at.y, "r", 0);
      else {
        if (Math.floor(w.tick / 6) % 2 === 0) sight(s, at.x, at.y, "o", 1);
        bar(s, at.x - 8, at.y + 9, 16, 4, 1 - w.lock.lostFor / P.graceTime, "o");
      }
    }
    if (w.smoke.left > 0) {
      const k = 1 - w.smoke.left / 14;
      const p = toScreen(w.smoke.x * k, w.smoke.y * k);
      draw(s, sprite("puff", k > 0.6 ? 1 : 0), p.x - 3, p.y - 2);
    }

    // wasps sent home so far
    panel(s, 3, 3, 30, 13);
    draw(s, sprite("wasp"), 5, 7);
    digits(s, w.score, 19, 7, "k");
  },

  state: (w) => phase(w.lock),

  autoplay(tick, w) {
    const t = tick % LOOP;
    const state = phase(w.lock);
    const turnTo = (i: number): Button[] => {
      const p = pathAt(i, w.tick);
      const off = wrap(bearingTo(p) - w.aim);
      return Math.abs(off) < TURN ? [] : off > 0 ? ["left"] : ["right"];
    };
    const lockOn = (): Button[] => (state === "free" ? ["a"] : []);
    // the wasp round the tree: turn to it, lock on, and keep it while it passes behind the crown
    if (t < 20) return turnTo(1);
    if (between(t, 20, 24)) return lockOn();
    if (t < 150) return [];
    // hold an arrow: the sight moves one wasp only
    if (between(t, 150, 180)) return ["right"];
    if (t < 190) return [];
    // smoke the wasp in the sight: it is gone, and the sight takes the nearest one
    if (between(t, 190, 194)) return ["b"];
    if (t < 222) return [];
    // over to the far wasp on the left, which then flies out past the outer ring
    if (between(t, 222, 230)) return w.lock.targetId === 3 ? [] : ["left"];
    if (t < 380) return [];
    // free again: turn back to the tree, lock on, and let go with a second press
    if (t < 600 && state === "free") {
      const turn = turnTo(1);
      return turn.length > 0 ? turn : t % 8 < 4 ? ["a"] : [];
    }
    if (between(t, 640, 644)) return state === "free" ? [] : ["a"];
    if (t >= 650) return turnTo(1);
    return [];
  },
};
