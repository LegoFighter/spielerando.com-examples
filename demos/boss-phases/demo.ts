/* Boss phases, playable: a giant beetle in a cave, three phases, and the beekeeper throws pebbles at
   it and now and then a heavy rock. Where its health stops, when it changes and for how long, that
   it cannot be hurt then, that healing does not take it back and how fast it spits are this
   blueprint's reference code. The throwing, the spitting, the ducking and the snack it eats are the
   demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { type Stage, W, bar, block, digits, digitsWidth, disc, dot, draw, keycap, line, panel, pips, rect, sky } from "../../kit/stage.ts";
import type { Ink } from "../../kit/palette.ts";
import { DEFAULT_PARAMS, type State, attackSpeed, floorOf, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const KX = 40; // where the beekeeper stands
const BX = 184; // the middle of the beetle
const PEBBLE = 20; // what a pebble does: the blueprint's "ordinary hit"
const HEAVY = 110; // what the heavy rock does: the blueprint's own example of a hit past the mark
const HEAVY_WAIT = 180; // ticks before the next heavy rock can be thrown
const SPIT_EVERY = 100; // ticks between two spits at an attack speed of 1
const SNACK = 40; // what the snack in phase two heals
const DOWN_TICKS = 180; // how long the beaten beetle lies before the next one comes

interface Throw {
  x: number;
  t: number;
  heavy: boolean;
}

/** The numbers over the beetle after a hit: what it took, what it refused, what it healed. */
interface Pop {
  lines: { text: string; ink: Ink }[];
  left: number;
}

interface World {
  boss: State;
  throws: Throw[];
  spits: number[];
  /** How far the beetle is towards its next spit, 0 to 1, at the speed the reference gives. */
  load: number;
  heavyWait: number;
  throwWait: number;
  stunned: number;
  ducking: boolean;
  /** Ticks the beaten beetle has lain still. */
  down: number;
  /** The snack of phase two: 0 not yet, then ticks into the eating, -1 eaten. */
  snack: number;
  pop: Pop;
  tick: number;
  fresh: boolean;
  held: Button[];
}

const COLOURS: Record<"one" | "two" | "three", Ink> = { one: "r", two: "o", three: "v" };

/** The beetle, drawn from shapes: a shell, a head with two horns, three legs a side. */
function beetle(s: Stage, x: number, ground: number, shell: Ink, tick: number, onBack: boolean, spitting: boolean): void {
  const cy = ground - (onBack ? 10 : 17);
  const step = Math.floor(tick / 8) % 2;
  if (onBack) {
    for (let i = 0; i < 3; i++) {
      const lx = x - 12 + i * 12;
      line(s, lx, cy - 8, lx - 3 + (((tick >> 3) + i) % 3) * 3, cy - 18, "m");
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const lx = x - 14 + i * 13;
      line(s, lx, cy + 6, lx - 4 + (i % 2 === step ? 2 : 0), ground - 1, "m");
      line(s, lx + 1, cy + 6, lx - 3 + (i % 2 === step ? 2 : 0), ground - 1, "m");
    }
  }
  for (let dy = -12; dy <= 12; dy++) {
    const half = Math.round(24 * Math.sqrt(1 - (dy / 12.5) ** 2));
    rect(s, x - half, cy + dy, half * 2, 1, "k");
    if (Math.abs(dy) < 12) rect(s, x - half + 1, cy + dy, Math.max(0, half * 2 - 2), 1, shell);
  }
  rect(s, x, cy - 11, 1, 22, "k");
  rect(s, x - 14, cy - 8, 6, 2, "w");
  rect(s, x - 16, cy - 6, 3, 2, "w");
  // the head and its horns, towards the beekeeper
  const hx = x - 26;
  const hy = cy + (onBack ? -2 : 2);
  disc(s, hx, hy, 7, "k");
  disc(s, hx, hy, 6, onBack ? "e" : "m");
  if (!onBack) {
    dot(s, hx - 3, hy - 2, "w");
    dot(s, hx - 3, hy - 1, "k");
  }
  for (const dy of [0, 1]) {
    line(s, hx - 5, hy - 3 + dy, hx - 13, hy - 9 + dy, "d");
    line(s, hx - 5, hy + 3 + dy, hx - 14, hy + 1 + dy, "d");
  }
  line(s, hx - 13, hy - 9, hx - 11, hy - 12, "d");
  line(s, hx - 14, hy + 1, hx - 13, hy - 3, "d");
  if (spitting) disc(s, hx - 8, hy, 2, "q");
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper in a cave throws pebbles at a giant beetle whose health bar at the top has two marks. When the bar reaches a mark, the beetle shakes and flashes from red to amber and later to violet, and pebbles that hit it meanwhile show a grey number. It spits faster in each colour, and she ducks under the spit.",
      de: "Eine Imkerin als Pixel Art wirft in einer Höhle Kiesel auf einen Riesenkäfer, dessen Lebensbalken oben zwei Marken hat. Erreicht der Balken eine Marke, bebt der Käfer und wechselt blinkend von Rot zu Bernstein und später zu Violett, und Kiesel, die ihn dabei treffen, zeigen eine graue Zahl. In jeder Farbe spuckt er schneller, und sie duckt sich unter der Spucke weg.",
    },
    caption: {
      en: "300 health, marks at 198 and 99. A hit stops at the mark and the rest is thrown away, so even the heavy rock of 110 cannot skip a phase. The change takes 2 seconds in which nothing hurts, healing never takes the beetle back, and it spits at 1, 1.25 and 1.5 times the first speed.",
      de: "300 Leben, Marken bei 198 und 99. Ein Treffer hält an der Marke, der Rest verfällt, also kann selbst der schwere Stein mit 110 keine Phase überspringen. Der Wechsel dauert 2 Sekunden, in denen nichts trifft, Heilen bringt den Käfer nie zurück, und er spuckt mit dem 1-, 1,25- und 1,5-fachen Tempo.",
    },
    try: {
      en: "Throw the heavy rock at full health: the bar stops right at the first mark and a grey 8 shows what was thrown away. Throw pebbles while the beetle flashes: they show grey and do nothing. Watch it eat in the second phase: the bar rises past the mark, and it stays amber.",
      de: "Wirf den schweren Stein bei vollem Leben: Der Balken hält genau an der ersten Marke, und eine graue 8 zeigt, was verfallen ist. Wirf Kiesel, während der Käfer blinkt: Sie zeigen grau und bewirken nichts. Sieh zu, wie er in der zweiten Phase frisst: Der Balken steigt über die Marke, und er bleibt bernsteinfarben.",
    },
  },
  controls: [
    { buttons: ["a"], en: "throw a pebble", de: "Kiesel werfen" },
    { buttons: ["b"], en: "throw the heavy rock", de: "schweren Stein werfen" },
    { buttons: ["down"], en: "duck", de: "ducken" },
  ],
  posterTicks: 720,

  start: () => ({ boss: initialState(P), throws: [], spits: [], load: 0, heavyWait: 0, throwWait: 0, stunned: 0, ducking: false, down: 0, snack: 0, pop: { lines: [], left: 0 }, tick: 0, fresh: false, held: [] }),

  step(w, input) {
    const tick = w.tick + 1;
    const ducking = input.held.down && w.stunned === 0;
    let { heavyWait, throwWait, stunned, snack, load, down } = w;
    heavyWait = Math.max(0, heavyWait - 1);
    throwWait = Math.max(0, throwWait - 1);
    stunned = Math.max(0, stunned - 1);
    let throws = w.throws.map((t) => ({ ...t, t: t.t + (t.heavy ? 1 / 50 : 1 / 34) }));
    if (!ducking && stunned === 0) {
      if (input.pressed.a && throwWait === 0) {
        throws.push({ x: KX + 6, t: 0, heavy: false });
        throwWait = 14;
      }
      if (input.pressed.b && heavyWait === 0) {
        throws.push({ x: KX + 6, t: 0, heavy: true });
        heavyWait = HEAVY_WAIT;
      }
    }

    // what reaches the beetle this tick, and the snack it eats in phase two
    const landing = throws.filter((t) => t.t >= 1);
    throws = throws.filter((t) => t.t < 1);
    const damage = landing.reduce((sum, t) => sum + (t.heavy ? HEAVY : PEBBLE), 0);
    if (snack === 0 && phase(w.boss) === "two") snack = 1;
    else if (snack > 0) snack++;
    const heal = snack === 60 ? SNACK : 0;
    if (snack >= 60) snack = -1;

    const boss = step(w.boss, { damage, heal }, P, TICK);
    let pop: Pop = { lines: w.pop.lines, left: Math.max(0, w.pop.left - 1) };
    const lines: Pop["lines"] = [];
    if (boss.taken > 0) lines.push({ text: String(Math.round(boss.taken)), ink: "r" });
    if (boss.ignored > 0) lines.push({ text: String(Math.round(boss.ignored)), ink: "e" });
    if (heal > 0 && boss.health > w.boss.health) lines.push({ text: `+${Math.round(boss.health - w.boss.health)}`, ink: "l" });
    if (lines.length > 0) pop = { lines, left: 30 };

    // it spits at the speed the reference gives for its phase; nothing while it changes or lies beaten
    load += attackSpeed(boss, P) / SPIT_EVERY;
    let spits = w.spits.map((x) => x - 2.5).filter((x) => x > -6);
    if (load >= 1) {
      load -= 1;
      spits.push(BX - 40);
    }
    const struck = spits.find((x) => Math.abs(x - KX) < 5);
    if (struck !== undefined && !ducking) {
      spits = spits.filter((x) => x !== struck);
      stunned = 40;
    }

    // a beaten beetle lies still for a while, then a new one walks in: the demo starts over
    let fresh = false;
    let next = boss;
    if (phase(boss) === "defeated") {
      down++;
      if (down >= DOWN_TICKS) {
        next = initialState(P);
        fresh = true;
        down = 0;
        snack = 0;
        load = 0;
        spits = [];
      }
    }
    const held: Button[] = (["a", "b", "down"] as Button[]).filter((b) => input.held[b]);
    return { boss: next, throws, spits, load, heavyWait, throwWait, stunned, ducking, down, snack, pop, tick, fresh, held };
  },

  draw(w, s) {
    sky(s, "cave");
    rect(s, 0, 0, W, 8, "x");
    for (let x = 0; x < W; x += 14) rect(s, x + 4, 8, 5, 4 + ((x / 14) % 3) * 2, "x");
    block(s, 0, GROUND, W, 27, "stone");
    draw(s, sprite("torch", Math.floor(w.tick / 10)), 12, GROUND - 40);
    draw(s, sprite("torch", Math.floor(w.tick / 10) + 1), 226, GROUND - 40);

    const now = phase(w.boss);
    // while it changes it shakes and flashes between the colour it had and the one it gets
    const from = w.boss.next === "two" ? "one" : "two";
    const shell: Ink = now === "changing" ? (Math.floor(w.tick / 5) % 2 === 0 ? COLOURS[from] : COLOURS[w.boss.next]) : now === "defeated" ? "m" : COLOURS[now];
    const shake = now === "changing" ? (Math.floor(w.tick / 2) % 2 === 0 ? 1 : -1) : 0;
    beetle(s, BX + shake, GROUND, shell, w.tick, now === "defeated", w.load > 0.9);
    if (now === "changing") for (let i = 0; i < 8; i++) dot(s, BX + Math.cos(i + w.tick / 10) * 34, GROUND - 17 + Math.sin(i + w.tick / 10) * 18, "e");
    if (w.snack > 0) draw(s, sprite("mushroom"), BX - 44, GROUND - 7 - Math.floor(w.snack / 20));

    for (const x of w.spits) {
      disc(s, x, GROUND - 20, 2.5, "q");
      dot(s, x - 1, GROUND - 21, "w");
    }
    for (const t of w.throws) {
      const x = t.x + (BX - 30 - t.x) * t.t;
      const y = GROUND - 20 - Math.sin(t.t * Math.PI) * (t.heavy ? 40 : 22);
      if (t.heavy) draw(s, sprite("rock"), x - 5, y - 3);
      else disc(s, x, y, 1.5, "e");
    }

    const pose = w.ducking ? "crouch" : "stand";
    keeper(s, KX, GROUND, { pose, facing: 1, arm: w.throwWait > 8 || w.heavyWait > HEAVY_WAIT - 8 ? 2.8 : undefined, colors: w.stunned > 0 && Math.floor(w.tick / 4) % 2 === 0 ? { c: "q" } : undefined });

    if (w.pop.left > 0) w.pop.lines.forEach((l, i) => digits(s, l.text, BX - 10 - Math.floor(digitsWidth(l.text) / 2), GROUND - 54 + i * 7 - Math.floor((30 - w.pop.left) / 5), l.ink));

    // the health bar with its two marks, the phase, and how fast it spits now
    panel(s, 3, 3, 234, 22);
    const bx = 8;
    const bw = 150;
    bar(s, bx, 6, bw, 8, w.boss.health / P.maxHealth, now === "changing" ? "e" : now === "defeated" ? "m" : COLOURS[now]);
    for (const mark of ["one", "two"] as const) {
      const at = bx + 1 + Math.round(((bw - 2) * floorOf(mark, P)) / P.maxHealth);
      rect(s, at, 4, 1, 12, "k");
    }
    digits(s, Math.round(w.boss.health), bx + bw + 4, 8, "k");
    const done = now === "one" ? 1 : now === "two" ? 2 : now === "three" || now === "defeated" ? 3 : w.boss.next === "two" ? 1 : 2;
    pips(s, bx + 1, 18, 3, done, now === "changing" ? "e" : shell);
    digits(s, `x${attackSpeed(w.boss, P)}`, bx + 22, 18, "n");
    draw(s, sprite("rock"), 196, 6);
    bar(s, 196, 14, 12, 4, 1 - w.heavyWait / HEAVY_WAIT, "y");
    keycap(s, 214, 9, w.held.includes("a"));
    keycap(s, 225, 9, w.held.includes("b"));
  },

  state: (w) => phase(w.boss),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    const held: Button[] = [];
    // duck when a spit is close
    if (w.spits.some((x) => x - KX < 22 && x - KX > -4)) return ["down"];
    const now = phase(w.boss);
    const t = tick % 720;
    // the heavy rock at full health, and once more in the second phase
    if ((now === "one" && w.heavyWait === 0) || (now === "two" && w.snack === -1 && w.heavyWait === 0)) held.push("b");
    // pebbles, also a few while it changes, to show that they do nothing then
    else if (now !== "defeated" && t >= 40 && t % 20 < 3) held.push("a");
    return held;
  },
};
