/* Parry, playable: a duel at night on a wooden bridge with a horned beetle that rears up and rams
   in a steady beat. Whether a press opens the window, whether the ram is turned aside, half taken
   on a held shield or taken in full, the pause after a miss and the counter chance with its double
   strike are this blueprint's reference code. The beetle's beat, its health and the lane at the
   bottom, where the next rams come in from the right towards the line of now, are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dither, draw, frame, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 92;
const KEEPER_X = 92;
const BEETLE_X = 150;
const FIRST = 90; // the tick of the first ram
const BEAT = 110; // ticks from one ram to the next
const WINDUP = 36; // ticks the beetle rears up before a ram
const RAM = 20; // damage of a ram
const STRIKE = 10; // damage of her sword, times the counter's multiplier
const BEETLE_HP = 100;
const KEEPER_HP = 100;
const NOW = 46; // the line of now in the lane at the bottom
const LANE = { y: 108, h: 22 };

/** A horned beetle, as long as the beekeeper is tall, facing right: standing, and rearing up on its hind legs. */
const BEETLE = make(`
..........................kk..
.........................kek..
........................keek..
.......................keek...
..........kkkkkkkk....keek....
.......kkkvvvvvvvvkk.keek.....
.....kkvvvvvvvvvvvvvkkekk.....
....kvvqqqvvvvvvvvvvkkkkkk....
...kvvqqvvvvvvvvvvvkknnnnnkk..
...kvqqvvvvvvvvvvvvknnnnnnwk..
..kvvvvvvvvvvvvvvvvknnnnnnnnk.
..kvvvvvvvvvvvvvvvvknnnnnnnnk.
..kvvvvvvvvvvvvvvvvkknnnnnnk..
...kvvvvvvvvvvvvvvvvkkkkkkk...
....kkkkkkkkkkkkkkkkkk........
.....k...k...k....k...k.......
....k...k...k....k...k........
...k...k...k....k...k.........

..............................
..........................kk..
.........................kek..
.........kkkkkkkk.......keek..
......kkkvvvvvvvvkk....keek...
....kkvvvvvvvvvvvvvkk.keek....
...kvvqqqvvvvvvvvvvvkkekk.....
..kvvqqvvvvvvvvvvvvvkkkkkk....
..kvqqvvvvvvvvvvvvvkknnnnnkk..
..kvvvvvvvvvvvvvvvvknnnnnnwk..
..kvvvvvvvvvvvvvvvvknnnnnnnnk.
..kvvvvvvvvvvvvvvvvknnnnnnnnk.
...kvvvvvvvvvvvvvvvkknnnnnnk..
....kkkkkkkkkkkkkkkkkkkkkkk...
......k...k...k....k..........
......k...k...k....k..........
......k...k...k....k..........
......k...k...k....k..........
`);

const BUSH = recolor(sprite("bush"), { g: "z", l: "n" });

interface World {
  duel: State;
  tick: number;
  keeperHp: number;
  beetleHp: number;
  /** Ticks left that the beetle reels after a parry. */
  reel: number;
  /** Ticks left of her sword swing. */
  swing: number;
  /** The last numbers that popped up: over her and over the beetle. */
  pop: { value: number; ink: "r" | "s" | "y"; left: number };
  hurt: { value: number; left: number };
  /** The last rams and what became of them: 0 turned aside, 1 on the shield, 2 in full. */
  log: { at: number; kind: number }[];
  /** Beetles driven off. */
  won: number;
  /** Ticks left until a new beetle walks in, after one was driven off or she had to rest. */
  pause: number;
  fresh: boolean;
}

const nextRam = (tick: number) => (tick <= FIRST ? FIRST : FIRST + Math.ceil((tick - FIRST) / BEAT) * BEAT);

function begin(w: World | null): World {
  return {
    duel: initialState(false),
    tick: w ? w.tick : 0,
    keeperHp: KEEPER_HP,
    beetleHp: BEETLE_HP,
    reel: 0,
    swing: 0,
    pop: { value: 0, ink: "r", left: 0 },
    hurt: { value: 0, left: 0 },
    log: w ? w.log : [],
    won: w ? w.won : 0,
    pause: 0,
    fresh: w !== null,
  };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "At night on a wooden bridge a pixel art beekeeper with a shield faces a horned beetle that rams her in a steady beat. In a lane below, the rams slide towards a line. Shield up just in time: a short yellow window covers the line, the ram does nothing, the beetle reels under stars and she strikes back. Raised too early, a grey pause follows instead.",
      de: "Nachts auf einer Holzbrücke steht eine Imkerin als Pixel Art mit Schild einem gehörnten Käfer gegenüber, der sie im festen Takt rammt. In einer Bahn unten gleiten die Stöße auf eine Linie zu. Schild genau rechtzeitig hoch: Ein kurzes gelbes Fenster deckt die Linie, der Stoß bewirkt nichts, der Käfer taumelt unter Sternen, und sie schlägt zurück. Zu früh gehoben folgt stattdessen eine graue Pause.",
    },
    caption: {
      en: "A new press opens a window of 0.15 seconds, the yellow block in the lane: a ram inside it costs nothing and opens 0.8 seconds in which her strike counts double. A press that turns nothing aside costs half a second in which pressing again does nothing. Keeping the shield up still lets 30 percent through: 6 of a ram of 20.",
      de: "Ein neuer Druck öffnet ein Fenster von 0,15 Sekunden, den gelben Block in der Bahn: Ein Stoß darin kostet nichts und öffnet 0,8 Sekunden, in denen ihr Schlag doppelt zählt. Ein Druck, der nichts abwehrt, kostet eine halbe Sekunde, in der ein neuer Druck nichts bewirkt. Hältst du den Schild nur oben, kommen trotzdem 30 Prozent durch: 6 von einem Stoß mit 20.",
    },
    try: {
      en: "Raise the shield as the ram reaches the line: 0, the beetle reels, and your strike takes 20 instead of 10. Raise it a moment early and let go: the grey pause is still running when the ram arrives, and a second press in it does nothing, so the full 20 land. Hold it up all the time: every ram costs 6.",
      de: "Heb den Schild, wenn der Stoß die Linie erreicht: 0, der Käfer taumelt, und dein Schlag nimmt 20 statt 10. Heb ihn einen Moment zu früh und lass los: Die graue Pause läuft noch, wenn der Stoß kommt, und ein zweiter Druck darin bewirkt nichts, also treffen die vollen 20. Halt ihn die ganze Zeit oben: Jeder Stoß kostet 6.",
    },
  },
  controls: [
    { buttons: ["a"], en: "shield: tap or hold", de: "Schild: tippen, halten" },
    { buttons: ["b"], en: "strike", de: "zuschlagen" },
  ],
  posterTicks: 3 * BEAT + 30,

  start: () => begin(null),

  step(w, input) {
    const tick = w.tick + 1;
    if (w.pause > 0) {
      // between beetles: the shield is lowered, nothing rams
      const duel = step(w.duel, { held: false, hit: 0, parryable: true }, P, TICK);
      if (w.pause === 1) return { ...begin({ ...w, tick }), fresh: phase(w.duel) !== "ready" };
      return { ...w, duel, tick, pause: w.pause - 1, fresh: false, pop: { ...w.pop, left: Math.max(0, w.pop.left - 1) }, hurt: { ...w.hurt, left: Math.max(0, w.hurt.left - 1) } };
    }
    // the beetle rams on the beat, unless it is still reeling
    const ram = tick === nextRam(tick) && w.reel === 0;
    const duel = step(w.duel, { held: input.held.a, hit: ram ? RAM : 0, parryable: true }, P, TICK);
    let { keeperHp, beetleHp, reel, swing, pop, hurt, log, won, pause } = w;
    reel = Math.max(0, reel - 1);
    swing = Math.max(0, swing - 1);
    pop = { ...pop, left: Math.max(0, pop.left - 1) };
    hurt = { ...hurt, left: Math.max(0, hurt.left - 1) };
    if (ram) {
      keeperHp = Math.max(0, keeperHp - duel.taken);
      const kind = duel.parried ? 0 : duel.taken < RAM ? 1 : 2;
      pop = { value: -Math.round(duel.taken), ink: kind === 0 ? "y" : kind === 1 ? "s" : "r", left: 40 };
      log = [...log.slice(-3), { at: tick, kind }];
      if (duel.parried) reel = Math.round(duel.stagger / TICK);
    }
    // her strike: it counts double during the counter chance
    const mode = phase(duel);
    if (input.pressed.b && swing === 0 && (mode === "ready" || mode === "riposte")) {
      const damage = STRIKE * duel.counter;
      beetleHp = Math.max(0, beetleHp - damage);
      hurt = { value: -damage, left: 36 };
      swing = 14;
    }
    if (beetleHp === 0) {
      won++;
      pause = 70;
    } else if (keeperHp === 0) pause = 70;
    return { duel, tick, keeperHp, beetleHp, reel, swing, pop, hurt, log, won, pause, fresh: false };
  },

  draw(w, s) {
    sky(s, "night");
    // the far bank and the bridge
    rect(s, 0, GROUND - 14, W, 14, "z");
    for (let x = 4; x < W; x += 26) draw(s, BUSH, x, GROUND - 19);
    // dark water under the bridge, with a few glints that drift
    rect(s, 0, GROUND + 6, W, H - GROUND - 6, "x");
    for (let i = 0; i < 12; i++) rect(s, (i * 37 + Math.floor(w.tick / 6)) % W, GROUND + 9 + (i % 3) * 4, 4, 1, i % 2 ? "n" : "z");
    block(s, 0, GROUND, W, 6, "wood");
    for (let x = 6; x < W; x += 30) rect(s, x, GROUND + 6, 3, 10, "h");
    draw(s, sprite("torch", Math.floor(w.tick / 8)), 30, GROUND - 22);
    draw(s, sprite("torch", Math.floor(w.tick / 8) + 1), 206, GROUND - 22);

    const mode = phase(w.duel);
    // the beetle: rearing before a ram, lunging on it, knocked back and shaking while it reels
    const next = nextRam(w.tick + 1);
    const until = next - w.tick - 1;
    const since = w.log.length > 0 ? w.tick - w.log[w.log.length - 1].at : 999;
    let bx = BEETLE_X;
    let rearing = false;
    if (w.pause > 0 && w.beetleHp === 0) bx = BEETLE_X + (70 - w.pause) * 2;
    else if (w.reel > 0) bx = BEETLE_X + 12 + (w.reel % 4 < 2 ? 1 : -1);
    else if (since < 6) bx = KEEPER_X + 22;
    else if (since < 18) bx = KEEPER_X + 22 + ((since - 6) / 12) * (BEETLE_X - KEEPER_X - 22);
    else if (until < WINDUP) {
      bx = BEETLE_X + Math.round(((WINDUP - until) / WINDUP) * 8);
      rearing = true;
    }
    if (bx < W + 16) draw(s, BEETLE[rearing ? 1 : 0], bx - 12, GROUND - 18, { flip: true });
    if (w.reel > 0) for (let i = 0; i < 3; i++) draw(s, sprite("star"), bx - 1 + Math.round(Math.cos(w.tick / 6 + i * 2.1) * 11), GROUND - 28 + Math.round(Math.sin(w.tick / 6 + i * 2.1) * 3));

    // she: shield up in the window and while guarding, sword up in the counter chance
    const up = mode === "parrying" || mode === "guarding";
    keeper(s, KEEPER_X, GROUND, { pose: "stand", facing: 1, arm: up ? 1.7 : w.swing > 0 ? 2.6 : undefined });
    const shield = sprite("shield");
    if (up) {
      draw(s, shield, KEEPER_X + 4, GROUND - 20);
      if (mode === "parrying") frame(s, KEEPER_X + 3, GROUND - 21, 11, 12, "w");
    } else draw(s, shield, KEEPER_X - 9, GROUND - 13);
    if (w.swing > 0 || mode === "riposte") draw(s, sprite("sword"), KEEPER_X + 5, GROUND - (w.swing > 0 ? 18 : 30));
    // what is left of the counter chance or of the pause, over her hat
    if (mode === "riposte") bar(s, KEEPER_X - 8, GROUND - 34, 16, 4, w.duel.timer / P.riposteTime, "y");
    if (mode === "recovering") bar(s, KEEPER_X - 8, GROUND - 34, 16, 4, w.duel.timer / P.whiffRecovery, "m");

    if (w.pop.left > 0) {
      const text = String(w.pop.value === 0 ? 0 : w.pop.value);
      digits(s, text, KEEPER_X - Math.floor(digitsWidth(text) / 2), GROUND - 42 - Math.floor((40 - w.pop.left) / 8), w.pop.ink);
    }
    if (w.hurt.left > 0) {
      const text = String(w.hurt.value);
      digits(s, text, bx + 6 - Math.floor(digitsWidth(text) / 2), GROUND - 40 - Math.floor((36 - w.hurt.left) / 8), w.hurt.value <= -STRIKE * 2 ? "y" : "w");
    }

    // the lane: rams come in from the right; the line is now
    panel(s, 8, LANE.y, W - 16, LANE.h, "z", "k");
    const mid = LANE.y + Math.floor(LANE.h / 2);
    if (mode === "parrying") rect(s, NOW, LANE.y + 2, Math.max(1, Math.round(w.duel.timer / TICK)), LANE.h - 4, "y");
    if (mode === "guarding") dither(s, NOW, LANE.y + 2, W - 16 - NOW, LANE.h - 4, "u");
    if (mode === "recovering") dither(s, NOW, LANE.y + 2, Math.round(w.duel.timer / TICK), LANE.h - 4, "m");
    if (mode === "riposte") dither(s, NOW, LANE.y + 2, Math.round(w.duel.timer / TICK), LANE.h - 4, "y", true);
    rect(s, NOW, LANE.y + 1, 1, LANE.h - 2, "w");
    for (let at = next; at - w.tick < W - 16 - NOW - 4; at += BEAT) {
      const x = NOW + (at - w.tick);
      rect(s, x - 1, mid - 4, 3, 9, "r");
      rect(s, x, mid - 5, 1, 11, "p");
    }
    for (const e of w.log) {
      const x = NOW - (w.tick - e.at);
      if (x < 12) continue;
      if (e.kind === 0) draw(s, sprite("star"), x - 3, mid - 3);
      else rect(s, x - 1, mid - 3, 3, 7, e.kind === 1 ? "s" : "r");
    }

    // her health and the beetle's, and beetles driven off
    panel(s, 3, 3, 72, 12);
    draw(s, sprite("heart"), 6, 6);
    bar(s, 15, 6, 56, 6, w.keeperHp / KEEPER_HP, "r");
    panel(s, W - 92, 3, 89, 12);
    draw(s, recolor(sprite("beetle"), { r: "v", p: "q" }), W - 89, 5);
    bar(s, W - 74, 6, 52, 6, w.beetleHp / BEETLE_HP, "v");
    digits(s, w.won, W - 17, 6, "k");
  },

  state: (w) => phase(w.duel),
  restarted: (w) => w.fresh,

  autoplay(tick) {
    // each ram has its own try, in turn: in time, too early, or held up all along
    const u = tick + 1;
    const i = Math.floor((u - (FIRST - 70)) / BEAT);
    const d = u - (FIRST + i * BEAT);
    const k = ((i % 3) + 3) % 3;
    if (k === 0) {
      if (d >= -4 && d <= 2) return ["a"];
      // the counter, while the beetle reels
      if (d >= 8 && d <= 11) return ["b"];
      return [];
    }
    if (k === 1) {
      // early and let go, then again during the pause: the second press does nothing
      return (d >= -34 && d <= -31) || (d >= -6 && d <= -3) ? ["a"] : [];
    }
    return d >= -44 && d <= 16 ? ["a"] : [];
  },
};
