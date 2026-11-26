/* Health and damage, playable: wasps fly across at head height, a hit takes health off, and for a
   moment after it nothing else can. How much a hit takes after armor, whether a hit lands at all,
   when the figure is down and what a revive gives back are this blueprint's reference code. The
   wasps, the apples and the ducking are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, keycap, panel, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, displayHealth, initialState, phase, step } from "./reference.ts";

const GROUND = 104;
const HIT = 30; // what a wasp's sting is worth before armor
const APPLE = 20; // what an apple gives back
const WASP_ROW = GROUND - 26; // head height: a standing figure is hit, a ducking one is not

interface Wasp {
  x: number;
  dir: number;
  /** It has stung: one wasp, one hit. */
  spent: boolean;
}

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  ducking: boolean;
  tick: number;
  wasps: Wasp[];
  apples: number[];
  /** The last number that popped up over the figure: what was taken or given, and for how long it still shows. */
  pop: { value: number; left: number };
  /** Ticks left to show that a sting was ignored. */
  shrug: number;
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in a meadow while wasps fly across at head height. A sting takes a piece off the health bar at the top and a number pops up over her hat; a second wasp right behind passes through her without effect. At zero she sinks to the ground until she is revived.",
      de: "Eine Imkerin als Pixel Art steht auf einer Wiese, während Wespen auf Kopfhöhe vorbeifliegen. Ein Stich nimmt ein Stück vom Lebensbalken oben weg, und über ihrem Hut erscheint eine Zahl; eine zweite Wespe gleich dahinter fliegt wirkungslos durch sie hindurch. Bei null sinkt sie zu Boden, bis sie wiederbelebt wird.",
    },
    caption: {
      en: "A sting is worth 30, armor takes 2 off, so 28 go. For 0.8 seconds after a hit that landed she blinks, and whatever stings her then takes nothing.",
      de: "Ein Stich zählt 30, die Rüstung zieht 2 ab, also gehen 28. 0,8 Sekunden nach einem Treffer blinkt sie, und was sie dann sticht, nimmt nichts weg.",
    },
    try: {
      en: "Stand still and let two wasps in a row reach you: only the first one counts. Duck under the next. At zero, walking does nothing any more, and only getting up brings you back, with half the bar.",
      de: "Bleib stehen und lass zwei Wespen hintereinander herankommen: Nur die erste zählt. Duck dich unter der nächsten weg. Bei null bewirkt Gehen nichts mehr, und nur Aufstehen bringt dich zurück, mit halbem Balken.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["down"], en: "duck", de: "ducken" },
    { buttons: ["a"], en: "get up", de: "aufstehen" },
  ],
  posterTicks: 600,

  start: () => ({ body: initialState(DEFAULT_PARAMS), x: 96, facing: 1, walk: 0, ducking: false, tick: 0, wasps: [], apples: [150], pop: { value: 0, left: 0 }, shrug: 0 }),

  step(w, input) {
    const down = phase(w.body) === "down";
    const ducking = !down && input.held.down;
    const move = down || ducking ? 0 : (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(8, Math.min(W - 8, w.x + move));
    const tick = w.tick + 1;

    // wasps come in pairs, the second right behind the first, from the right and then from the left
    const wasps = w.wasps.map((wasp) => ({ ...wasp, x: wasp.x + wasp.dir * 1.5 })).filter((wasp) => wasp.x > -14 && wasp.x < W + 14);
    const beat = tick % 220;
    if (beat === 20 || beat === 50) wasps.push({ x: W + 10, dir: -1, spent: false });
    if (beat === 130 || beat === 160) wasps.push({ x: -10, dir: 1, spent: false });
    const stinging = ducking ? undefined : wasps.find((wasp) => !wasp.spent && Math.abs(wasp.x - x) < 6);

    // an apple under her feet is eaten; a new one grows now and then
    let apples = w.apples;
    const eaten = down ? undefined : apples.find((a) => Math.abs(a - x) < 6);
    if (eaten !== undefined) apples = apples.filter((a) => a !== eaten);
    if (tick % 300 === 0 && apples.length < 2) apples = [...apples, 30 + ((tick / 300) * 67) % 180];

    const body = step(w.body, { damage: stinging ? HIT : 0, heal: eaten !== undefined ? APPLE : 0, revive: input.pressed.a }, DEFAULT_PARAMS, TICK);
    let { pop, shrug } = w;
    if (stinging) {
      // the reference says what the sting did: it took something, or it was ignored
      if (body.taken > 0) stinging.spent = true;
      else if (phase(w.body) === "protected") shrug = 20;
    }
    if (body.taken > 0) pop = { value: -Math.round(body.taken), left: 40 };
    else if (body.healed > 0) pop = { value: Math.round(body.healed), left: 40 };
    else pop = { value: pop.value, left: Math.max(0, pop.left - 1) };

    return { body, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move), ducking, tick, wasps, apples, pop, shrug: Math.max(0, shrug - 1) };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    draw(s, sprite("tree"), 12, GROUND - 18);
    draw(s, sprite("hive"), 206, GROUND - 10);
    draw(s, sprite("flower"), 60, GROUND - 7);
    draw(s, sprite("flower"), 178, GROUND - 7);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    for (const a of w.apples) draw(s, sprite("apple"), a - 3, GROUND - 8);

    const now = phase(w.body);
    // protected: she blinks, as a figure that cannot be hit does in many games
    const shown = now !== "protected" || Math.floor(w.tick / 4) % 2 === 0;
    if (now === "down") {
      keeper(s, w.x, GROUND, { pose: "crouch", facing: w.facing, colors: { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } });
      // the key that brings her back, blinking over her
      keycap(s, Math.round(w.x) - 4, GROUND - 34, Math.floor(w.tick / 20) % 2 === 0);
    } else if (shown) {
      keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.ducking ? "crouch" : "walk" });
    }
    for (const wasp of w.wasps) draw(s, sprite("wasp", Math.floor(w.tick / 5)), wasp.x - 5, WASP_ROW, { flip: wasp.dir < 0 });

    if (w.pop.left > 0) {
      const text = w.pop.value > 0 ? `+${w.pop.value}` : String(w.pop.value);
      digits(s, text, Math.round(w.x) - Math.floor(digitsWidth(text) / 2), GROUND - 38 - Math.floor((40 - w.pop.left) / 6), w.pop.value > 0 ? "g" : "r");
    } else if (w.shrug > 0) digits(s, "0", Math.round(w.x) - 1, GROUND - 36, "m");

    // the bar: health as the reference shows it, whole numbers, never zero while she lives
    panel(s, 3, 3, 98, 13);
    draw(s, sprite("heart", now === "down" ? 1 : 0), 6, 6);
    bar(s, 16, 6, 62, 7, w.body.health / DEFAULT_PARAMS.maxHealth, now === "protected" ? "p" : "r");
    digits(s, displayHealth(w.body), 82, 7, "k");
  },

  state: (w) => phase(w.body),

  autoplay(tick, w) {
    // down: wait a moment, then get up; after that walk to the apple and back to the middle
    if (phase(w.body) === "down") return tick % 90 > 60 ? ["a"] : [];
    if (between(tick % 600, 470, 600)) {
      const apple = w.apples[0];
      if (apple !== undefined && Math.abs(apple - w.x) > 2) return [apple > w.x ? "right" : "left"];
    }
    if (Math.abs(w.x - 96) > 3 && w.apples.length === 0) return [w.x > 96 ? "left" : "right"];
    return [];
  },
};
