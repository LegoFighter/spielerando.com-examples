/* Threat and aggro, playable: three beekeepers against one big beetle on a sandy clearing. You are
   the one with the shield in front; the one in pink strikes on her own, the one in green heals.
   Whom the beetle goes for, when a rival has pulled far enough ahead, the moment it needs to turn,
   what a taunt does and how threat fades are this blueprint's reference code. The hits, the hearts,
   the healing and the beetle's walk are the demo's own. The columns at the top are the threat of
   each beekeeper; the dashed line is how far a rival must climb to pull the beetle away. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite, turned } from "../../kit/sprites.ts";
import { type Pixels, type Stage, H, W, bar, block, digits, digitsWidth, dot, draw, frame, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const HOME = 200; // where the beetle waits while nobody has drawn it
const CREW = [
  { x: 118, hearts: 5, colors: {}, damage: 10 }, // you: the shield, hits when you press
  { x: 80, hearts: 3, colors: { c: "p" }, damage: 14 }, // pink: strikes every STRIKE_EVERY ticks
  { x: 42, hearts: 3, colors: { c: "l", b: "g" }, damage: 0 }, // green: heals
] as const;
const STRIKE_EVERY = 40;
const HEAL_EVERY = 90;
const HEAL = 16; // what a heal is worth; half of it counts as threat
const BITE_EVERY = 50; // ticks between two bites of the beetle once it stands at its target
const BEETLE_HP = 260;
const TAUNT_WAIT = 300; // ticks before you can taunt again: the demo's own
const BACK_UP = 240; // ticks a fallen beekeeper needs to get up
const SWING = 15; // ticks between two of your own hits

/** The big beetle, facing right: a long shell and strong jaws. */
const BEETLE: Pixels[] = make(`
.........kkkkkkkkk.........
......kkkggggggggkkk.......
....kkgggllgggggggggkk.....
...kggglllgggggggggggk.....
..kgggllgggggggggggggkkkk..
..kggggggggggggggggggknnnk.
.kgggggggggggggggggggknnwkk
.kgggggggggggggggggggknnnk.
.kkkkkkkkkkkkkkkkkkkkkkkkk.
..k...k...k...k...k........
.k...k...k...k...k.........

.........kkkkkkkkk.........
......kkkggggggggkkk.......
....kkgggllgggggggggkk.....
...kggglllgggggggggggk.....
..kgggllgggggggggggggkkkk..
..kggggggggggggggggggknnnkk
.kgggggggggggggggggggknnwk.
.kgggggggggggggggggggknnnkk
.kkkkkkkkkkkkkkkkkkkkkkkkk.
...k...k...k...k...k.......
....k...k...k...k...k......
`);

const DOWN_ARROW = recolor(turned(sprite("arrow"), 2), { k: "r" });

interface World {
  aggro: State;
  tick: number;
  /** Ticks since this beetle came. */
  round: number;
  hearts: number[];
  /** Ticks until each fallen beekeeper is up again, 0 for the ones standing. */
  down: number[];
  beetleX: number;
  beetleHp: number;
  /** Ticks since the beetle last bit, and ticks left of your own swing and of the wait before a new taunt. */
  bite: number;
  swing: number;
  tauntWait: number;
  /** A short flash over whoever just did something: hit, heal or bite. */
  flash: number[];
  driven: number;
  /** Ticks left before the next beetle comes, after one was driven off. */
  pause: number;
  fresh: boolean;
}

const alive = (w: World) => w.down.map((d) => d === 0);

function begin(w: World | null): World {
  return {
    aggro: initialState(CREW.length),
    tick: w ? w.tick : 0,
    round: 0,
    hearts: CREW.map((c) => c.hearts),
    down: CREW.map(() => 0),
    beetleX: HOME,
    beetleHp: BEETLE_HP,
    bite: 0,
    swing: 0,
    tauntWait: 0,
    flash: CREW.map(() => 0),
    driven: w ? w.driven : 0,
    pause: 0,
    fresh: w !== null,
  };
}

function drawThreat(s: Stage, w: World) {
  const left = 76;
  const top = 3;
  const tall = 30;
  panel(s, left, top, 88, tall + 16);
  const threat = w.aggro.threat;
  const scale = Math.max(40, ...threat.map((t) => t * 1.15), (w.aggro.target >= 0 ? threat[w.aggro.target] * P.switchMargin : 0) * 1.1);
  const base = top + tall + 2;
  threat.forEach((t, i) => {
    // in the order they stand, left to right, each with a strip of her colour
    const x = left + 8 + (CREW.length - 1 - i) * 28;
    rect(s, x, base, 14, 2, (["b", "p", "g"] as const)[i]);
    const h = Math.round((t / scale) * tall);
    rect(s, x, top + 3, 14, tall - 1, "d");
    rect(s, x, base - h, 14, h, i === w.aggro.target ? "r" : "m");
    if (w.down[i] > 0) frame(s, x, top + 3, 14, tall - 1, "n");
    const text = String(Math.round(t));
    digits(s, text, x + 7 - Math.floor(digitsWidth(text) / 2), base + 4, "k");
  });
  // the line a rival must pass: the target's threat times the margin
  if (w.aggro.target >= 0 && phase(w.aggro) !== "taunted") {
    const y = base - Math.round(((threat[w.aggro.target] * P.switchMargin) / scale) * tall);
    for (let x = left + 3; x < left + 85; x += 3) dot(s, x, y, "k");
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "Three pixel art beekeepers face a big green beetle on a sandy clearing: one with a shield in front, one in pink who strikes, one in green who heals. Columns at the top show each one's threat and a dashed line how far a rival must climb. When the pink column passes the line the beetle stops, turns and goes for her; a taunt from the shield pulls it back for a while.",
      de: "Drei Imkerinnen als Pixel Art stehen auf einer sandigen Lichtung einem großen grünen Käfer gegenüber: eine mit Schild vorne, eine in Rosa, die zuschlägt, eine in Grün, die heilt. Säulen oben zeigen die Bedrohung jeder einzelnen, eine gestrichelte Linie, wie weit eine Rivalin steigen muss. Überholt die rosa Säule die Linie, hält der Käfer an, dreht sich und geht auf sie los; ein Spott von der Schildträgerin holt ihn eine Weile zurück.",
    },
    caption: {
      en: "Every hit adds its damage to the hitter's threat, a heal half of what it heals, and all threat fades by 2 a second. The beetle goes for the highest, but a rival must pass the target by a tenth, and the beetle then needs 0.4 seconds to turn. A taunt holds it for 3 seconds and lifts the taunter to the top.",
      de: "Jeder Treffer zählt seinen Schaden zur Bedrohung der Angreiferin, eine Heilung die Hälfte dessen, was sie heilt, und alle Bedrohung sinkt um 2 pro Sekunde. Der Käfer geht auf die höchste los, doch eine Rivalin muss das Ziel um ein Zehntel überholen, und dann braucht der Käfer 0,4 Sekunden zum Drehen. Ein Spott hält ihn 3 Sekunden und hebt die Spötterin an die Spitze.",
    },
    try: {
      en: "Hit once and stop: the pink one's column climbs past the dashed line, the beetle turns and goes for her. Taunt: it comes back to you at once and stays for 3 seconds, however hard she hits. Keep hitting during the taunt, and when it ends the beetle stays with you.",
      de: "Schlag einmal zu und hör auf: Die rosa Säule steigt über die gestrichelte Linie, der Käfer dreht sich und geht auf sie los. Spotte: Er kommt sofort zu dir zurück und bleibt 3 Sekunden, egal wie hart sie zuschlägt. Schlag während des Spotts weiter, dann bleibt der Käfer auch danach bei dir.",
    },
  },
  controls: [
    { buttons: ["a"], en: "hit", de: "zuschlagen" },
    { buttons: ["b"], en: "taunt", de: "spotten" },
  ],
  posterTicks: 498,

  start: () => begin(null),

  step(w, input) {
    const tick = w.tick + 1;
    if (w.pause > 0) {
      if (w.pause === 1) return { ...begin({ ...w, tick }), fresh: phase(w.aggro) !== "idle" };
      const aggro = step(w.aggro, { damage: [0, 0, 0], healing: [0, 0, 0], alive: alive(w), taunt: -1 }, P, TICK);
      return { ...w, aggro, tick, pause: w.pause - 1, beetleX: w.beetleX + 2, fresh: false };
    }
    const round = w.round + 1;
    const hearts = [...w.hearts];
    const down = w.down.map((d) => Math.max(0, d - 1));
    // a beekeeper who was down is up again, with her hearts back
    down.forEach((d, i) => {
      if (w.down[i] === 1 && d === 0) hearts[i] = CREW[i].hearts;
    });
    const up = down.map((d) => d === 0);
    const damage = [0, 0, 0];
    const healing = [0, 0, 0];
    const flash = w.flash.map((f) => Math.max(0, f - 1));
    let swing = Math.max(0, w.swing - 1);
    if (input.pressed.a && swing === 0 && up[0]) {
      damage[0] = CREW[0].damage;
      swing = SWING;
      flash[0] = 8;
    }
    if (up[1] && round >= 2 * STRIKE_EVERY && round % STRIKE_EVERY === 0) {
      damage[1] = CREW[1].damage;
      flash[1] = 8;
    }
    const hurt = hearts.findIndex((h, i) => up[i] && h < CREW[i].hearts);
    if (up[2] && round % HEAL_EVERY === 0 && hurt >= 0) {
      hearts[hurt]++;
      healing[2] = HEAL;
      flash[2] = 8;
    }
    let tauntWait = Math.max(0, w.tauntWait - 1);
    let taunt = -1;
    if (input.pressed.b && tauntWait === 0 && up[0]) {
      taunt = 0;
      tauntWait = TAUNT_WAIT;
    }
    const aggro = step(w.aggro, { damage, healing, alive: up, taunt }, P, TICK);

    // the beetle walks to whoever it goes for and bites; it stands still while it turns
    const now = phase(aggro);
    let { beetleX, bite } = w;
    bite++;
    if (now !== "turning") {
      const goal = aggro.target >= 0 ? CREW[aggro.target].x + 20 : HOME;
      if (Math.abs(goal - beetleX) > 1) beetleX += Math.sign(goal - beetleX) * 1.2;
      else if (aggro.target >= 0 && bite >= BITE_EVERY) {
        bite = 0;
        const t = aggro.target;
        hearts[t] = Math.max(0, hearts[t] - 1);
        if (hearts[t] === 0) down[t] = BACK_UP;
      }
    }
    const beetleHp = Math.max(0, w.beetleHp - damage[0] - damage[1]);
    const driven = beetleHp === 0 ? w.driven + 1 : w.driven;
    return { aggro, tick, round, hearts, down, beetleX, beetleHp, bite, swing, tauntWait, flash, driven, pause: beetleHp === 0 ? 60 : 0, fresh: false };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 45);
    block(s, 0, GROUND, W, H - GROUND, "sand");
    draw(s, sprite("rock"), 222, GROUND - 6);
    draw(s, sprite("bush"), 4, GROUND - 5);

    const now = phase(w.aggro);
    CREW.forEach((c, i) => {
      if (w.down[i] > 0) {
        keeper(s, c.x, GROUND, { pose: "crouch", facing: 1, colors: { ...c.colors, y: "m", o: "n" } });
        return;
      }
      keeper(s, c.x, GROUND, { pose: "stand", facing: 1, colors: c.colors, arm: w.flash[i] > 0 ? 1.8 : undefined });
      if (i === 0) draw(s, sprite("shield"), c.x + 3, GROUND - 17);
      if (i === 1 && w.flash[i] > 0) draw(s, sprite("sword"), c.x + 4, GROUND - 24);
      if (i === 2 && w.flash[i] > 0) draw(s, sprite("drop"), c.x + 4, GROUND - 26);
      pips(s, c.x - Math.floor((c.hearts * 5) / 2) + 1, GROUND - 32, c.hearts, w.hearts[i], "r", "n", 3);
    });
    // the taunt: a red mark over you for as long as it holds
    if (now === "taunted") {
      digits(s, "!", CREW[0].x - 1, GROUND - 42, "r");
      bar(s, CREW[0].x - 8, GROUND - 46 + 10, 16, 3, w.aggro.timer / P.tauntTime, "r");
    }

    // the beetle, facing the one it goes for; while it turns it blinks between the old target and the new
    const bx = Math.round(w.beetleX);
    const facing = w.aggro.target >= 0 ? CREW[w.aggro.target].x < bx : true;
    if (w.beetleHp > 0 || w.pause > 0) draw(s, BEETLE[Math.floor(w.tick / 8) % 2], bx - 13, GROUND - 11, { flip: facing });
    if (now === "turning") {
      digits(s, "?", bx - 1, GROUND - 22, "o");
      bar(s, bx - 8, GROUND - 16, 16, 3, w.aggro.timer / P.switchDelay, "o");
    }
    // whom it goes for: a small arrow over her head
    if (w.aggro.target >= 0) {
      const tx = CREW[w.aggro.target].x;
      draw(s, DOWN_ARROW, tx - 2, GROUND - 40 + (w.tick % 20 < 10 ? 0 : 1));
    }

    drawThreat(s, w);
    // the beetle's health and beetles driven off
    panel(s, W - 52, 3, 49, 12);
    bar(s, W - 49, 6, 30, 6, w.beetleHp / BEETLE_HP, "g");
    digits(s, w.driven, W - 15, 6, "k");
    // when you can taunt again
    panel(s, 3, 3, 38, 12);
    digits(s, "!", 7, 6, "r");
    bar(s, 13, 6, 25, 6, 1 - w.tauntWait / TAUNT_WAIT, "r");
  },

  state: (w) => phase(w.aggro),
  restarted: (w) => w.fresh,

  autoplay(tick) {
    const t = tick % 498;
    // you draw it first with three hits, then stop
    if ([30, 46, 62].some((at) => between(t, at, at + 3))) return ["a"];
    // the pink one pulls it away; you taunt, and keep hitting while the taunt holds
    if (between(t, 250, 253)) return ["b"];
    if (t > 260 && t < 430 && t % 18 < 3) return ["a"];
    return [];
  },
};
