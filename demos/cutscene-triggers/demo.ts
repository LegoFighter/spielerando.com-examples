/* Cutscene triggers, playable: a patch of meadow in front of a big hive is the zone. With the smoker in
   hand, stepping onto it starts a little scene: black bars close in, smoke rises, the bees fly a circle
   and the hive gives a jar of honey. Whether the scene starts, how long it runs, when a skip is accepted,
   that a skip still hands over the jar, and that the player must step off before it can play again are
   this blueprint's reference code. The smoker, the bees and the jar are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dither, dot, draw, keycap, panel, pips, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Params, type State, initialState, phase, step } from "./reference.ts";

/** The blueprint's defaults, except that the scene may play twice: with the default of one play, the
    state "must leave first" can never be seen. */
const PARAMS: Params = { ...DEFAULT_PARAMS, maxPlays: 2 };
const GROUND = 112;
const ZONE_FROM = 98;
const ZONE_TO = 142;
const HIVE = 120;
const SMOKER = 214;
const START_X = 22;
const SPEED = 1.5; // pixels a tick: the demo's own
const BARS = 18; // the height of the black bars of a scene

interface World {
  cut: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  hasSmoker: boolean;
  jars: number;
  /** A skip that came too early, dropped: ticks it still shows. */
  early: number;
  /** How the last scene ended, and how long ago. */
  ended: { how: "finished" | "skipped" | ""; ago: number };
  /** Ticks the scene has been finished for good. */
  doneFor: number;
  fresh: boolean;
}

const begin = (): World => ({ cut: initialState(PARAMS), x: START_X, facing: 1, walk: 0, tick: 0, hasSmoker: false, jars: 0, early: 0, ended: { how: "", ago: 999 }, doneFor: 0, fresh: false });
const inZone = (x: number) => x >= ZONE_FROM && x <= ZONE_TO;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks across a glowing patch of meadow in front of a big hive, and nothing happens. She fetches a smoker, steps back onto the patch, and black bars close in: smoke rises and bees fly a circle. She skips the scene and still gets a jar of honey; the patch turns grey until she steps off, and the second time the scene plays to the end. Then the patch is gone.",
      de: "Eine Imkerin als Pixel Art geht über ein leuchtendes Stück Wiese vor einem großen Bienenstock, und nichts passiert. Sie holt einen Smoker, tritt wieder auf das Stück, und schwarze Balken schieben sich ins Bild: Rauch steigt auf, Bienen fliegen im Kreis. Sie überspringt die Szene und bekommt trotzdem ein Glas Honig; das Stück wird grau, bis sie heruntergeht, und beim zweiten Mal läuft die Szene bis zum Ende. Dann ist das Stück weg.",
    },
    caption: {
      en: "The scene starts only on the patch and only with the smoker. It runs 6 seconds and always gives control back. A skip counts from 1 second in, and a skipped scene hands over the jar just like a finished one. Here it may play twice: after the first, she has to step off the patch before it can start again.",
      de: "Die Szene startet nur auf dem Fleck und nur mit dem Smoker. Sie läuft 6 Sekunden und gibt die Steuerung immer zurück. Überspringen zählt ab 1 Sekunde, und eine übersprungene Szene gibt das Glas genauso her wie eine fertige. Hier darf sie zweimal laufen: Nach der ersten muss die Imkerin vom Fleck herunter, bevor sie wieder starten kann.",
    },
    try: {
      en: "Press skip the moment the bars close in: nothing happens, the key is still grey. Press again once it lights up: the scene ends and the jar still arrives. Stay on the grey patch after a scene: it does not start again until you step off and back on.",
      de: "Drück Überspringen, sobald die Balken kommen: Nichts passiert, die Taste ist noch grau. Drück noch einmal, wenn sie aufleuchtet: Die Szene endet, und das Glas kommt trotzdem. Bleib nach einer Szene auf dem grauen Fleck: Sie startet erst wieder, wenn du herunter- und wieder hinaufgehst.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "skip the scene", de: "Szene überspringen" },
  ],
  posterTicks: 705,

  start: begin,

  step(w, input) {
    let { cut, x, facing, walk, hasSmoker, jars, doneFor } = w;
    let early = Math.max(0, w.early - 1);
    let ended = { ...w.ended, ago: w.ended.ago + 1 };
    if (!cut.playing) {
      // the player has control only while no scene runs
      const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * SPEED;
      x = Math.max(8, Math.min(W - 8, x + move));
      if (move !== 0) facing = Math.sign(move);
      walk = stepPhase(walk, move);
      if (!hasSmoker && Math.abs(x - SMOKER) < 4) hasSmoker = true;
    }
    const before = cut;
    cut = step(cut, { inZone: inZone(x), conditionMet: hasSmoker, skip: input.pressed.b }, PARAMS, TICK);
    // the scene's result, applied the same way whether it ran out or was skipped
    if (cut.outcome === "finished" || cut.outcome === "skipped") {
      jars++;
      ended = { how: cut.outcome, ago: 0 };
    }
    if (input.pressed.b && before.playing && cut.playing) early = 24;
    doneFor = phase(cut, PARAMS) === "done" ? doneFor + 1 : 0;
    if (doneFor > 61) return { ...begin(), tick: w.tick + 1, fresh: true };
    return { cut, x, facing, walk, tick: w.tick + 1, hasSmoker, jars, early, ended, doneFor, fresh: false };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 60);
    draw(s, sprite("tree"), 30, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the zone: lit when it is ready and the smoker is in hand, grey while she must step off, gone when done
    const now = phase(w.cut, PARAMS);
    if (now !== "done") {
      const ink = now === "spent" ? "m" : w.hasSmoker ? "y" : "d";
      // a patch of light on the grass, brighter when the scene could start
      if (now === "armed" && w.hasSmoker) dither(s, ZONE_FROM, GROUND - 26, ZONE_TO - ZONE_FROM + 1, 26, "y", true);
      rect(s, ZONE_FROM, GROUND, ZONE_TO - ZONE_FROM + 1, 2, ink);
      for (let x = ZONE_FROM; x <= ZONE_TO; x += 2) dot(s, x, GROUND + 6, ink);
      rect(s, ZONE_FROM, GROUND, 1, 7, ink);
      rect(s, ZONE_TO, GROUND, 1, 7, ink);
      if (now === "spent") draw(s, turned(sprite("arrow"), 3), ZONE_FROM - 9, GROUND + 3);
      if (!w.hasSmoker && inZone(w.x)) {
        // what is missing: the smoker
        draw(s, sprite("torch"), HIVE - 2, GROUND - 46);
        digits(s, "?", HIVE + 5, GROUND - 42, "r");
      }
    }
    // the hive on its stand, and the stump with the smoker
    rect(s, HIVE - 9, GROUND - 6, 2, 6, "h");
    rect(s, HIVE + 7, GROUND - 6, 2, 6, "h");
    rect(s, HIVE - 10, GROUND - 7, 20, 2, "t");
    draw(s, sprite("hive"), HIVE - 7, GROUND - 17);
    rect(s, SMOKER - 6, GROUND - 4, 12, 4, "t");
    rect(s, SMOKER - 6, GROUND - 4, 12, 1, "d");
    if (!w.hasSmoker) draw(s, sprite("torch", Math.floor(w.tick / 10)), SMOKER - 2, GROUND - 14);

    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.cut.playing ? "stand" : "walk", arm: w.hasSmoker ? 2.2 : undefined });
    if (w.hasSmoker) draw(s, sprite("torch", Math.floor(w.tick / 10)), w.x + w.facing * 4 - 2, GROUND - 27);

    if (w.cut.playing) {
      // the scene: smoke, the bees fly a circle, a jar comes out of the hive
      const t = w.cut.elapsed / PARAMS.length;
      for (let i = 0; i < 5; i++) {
        const up = ((w.cut.elapsed * 20 + i * 9) % 40);
        draw(s, sprite("puff", up > 25 ? 1 : 0), w.x + w.facing * 4 - 3 + Math.sin(up / 6) * 3, GROUND - 32 - up);
      }
      const bees = Math.min(8, Math.floor(t * 16));
      for (let i = 0; i < bees; i++) {
        const a = w.cut.elapsed * 2 + (i / 8) * Math.PI * 2;
        draw(s, sprite("bee", Math.floor(w.tick / 3) + i), HIVE - 3 + Math.cos(a) * 26, GROUND - 44 + Math.sin(a) * 12);
      }
      if (t > 0.6) draw(s, sprite("jar"), HIVE - 4, GROUND - 30 - Math.min(10, (t - 0.6) * 40));
      // the black bars, the scene's progress, and the skip key: grey until a skip counts
      rect(s, 0, 0, W, BARS, "k");
      rect(s, 0, H - BARS, W, BARS, "k");
      const canSkip = w.cut.elapsed >= PARAMS.skipAfter;
      bar(s, 12, H - 12, 180, 6, w.cut.elapsed / PARAMS.length, "s", "n");
      rect(s, 12 + Math.round(178 * (PARAMS.skipAfter / PARAMS.length)), H - 14, 1, 10, "y");
      keycap(s, 204, H - 14, canSkip && Math.floor(w.tick / 15) % 2 === 0);
      if (!canSkip) rect(s, 206, H - 11, 5, 1, "m");
      if (w.early > 0) digits(s, "x", 218, H - 12, "r");
      pips(s, 8, 7, PARAMS.maxPlays, w.cut.played, "y", "n");
      return;
    }

    // a skipped scene says so for a moment, and the jar arrives all the same
    if (w.ended.ago < 50) {
      const x = HIVE + (w.x - HIVE) * Math.min(1, w.ended.ago / 25);
      draw(s, sprite("jar"), x - 4, GROUND - 40);
      if (w.ended.how === "skipped") {
        draw(s, turned(sprite("arrow"), 1), w.x - 2, GROUND - 52);
        draw(s, turned(sprite("arrow"), 1), w.x + 2, GROUND - 52);
      }
    }
    // the scene's plays, and the jars it gave
    panel(s, 3, 3, 34, 13);
    pips(s, 8, 7, PARAMS.maxPlays, w.cut.played, "y");
    panel(s, 178, 3, 59, 22);
    for (let i = 0; i < 3; i++) {
      slot(s, 182 + i * 18, 6, 16);
      if (i < w.jars) draw(s, sprite("jar"), 186 + i * 18, 9);
    }
  },

  state: (w) => phase(w.cut, PARAMS),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // across the patch without the smoker, fetch it, back onto the patch; skip once too early and once in
    // time; step off and on again; let the second scene run to its end
    if (w.cut.playing) {
      if (w.cut.played === 0) {
        const e = Math.round(w.cut.elapsed * 60);
        return e === 30 || e === 80 ? ["b"] : [];
      }
      return [];
    }
    const now = phase(w.cut, PARAMS);
    if (!w.hasSmoker) return ["right"];
    if (now === "spent") return ["left"];
    if (now === "armed") return [w.x > HIVE ? "left" : "right"];
    return [];
  },
};
