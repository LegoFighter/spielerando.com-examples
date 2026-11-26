/* Autosave, playable: the beekeeper pours honey in her workshop, and the chest in the corner is
   the save. When a save starts, whether it waits, when a failed one is tried again and what counts
   as saved are this blueprint's reference code: the demo only tells it what happened on each tick
   (honey poured, a wasp in the room, the door, the chest's answer). The honey, the wasp, the bee
   that carries the copy and the lock on the chest are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { W, H, bar, block, digits, digitsWidth, draw, frame, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const GROUND = 112;
const HOME = 44; // where she stands at the barrel
const DOOR = 12; // where she goes out
const POUR_EVERY = 5; // ticks between two spoons of honey while pour is held
const JAR = 6; // spoons in a jar
const FLIGHT = 50; // ticks the bee needs to carry the copy into the chest: the demo's own write
const OUT = 100; // ticks of a walk out of the door and back in
const CHEST_X = 194;
const SHELF = { x: 90, y: 66, w: 62 };
/** A wasp comes in through the window and makes it no calm moment: from this tick to that one of every ten seconds. */
const WASP = { from: 180, to: 300, cycle: 600 };

const BARREL = make(`
..hhhhhhhhhh..
.httttttttttth
httttttttttttk
hkkkkkkkkkkkkk
htttttttttttth
httttttttttttk
httttttttttttk
hkkkkkkkkkkkkk
htttttttttttth
httttttttttttk
.httttttttttth
..hhhhhhhhhh..
`)[0];
const TAP = make(`
mmm
.km
..m
`)[0];
const HOURGLASS = make(`
kkkkk
kyyyk
.kyk.
..k..
.kyk.
kyyyk
kkkkk
`)[0];
const CLOCK = make(`
.kkk.
kwkwk
kwkkk
kwwwk
.kkk.
`)[0];

interface World {
  save: State;
  tick: number;
  /** Spoons of honey poured so far: the player's progress. */
  honey: number;
  /** Ticks pour has been held. */
  held: number;
  /** What the last good save holds, shown on the chest. */
  saved: number;
  /** What the running write is carrying, taken when it began. */
  copy: number;
  /** Ticks the running write has been on its way, or -1. */
  flying: number;
  /** The chest is locked: every write that reaches it fails. */
  locked: boolean;
  /** Ticks into a walk out of the door and back, 0 while she is at home. */
  out: number;
  /** Ticks left to show the bee bouncing off the locked chest. */
  bounce: number;
  phase: number;
}

const waspIn = (tick: number) => between(tick % WASP.cycle, WASP.from, WASP.to);

function keeperX(out: number): number {
  if (out <= 0) return HOME;
  if (out <= 16) return HOME - (HOME - DOOR) * (out / 16);
  if (out <= 76) return -40; // outside
  return DOOR + (HOME - DOOR) * ((out - 76) / (OUT - 76));
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper pours honey from a barrel in her workshop, and the number at the top left goes up. When she stops for a moment, a bee carries that number over to the chest in the corner, which is the save. When the chest is locked, the bee bounces off and an amber bar counts down before the next try.",
      de: "Eine Imkerin als Pixel Art füllt in ihrer Werkstatt Honig aus einem Fass ab, und die Zahl oben links steigt. Wenn sie einen Moment aufhört, trägt eine Biene diese Zahl zur Truhe in der Ecke, und das ist der Spielstand. Ist die Truhe verschlossen, prallt die Biene ab, und ein bernsteinfarbener Balken zählt herunter bis zum nächsten Versuch.",
    },
    caption: {
      en: "The save starts after 3 seconds without a change, never while a wasp is in the room, and at once when she walks out of the door. A failed save waits 5 seconds before the next try, then 10, then 15, up to 30.",
      de: "Gespeichert wird nach 3 Sekunden ohne Änderung, nie solange eine Wespe im Raum ist, und sofort, wenn sie zur Tür hinausgeht. Nach einem Fehlschlag wartet das Spiel 5 Sekunden bis zum nächsten Versuch, dann 10, dann 15, bis 30.",
    },
    try: {
      en: "Pour again while the bee is still flying: the chest gets the old number, and a second save follows, because your new honey was not in the first. Lock the chest and watch each failed try wait longer. Keep pouring without a pause: after 60 seconds it saves anyway.",
      de: "Füll noch mal ab, während die Biene fliegt: Die Truhe bekommt die alte Zahl, und ein zweites Speichern folgt, weil dein neuer Honig nicht im ersten war. Schließ die Truhe ab und sieh, wie jeder Fehlschlag länger wartet. Füll ohne Pause weiter: Nach 60 Sekunden wird trotzdem gespeichert.",
    },
  },
  controls: [
    { buttons: ["a"], en: "pour honey", de: "Honig abfüllen" },
    { buttons: ["b"], en: "walk out (quit)", de: "hinausgehen (beenden)" },
    { buttons: ["down"], en: "lock or unlock the chest", de: "Truhe ab- oder aufschließen" },
  ],
  posterTicks: 720,

  start: () => ({ save: initialState(), tick: 0, honey: 0, held: 0, saved: 0, copy: 0, flying: -1, locked: false, out: 0, bounce: 0, phase: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const home = w.out === 0;
    // a spoon on the press, then one every few ticks while pour is held
    const held = home && input.held.a ? w.held + 1 : 0;
    const changed = home && input.held.a && (input.pressed.a || held % POUR_EVERY === 0);
    const honey = w.honey + (changed ? 1 : 0);
    const leaving = home && input.pressed.b;
    const locked = input.pressed.down ? !w.locked : w.locked;
    // the chest answers when the bee gets there
    const arrived = w.flying >= FLIGHT;
    const result = arrived ? (locked ? "failed" : "ok") : "none";

    const save = step(w.save, { changed, safe: !waspIn(tick), leaving, result }, DEFAULT_PARAMS, TICK);

    let { saved, copy, flying, bounce } = w;
    if (result === "ok") saved = copy;
    if (result === "failed") bounce = 30;
    flying = save.saving ? flying + 1 : -1;
    if (save.write) {
      copy = honey;
      flying = 0;
    }
    const out = leaving ? 1 : w.out > 0 ? (w.out + 1) % OUT : 0;
    const moved = keeperX(out) - keeperX(w.out);
    return { save, tick, honey, held, saved, copy, flying, locked, out, bounce: Math.max(0, bounce - 1), phase: Math.abs(moved) < 8 ? stepPhase(w.phase, moved) : w.phase };
  },

  draw(w, s) {
    sky(s, "room");
    block(s, 0, GROUND, W, H - GROUND, "wood");
    // the window the wasp comes in by
    rect(s, 156, 30, 30, 24, "k");
    rect(s, 158, 32, 26, 20, "i");
    rect(s, 158, 46, 26, 6, "l");
    rect(s, 170, 32, 2, 20, "k");
    // the door: open while she is out
    draw(s, sprite("door", w.out > 8 && w.out < 84 ? 1 : 0), 6, GROUND - 18);

    // the barrel, its tap and the jar under it
    draw(s, BARREL, 56, GROUND - 12);
    draw(s, TAP, 70, GROUND - 9);
    rect(s, 72, GROUND - 10, 8, 10, "k");
    rect(s, 73, GROUND - 9, 6, 8, "a");
    const level = Math.round(((w.honey % JAR) / JAR) * 8);
    if (level > 0) rect(s, 73, GROUND - 1 - level, 6, level, "y");
    if (w.held > 0) rect(s, 75, GROUND - 7, 1, 5 - Math.min(4, level), "o");

    // the shelf with the full jars
    rect(s, SHELF.x, SHELF.y, SHELF.w, 3, "h");
    rect(s, SHELF.x + 2, SHELF.y + 3, 2, 6, "h");
    rect(s, SHELF.x + SHELF.w - 4, SHELF.y + 3, 2, 6, "h");
    const jars = Math.floor(w.honey / JAR);
    for (let i = 0; i < Math.min(6, jars); i++) draw(s, sprite("jar"), SHELF.x + 3 + i * 10, SHELF.y - 9);

    const x = keeperX(w.out);
    const walking = w.out > 0;
    keeper(s, x, GROUND, { phase: w.phase, facing: walking && w.out <= 16 ? -1 : 1, pose: walking ? "walk" : "stand", arm: !walking && w.held > 0 ? 1.7 : undefined });

    // the chest is the save: what it holds stands over it
    draw(s, sprite("chest", w.flying >= FLIGHT - 6 && !w.locked ? 1 : 0), CHEST_X, GROUND - 12);
    if (w.locked) draw(s, sprite("lock"), CHEST_X + 3, GROUND - 9);
    panel(s, CHEST_X - 6, GROUND - 34, 26, 13, "w");
    digits(s, w.saved, CHEST_X + 7 - Math.floor(digitsWidth(w.saved) / 2), GROUND - 30, "k");

    // the copy on its way, with the number it took when the write began
    if (w.flying >= 0) {
      const t = Math.min(1, w.flying / FLIGHT);
      // it starts at the shelf and ends right on the chest's number
      const bx = 118 + (CHEST_X + 7 - Math.floor(digitsWidth(w.copy) / 2) - 118) * t;
      const by = 56 + (GROUND - 37 - 56) * t - Math.sin(t * Math.PI) * 16;
      panel(s, bx - 2, by + 5, digitsWidth(w.copy) + 5, 9, "y");
      digits(s, w.copy, bx, by + 7, "k");
      draw(s, sprite("bee", Math.floor(w.tick / 3)), bx - 1, by);
    }
    if (w.bounce > 0) {
      const t = (30 - w.bounce) / 30;
      draw(s, sprite("puff", t > 0.5 ? 1 : 0), CHEST_X - 8, GROUND - 16);
      draw(s, sprite("bee", Math.floor(w.tick / 3)), CHEST_X - 10 - t * 30, GROUND - 16 - t * 24, { flip: true });
      digits(s, "x", CHEST_X + 5, GROUND - 19, "r");
    }

    // a wasp in the room: no calm moment, the save waits
    if (waspIn(w.tick)) {
      const t = (w.tick % WASP.cycle) - WASP.from;
      const wx = 172 - t * 0.9;
      const wy = 46 + Math.sin(t / 7) * 8;
      draw(s, sprite("wasp", Math.floor(w.tick / 5)), wx - 5, wy, { flip: true });
    }

    // the progress: honey poured
    panel(s, 3, 3, 40, 13);
    draw(s, sprite("jar"), 6, 5);
    digits(s, w.honey, 18, 7, "k");

    // the timers of the save
    const now = phase(w.save);
    panel(s, 104, 3, 133, 21);
    if (now === "retrying") {
      const wait = DEFAULT_PARAMS.retryDelay * Math.min(w.save.failures, 6);
      draw(s, sprite("lock"), 108, 6);
      bar(s, 118, 6, 70, 7, w.save.retryLeft / wait, "o");
      digits(s, Math.ceil(w.save.retryLeft - 1e-9), 192, 7, "o");
      pips(s, 109, 17, 6, Math.min(6, w.save.failures), "r", "d");
    } else {
      const dirty = w.save.dirty && !w.save.saving;
      const quiet = dirty ? w.save.idleFor / DEFAULT_PARAMS.settleTime : 0;
      draw(s, HOURGLASS, 109, 6);
      // full but no calm moment: the bar blinks
      const blink = quiet >= 1 && waspIn(w.tick) && Math.floor(w.tick / 8) % 2 === 0;
      bar(s, 118, 6, 70, 7, quiet, blink ? "r" : "b");
      digits(s, DEFAULT_PARAMS.settleTime, 192, 7, "k");
      draw(s, CLOCK, 109, 15);
      bar(s, 118, 15, 70, 6, w.save.dirty ? w.save.unsavedFor / DEFAULT_PARAMS.maxUnsaved : 0, "v");
      digits(s, DEFAULT_PARAMS.maxUnsaved, 192, 16, "k");
    }
    if (w.save.saving) frame(s, 104, 3, 133, 21, "y");
    // the chest answered: a good save is a star, the good saves so far beside it
    draw(s, sprite("star"), 210, 6);
    digits(s, w.save.saves, 220, 7, "k");
  },

  state: (w) => phase(w.save),

  autoplay(tick, w) {
    // pour, stop, and the wasp keeps the save waiting; pour again while the bee flies; lock the
    // chest so the next save fails; unlock it and walk out during the wait: that saves at once
    if (between(tick, 20, 60) || between(tick, 315, 326)) return ["a"];
    if (between(tick, 360, 364) || between(tick, 575, 579)) return ["down"];
    if (between(tick, 600, 604) && w.out === 0) return ["b"];
    return [];
  },
};
