/* Area of effect, playable: beetles cross the meadow towards the hives, and the beekeeper throws a
   smoke pot among them. When the smoke warns, goes off and hits again, how much each beetle takes,
   that the edge of a big beetle counts and that a beetle behind the rock takes only a share are this
   blueprint's reference code. The beetles' walk, the aiming, the rock's shadow and the bees are the
   demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { W, bar, digits, digitsWidth, dot, draw, fill, keycap, line, panel, pips, rect, ring, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, type Target, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 8; // pixels for one of the blueprint's units: the radius of 4 is 32 pixels
const TOP = 18; // the row where the meadow begins, under the hedge
const HEALTH = 100; // a beetle's health, the number the blueprint's damage is weighed against
const WALK = 0.03; // units a tick a beetle walks: the demo's own
const AIM = 0.12; // units a tick the aim moves
const HIVE_X = 26.5; // a beetle that gets this far has reached the hives
const ROCK = { x: 8, y: 8.5, r: 0.9 };
const BEATS = Math.round(P.duration / P.tickInterval);

const pot = make(`
..kkk..
.kttth.
kttttth
kthhhth
kttttth
.khhhh.
`)[0];

const boulder = make(`
....mmmmm.....
..mmmemmmmm...
.mmeemmmmmmmn.
mmmmmmmmmmnmmn
mmemmmmmmmmmmn
nmmmmmnmmmmmnn
.nnnnnnnnnnnn.
`)[0];

const bigBeetle = make(`
....kkkkkkkk....
...krrrrrrrrk...
..krrprrrrrrrkk.
.krrrrrrrrkrrrwk
.krrrrrrrrkrrrrk
.krrrrrrrrkrrrrk
..kkkkkkkkkkkkk.
..k..k..k..k....
.k..k..k..k.....
`)[0];

interface Beetle {
  id: number;
  x: number;
  y: number;
  hp: number;
  big: boolean;
  flash: number;
}

interface Pop {
  x: number;
  y: number;
  text: string;
  left: number;
  ink: "r" | "o" | "m";
}

interface World {
  zone: State;
  ax: number;
  ay: number;
  beetles: Beetle[];
  pops: Pop[];
  puffs: { x: number; y: number; left: number }[];
  nextId: number;
  wave: number;
  tick: number;
  chased: number;
  lost: number;
  /** Ticks left of the flash that shows a beat of the zone. */
  beat: number;
  /** A new zone was thrown on this tick: the end of the old one and the start of the new one are the demo's. */
  fresh: boolean;
  aHeld: boolean;
}

const px = (x: number) => Math.round(x * UNIT);
const py = (y: number) => Math.round(TOP + y * UNIT);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Bees on their way between the flowers, on the player's side: the zone is told they are allies. */
function bees(tick: number) {
  return [0, 1].map((i) => ({ id: 900 + i, x: 9 + i * 8 + Math.sin(tick / 47 + i * 2) * 5, y: 6 + Math.cos(tick / 31 + i) * 3.5 }));
}

/** Whether the rock stands between the middle of the zone and this beetle: the demo's own look along the line. */
function behindRock(zone: State, x: number, y: number): boolean {
  const dx = x - zone.cx;
  const dy = y - zone.cy;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return false;
  const along = ((ROCK.x - zone.cx) * dx + (ROCK.y - zone.cy) * dy) / length;
  if (along <= 0 || along >= length) return false;
  const side = Math.abs((ROCK.x - zone.cx) * dy - (ROCK.y - zone.cy) * dx) / length;
  return side < ROCK.r;
}

/** The rows the waves walk along, in turn: the second passes the rock. */
const ROWS = [5, ROCK.y, 11, 3];

/** A wave of beetles walking in from the left, close together; every third wave brings a big one. */
function wave(n: number, firstId: number): Beetle[] {
  const row = ROWS[n % ROWS.length];
  const count = 3 + (n % 2);
  return Array.from({ length: count }, (_, i) => ({
    id: firstId + i,
    x: -1 - i * 1.1 - scatter(n * 7 + i) * 1.2,
    y: clamp(row + (i - (count - 1) / 2) * 1.6 + (scatter(n * 13 + i) - 0.5), 1, 13),
    hp: HEALTH,
    big: n % 3 === 2 && i === 0,
    flash: 0,
  }));
}

/** A zone that is already over: the reference given one step longer than a whole zone. */
const spent = () => step(initialState(P, -20, -20), { targets: [] }, P, P.warnTime + P.duration + 1);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art meadow seen from above, with beetles walking from the left towards the hives on the right. The beekeeper throws a clay pot among them: a dashed ring warns where it will land, then smoke fills the ring and every beetle in it loses health, more in the middle than at the edge, and the number of each hit rises over it.",
      de: "Eine Wiese als Pixel Art von oben, auf der Käfer von links zu den Bienenstöcken rechts laufen. Die Imkerin wirft einen Tontopf zwischen sie: Ein gestrichelter Ring warnt, wo er landet, dann füllt Rauch den Ring, und jeder Käfer darin verliert Leben, in der Mitte mehr als am Rand, und die Zahl jedes Treffers steigt über ihm auf.",
    },
    caption: {
      en: "The ring warns for 0.8 seconds, then the smoke hits six times in 3 seconds: 30 in the middle, falling to 12 at the edge. Behind the rock a beetle takes a quarter, the bees are spared, and a big beetle is hit as soon as its edge is inside.",
      de: "Der Ring warnt 0,8 Sekunden lang, dann trifft der Rauch sechsmal in 3 Sekunden: 30 in der Mitte, zum Rand hin bis auf 12. Hinter dem Felsen bekommt ein Käfer ein Viertel ab, die Bienen bleiben verschont, und ein großer Käfer wird getroffen, sobald sein Rand drin ist.",
    },
    try: {
      en: "Put the cross right on a beetle and another one at the very edge of the ring, then throw: the one in the middle shows 30, the one at the edge about 12. Throw so the rock is between the pot and a beetle, and that beetle only takes a quarter.",
      de: "Setz das Kreuz genau auf einen Käfer und einen anderen ganz an den Rand des Rings, dann wirf: Der in der Mitte zeigt 30, der am Rand etwa 12. Wirf so, dass der Felsen zwischen Topf und Käfer liegt, dann bekommt der Käfer nur ein Viertel ab.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "aim", de: "zielen" },
    { buttons: ["a"], en: "throw the pot", de: "Topf werfen" },
  ],
  posterTicks: 549,

  start: () => ({ zone: spent(), ax: 12, ay: 6, beetles: wave(0, 1).map((b) => ({ ...b, x: b.x + 6 })), pops: [], puffs: [], nextId: 10, wave: 1, tick: 0, chased: 0, lost: 0, beat: 0, fresh: false, aHeld: false }),

  step(w, input) {
    const tick = w.tick + 1;
    const ax = clamp(w.ax + ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * AIM, 1, 25);
    const ay = clamp(w.ay + ((input.held.down ? 1 : 0) - (input.held.up ? 1 : 0)) * AIM, 0.5, 13.5);

    let beetles = w.beetles.map((b) => ({ ...b, x: b.x + WALK * (b.big ? 0.8 : 1), flash: Math.max(0, b.flash - 1) }));
    let { nextId, wave: waves, chased, lost } = w;
    if (tick % 220 === 40) {
      beetles = [...beetles, ...wave(waves, nextId)];
      nextId += 10;
      waves++;
    }

    let zone = w.zone;
    let fresh = false;
    let beat = Math.max(0, w.beat - 1);
    const pops = w.pops.map((p) => ({ ...p, left: p.left - 1, y: p.y - 0.25 })).filter((p) => p.left > 0);
    const puffs = w.puffs.map((p) => ({ ...p, left: p.left - 1 })).filter((p) => p.left > 0);

    if (input.pressed.a && phase(zone) === "over") {
      zone = initialState(P, ax, ay);
      fresh = true;
    } else {
      const targets: Target[] = [
        ...beetles.map((b) => ({ id: b.id, x: b.x, y: b.y, radius: b.big ? 1 : 0.5, covered: behindRock(zone, b.x, b.y), ally: false })),
        ...bees(tick).map((b) => ({ ...b, radius: 0.25, covered: false, ally: true })),
      ];
      const before = zone.nextTickAt;
      zone = step(zone, { targets }, P, TICK);
      if (phase(zone) !== "warning" && zone.nextTickAt > before) beat = 8;
      for (const hit of zone.hits) {
        const b = beetles.find((one) => one.id === hit.id);
        if (!b) continue;
        b.hp -= hit.damage;
        b.flash = 6;
        const covered = targets.some((t) => t.id === hit.id && t.covered);
        pops.push({ x: px(b.x), y: py(b.y) - 14, text: String(Math.round(hit.damage)), left: 26, ink: covered ? "m" : hit.damage >= 24 ? "r" : "o" });
      }
    }

    beetles = beetles.filter((b) => {
      if (b.hp <= 0) {
        chased++;
        puffs.push({ x: b.x, y: b.y, left: 18 });
        return false;
      }
      if (b.x > HIVE_X) {
        lost++;
        return false;
      }
      return true;
    });

    return { zone, ax, ay, beetles, pops, puffs, nextId, wave: waves, tick, chased, lost, beat, fresh, aHeld: input.held.a };
  },

  draw(w, s) {
    // the meadow from above, a hedge along the top, the hives on the right
    fill(s, "l");
    for (let i = 0; i < 70; i++) dot(s, Math.floor(scatter(i + 40) * W), TOP + 2 + Math.floor(scatter(i + 90) * 115), i % 3 === 0 ? "f" : "g");
    for (let i = 0; i < 9; i++) draw(s, sprite("flower"), Math.floor(scatter(i + 7) * 200), TOP + 12 + Math.floor(scatter(i + 17) * 96));
    rect(s, 0, 0, W, TOP - 2, "g");
    for (let x = 0; x < W; x += 6) rect(s, x, TOP - 3 + (x % 12 === 0 ? 1 : 0), 6, 2, "g");
    rect(s, px(HIVE_X) + 4, TOP, 2, 117, "t");
    draw(s, sprite("hive"), 222, TOP + 4);
    draw(s, sprite("hive"), 222, TOP + 100);

    // the zone: a dashed ring while it warns, smoke while it is on, thick in the middle and thin at the edge
    const now = phase(w.zone);
    const cx = px(w.zone.cx);
    const cy = py(w.zone.cy);
    const R = P.radius * UNIT;
    if (now === "warning") {
      if (Math.floor(w.tick / 6) % 2 === 0) ring(s, cx, cy, R, "r", true);
      else ring(s, cx, cy, R, "o", true);
      line(s, cx - 3, cy, cx + 3, cy, "r");
      line(s, cx, cy - 3, cx, cy + 3, "r");
    } else if (now === "active") {
      for (let y = -R; y <= R; y++) {
        for (let x = -R; x <= R; x++) {
          const d = Math.hypot(x, y) / R;
          if (d > 1) continue;
          const sx = cx + x;
          const sy = cy + y;
          // the rock's shadow: what stands there is covered, and the smoke is thin
          if (behindRock(w.zone, sx / UNIT, (sy - TOP) / UNIT)) {
            if ((sx + sy) % 2 === 0) dot(s, sx, sy, "g");
            continue;
          }
          if (d < 0.34 ? (sx + sy) % 2 === 0 : d < 0.68 ? (sx + sy) % 4 === 0 : sx % 2 === 0 && sy % 2 === 0 && (sx + sy) % 4 === 0) dot(s, sx, sy, d < 0.34 ? "w" : "e");
        }
      }
      ring(s, cx, cy, R, w.beat > 0 ? "o" : "m");
      if (w.beat > 0) ring(s, cx, cy, R - 1, "y");
    }

    draw(s, boulder, px(ROCK.x) - 7, py(ROCK.y) - 4);

    // what walks and flies in the meadow
    for (const b of w.beetles) {
      const picture = b.big ? bigBeetle : sprite("beetle", Math.floor((w.tick + b.id * 5) / 8));
      if (b.flash > 0 && b.flash % 2 === 0) continue;
      draw(s, picture, px(b.x) - Math.floor(picture.width / 2), py(b.y) - picture.height + 2);
      const bw = b.big ? 14 : 10;
      bar(s, px(b.x) - bw / 2, py(b.y) - picture.height - 3, bw, 3, b.hp / HEALTH, "r");
    }
    for (const p of w.puffs) draw(s, sprite("puff", p.left < 9 ? 1 : 0), px(p.x) - 3, py(p.y) - 6);
    for (const b of bees(w.tick)) draw(s, sprite("bee", Math.floor(w.tick / 4)), px(b.x) - 3, py(b.y) - 4, { flip: Math.cos(w.tick / 47 + (b.id - 900) * 2) < 0 });

    // the pot in the air while the ring warns, landing as the warning ends
    if (now === "warning") {
      const t = 1 - w.zone.timeLeft / P.warnTime;
      const fx = 222 + (cx - 222) * t;
      const fy = 70 + (cy - 70) * t - Math.sin(t * Math.PI) * 34;
      draw(s, pot, fx - 3, fy - 3);
    }

    keeper(s, 228, 84, { pose: "stand", facing: -1, arm: now === "warning" && w.zone.timeLeft > P.warnTime - 0.25 ? 2.6 : undefined });

    // the aim, while a new pot can be thrown
    if (now === "over") {
      const ax = px(w.ax);
      const ay = py(w.ay);
      ring(s, ax, ay, R, "n", true);
      line(s, ax - 4, ay, ax + 4, ay, "k");
      line(s, ax, ay - 4, ax, ay + 4, "k");
    }

    for (const p of w.pops) digits(s, p.text, p.x - Math.floor(digitsWidth(p.text) / 2), Math.round(p.y), p.ink);

    // what happened so far, and the zone's own clock: the warning running out, then its six beats
    panel(s, 3, 2, 64, 12);
    draw(s, sprite("beetle"), 6, 4);
    digits(s, w.chased, 20, 5, "k");
    draw(s, sprite("hive"), 34, 3);
    digits(s, w.lost, 50, 5, "r");
    if (now === "warning") {
      panel(s, 72, 2, 50, 12);
      bar(s, 75, 5, 44, 6, w.zone.timeLeft / P.warnTime, "r");
    } else if (now === "active") {
      panel(s, 72, 2, 50, 12);
      pips(s, 76, 6, BEATS, Math.round(w.zone.nextTickAt / P.tickInterval), "o");
    }
    keycap(s, W - 13, 3, w.aHeld);
  },

  state: (w) => phase(w.zone),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    if (phase(w.zone) !== "over") return [];
    // aim at the biggest bunch of beetles, a little ahead of it; a bunch by the rock gets the pot on this side of the rock
    let best: Beetle[] = [];
    for (const b of w.beetles) {
      if (b.x < 1.5 || b.x > 22) continue;
      const near = w.beetles.filter((o) => Math.hypot(o.x - b.x, o.y - b.y) < 3.5);
      if (near.length > best.length) best = near;
    }
    if (best.length < 2) return [];
    const mx = best.reduce((sum, b) => sum + b.x, 0) / best.length;
    let gy = best.reduce((sum, b) => sum + b.y, 0) / best.length;
    let gx = Math.min(24, mx + 2);
    if (Math.abs(gy - ROCK.y) < 1.5 && mx > ROCK.x - 4 && mx < ROCK.x + 2) {
      gx = ROCK.x - 1.4;
      gy = ROCK.y;
    }
    const held: ("left" | "right" | "up" | "down" | "a")[] = [];
    if (gx - w.ax > AIM) held.push("right");
    if (w.ax - gx > AIM) held.push("left");
    if (gy - w.ay > AIM) held.push("down");
    if (w.ay - gy > AIM) held.push("up");
    if (held.length === 0 && !w.aHeld) held.push("a");
    return held;
  },
};
