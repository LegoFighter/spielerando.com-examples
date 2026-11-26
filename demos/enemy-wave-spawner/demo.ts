/* Enemy wave spawner, playable: wasps leave a nest in the tree in waves and fly for the hives, and
   the beekeeper calms them with puffs of smoke. When a break ends, how many wasps a wave has, when
   the next one may leave the nest, how many may be out at once, when a wave counts as over and when
   the game is won are this blueprint's reference code. The flying, the smoke and the hives are the
   demo's own.

   The blueprint's break is 8 seconds and there are five waves. So that all of them fit on a page,
   the demo's own clock runs six times as fast: each tick of 1/60 s hands the reference 0.1 seconds.
   Nothing reads the real clock. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, disc, draw, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step, waveSize } from "./reference.ts";

const FAST = 6; // the demo's clock: seconds of the blueprint on each real second
const DT = TICK * FAST;
const GROUND = 112;
const NEST = { x: 216, y: 78 };
const HIVES = [12, 30, 48];
const SPEED = 2; // pixels a tick a wasp flies: the demo's own
const REACH = 18; // how far a puff of smoke reaches from its middle
const COOLDOWN = 14; // ticks between two puffs
const CHEERS = 26; // ticks of joy after the last wave, before a new game starts

const NEST_PICTURE = make(`
...kk...
..keek..
.kemmek.
kemeemek
kmmeemmk
kemmmmek
kmeeeemk
.kmmmmk.
..kmmk..
...kk...
`)[0];
const SMOKER = make(`
..e..
.kmk.
kmmmk
kmmmk
.kkk.
`)[0];

interface Wasp {
  id: number;
  x: number;
  y: number;
}

interface World {
  waves: State;
  tick: number;
  x: number;
  facing: number;
  walk: number;
  wasps: Wasp[];
  nextId: number;
  /** Ticks until she can puff again. */
  cooldown: number;
  /** The last puff: where, and how many ticks ago (it fades). */
  puff: { x: number; y: number; age: number };
  /** Wasps that fell asleep, where, and how long they still show. */
  falling: { x: number; y: number; left: number }[];
  cheer: number;
  restart: boolean;
}

const fresh = (): World => ({ waves: initialState(DEFAULT_PARAMS), tick: 0, x: 150, facing: 1, walk: 0, wasps: [], nextId: 0, cooldown: 0, puff: { x: 0, y: 0, age: 99 }, falling: [], cheer: 0, restart: false });

/** Where a wasp heads for: a place over the hives, its own one, so that they buzz around them. */
function goal(id: number, tick: number): { x: number; y: number } {
  const hive = HIVES[id % HIVES.length];
  return { x: hive + 6 + Math.cos(tick / 17 + id) * 10, y: GROUND - 26 + Math.sin(tick / 11 + id * 2) * 9 };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper with a smoker guards three hives in a meadow. Wasps leave a grey nest in a tree one after another and fly towards the hives, and her puffs of smoke send them to sleep. Between the waves a bar counts down; each wave has more wasps, until the fifth is calmed and stars rise over her.",
      de: "Eine Imkerin als Pixel Art bewacht mit ihrem Smoker drei Bienenstöcke auf einer Wiese. Wespen verlassen nacheinander ein graues Nest in einem Baum und fliegen auf die Stöcke zu, und ihre Rauchwolken schicken sie schlafen. Zwischen den Wellen zählt ein Balken herunter; jede Welle hat mehr Wespen, bis die fünfte beruhigt ist und Sterne über ihr aufsteigen.",
    },
    caption: {
      en: "Here the clock runs six times fast: the 8 second break takes a little over one. Five waves of 4, 6, 8, 10 and 12 wasps leave the nest 0.6 seconds apart, never more than 12 out at once. A wave not cleared after 90 seconds lets the next one start anyway, except the last.",
      de: "Die Uhr läuft hier sechsmal so schnell: Die Pause von 8 Sekunden dauert gut eine. Fünf Wellen mit 4, 6, 8, 10 und 12 Wespen verlassen das Nest im Abstand von 0,6 Sekunden, nie mehr als 12 gleichzeitig. Eine Welle, die nach 90 Sekunden nicht geschafft ist, lässt die nächste trotzdem starten, außer der letzten.",
    },
    try: {
      en: "Calm the first wasps as soon as they leave the nest: the wave goes on until all of its wasps are out, even when none is left flying. Then do nothing for a while: after the time limit the next wave comes anyway, and once 12 wasps buzz around the hives, the rest wait in the nest.",
      de: "Beruhige die ersten Wespen gleich am Nest: Die Welle geht weiter, bis alle ihre Wespen draußen sind, auch wenn gerade keine mehr fliegt. Dann tu eine Weile nichts: Nach der Zeitgrenze kommt die nächste Welle trotzdem, und sobald 12 Wespen um die Stöcke schwirren, warten die übrigen im Nest.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "puff smoke", de: "Rauch pusten" },
  ],
  posterTicks: 720, // the fifth wave is calmed and a new game starts on tick 719: a loop without a jump

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    if (w.cheer > 0) {
      if (w.cheer >= CHEERS) return { ...fresh(), restart: true };
      return { ...w, tick, cheer: w.cheer + 1, puff: { ...w.puff, age: w.puff.age + 1 }, falling: w.falling.map((f) => ({ ...f, y: f.y + 1, left: f.left - 1 })).filter((f) => f.left > 0), restart: false };
    }
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(8, Math.min(W - 8, w.x + move));
    const facing = move !== 0 ? move : w.facing;

    // a puff of smoke in front of her puts every wasp in reach to sleep
    let { cooldown, puff } = w;
    let wasps = w.wasps;
    let falling = w.falling.map((f) => ({ ...f, y: f.y + 1, left: f.left - 1 })).filter((f) => f.left > 0);
    let killed = 0;
    if (input.pressed.a && cooldown === 0) {
      puff = { x: x + facing * 14, y: GROUND - 22, age: 0 };
      cooldown = COOLDOWN;
      const hit = wasps.filter((b) => Math.hypot(b.x - puff.x, b.y - puff.y) < REACH);
      killed = hit.length;
      wasps = wasps.filter((b) => !hit.includes(b));
      falling = [...falling, ...hit.map((b) => ({ x: b.x, y: b.y, left: 24 }))];
    } else puff = { ...puff, age: puff.age + 1 };
    cooldown = Math.max(0, cooldown - 1);

    const waves = step(w.waves, { killed }, DEFAULT_PARAMS, DT);
    // the reference says how many leave the nest on this tick
    let nextId = w.nextId;
    for (let i = 0; i < waves.spawned; i++) wasps = [...wasps, { id: nextId + i, x: NEST.x, y: NEST.y + 8 }];
    nextId += waves.spawned;
    // each one flies for its place over the hives
    wasps = wasps.map((b) => {
      const g = goal(b.id, tick);
      const dx = g.x - b.x;
      const dy = g.y - b.y;
      const d = Math.hypot(dx, dy);
      const v = d > 30 ? SPEED : SPEED * 0.6;
      return d < 0.5 ? b : { ...b, x: b.x + (dx / d) * Math.min(v, d), y: b.y + (dy / d) * Math.min(v, d) + Math.sin(tick / 6 + b.id) * 0.4 };
    });
    const cheer = phase(waves) === "won" ? 1 : 0;
    return { waves, tick, x, facing, walk: stepPhase(w.walk, move), wasps, nextId, cooldown, puff, falling, cheer, restart: false };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    for (const hx of HIVES) draw(s, sprite("hive"), hx, GROUND - 10);
    draw(s, sprite("flower"), 74, GROUND - 7);
    draw(s, sprite("flower"), 100, GROUND - 7);
    // the tree with the nest
    rect(s, 222, 40, 6, GROUND - 40, "t");
    rect(s, 214, NEST.y - 8, 9, 2, "t");
    for (let i = 0; i < 5; i++) disc(s, 210 + i * 8, 30 + (i % 2) * 4, 10, "g");
    draw(s, NEST_PICTURE, NEST.x - 4, NEST.y - 6);

    // in a break the hives' own bees come out; while wasps are about they stay in
    if (w.waves.mode === "rest" || w.waves.mode === "won") {
      for (let i = 0; i < 4; i++) {
        const t = w.tick / 25 + i * 1.7;
        draw(s, sprite("bee", Math.floor(w.tick / 3) + i), HIVES[i % 3] + 4 + Math.cos(t * (1 + (i % 3) * 0.25)) * 16, GROUND - 24 + Math.sin(t * 1.6) * 8, { flip: Math.sin(t) > 0 });
      }
    }
    for (const f of w.falling) draw(s, recolor(sprite("wasp", 0), { y: "m", s: "e" }), f.x - 5, f.y - 3);
    for (const b of w.wasps) draw(s, sprite("wasp", Math.floor((w.tick + b.id * 3) / 4)), b.x - 5, b.y - 3, { flip: true });

    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: "walk", arm: w.cheer > 0 ? Math.PI - 0.3 : 1.6 });
    if (w.cheer === 0) draw(s, SMOKER, w.x + w.facing * 6 - 2, GROUND - 18, { flip: w.facing < 0 });
    if (w.puff.age < 14) {
      const r = 3 + w.puff.age * 0.8;
      for (let i = 0; i < 5; i++) disc(s, w.puff.x + Math.cos(i * 1.3) * r * 0.7, w.puff.y + Math.sin(i * 1.3) * r * 0.5, Math.max(1, r * 0.4 - w.puff.age * 0.12), w.puff.age < 8 ? "w" : "e");
    }
    if (w.cheer > 0) for (let i = 0; i < 3; i++) draw(s, sprite("star"), w.x - 14 + i * 11, GROUND - 36 - ((w.cheer + i * 5) % 12));

    // the waves so far, and the one under way
    const ws = w.waves;
    const p = DEFAULT_PARAMS;
    panel(s, 3, 3, 34, 11);
    pips(s, 6, 6, p.totalWaves, ws.wave, ws.mode === "won" ? "g" : "o", "d", 3);
    // how many are out, of the most there may be
    panel(s, 40, 3, 50, 11);
    draw(s, sprite("wasp", 0), 42, 5);
    const out = `${ws.alive}/${p.maxAlive}`;
    digits(s, out, 56, 6, ws.alive >= p.maxAlive ? "r" : "k");
    // the break, or the wave: who has left the nest, and the wave's time limit
    panel(s, 94, 3, 143, 11);
    if (ws.mode === "rest") {
      draw(s, sprite("hive"), 96, 4, {});
      bar(s, 114, 5, 100, 7, ws.restLeft / p.restTime, "l");
      const left = Math.ceil(ws.restLeft - 1e-9);
      digits(s, left, 230 - digitsWidth(left), 6, "k");
    } else if (ws.mode !== "won") {
      const size = waveSize(ws.wave, p);
      pips(s, 98, 6, size, size - ws.toSpawn, "y", "n", 3);
      const last = ws.wave >= p.totalWaves;
      if (ws.mode === "fight" && !last) bar(s, 98 + size * 5 + 4, 6, 230 - (98 + size * 5 + 4), 4, ws.waveTime / p.fightTimeout, "r");
    } else draw(s, sprite("star"), 162, 5);
  },

  state: (w) => phase(w.waves),
  restarted: (w) => w.restart,

  autoplay(_tick, w) {
    if (w.cheer > 0) return [];
    // wait between the nest and the hives, facing the nest, and puff at every wasp that comes into reach
    if (Math.abs(w.x - 168) > 0.5) return [w.x < 168 ? "right" : "left"];
    const reach = w.wasps.some((b) => Math.hypot(b.x - (w.x + 14), b.y - (GROUND - 22)) < REACH - 3);
    return reach && w.cooldown === 0 ? ["a"] : [];
  },
};
