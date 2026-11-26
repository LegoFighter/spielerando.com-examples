/* Hunger and thirst, playable: a camp in dry hills, a spring on one side and an apple tree on the
   other. How fast food and water drain, when one counts as low or empty, how much fits and how much
   harm an empty one does, by the exact time it was empty, are this blueprint's reference code (step,
   phase). The clock, the spring, the apples, the nap in the tent and the health that the harm is
   taken from are the demo's own: the blueprint only reports harm and leaves health to the game. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, bubble, digits, digitsWidth, disc, draw, panel, rect, sky, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, lowLevel, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
/** Game seconds a tick: the demo's clock runs a minute for every second of play, or water would last eleven minutes. */
const SECONDS = 1;
const NAP = 600; // a nap in the tent: ten minutes, handed to the reference as one single step
const GULP = 25;
const APPLE = 30;
const SPRING = 30;
const TENT = 74;
const TREE = 184;
const HEALTH = 100;
const REGROW = 300; // ticks until an apple grows back
const SLEEP_TICKS = 60; // how long the nap is shown
const FAINT_TICKS = 120;
const ON_THE_WAY = 370; // seconds the trip has gone when the demo starts

/** The tent, its door open. */
const TENT_PICTURE = make(`
..........k..........
.........kok.........
........koook........
.......koooook.......
......koooooook......
.....kooooxooook.....
....kooooxxxooook....
...kooooxxxxxooook...
..kooooxxxxxxxooook..
.kooooxxxxxxxxxooook.
kkkkkkkkkkkkkkkkkkkkk
`)[0];

interface World {
  needs: State;
  health: number;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  tick: number;
  /** Game seconds since eight in the morning. */
  clock: number;
  /** Ticks until each of the tree's apples is back; 0 means it hangs there. */
  apples: number[];
  sleeping: number;
  /** The tick of the last nap, or -1. */
  napped: number;
  fainted: number;
  fresh: boolean;
  pop: { text: string; ink: "r" | "b" | "g"; left: number };
}

function begin(): World {
  // the trip has been going for a while: the reference drains the needs for those seconds in one step
  const needs = step(initialState(P), { eat: 0, drink: 0, effort: 1 }, P, ON_THE_WAY);
  return { needs, health: HEALTH, x: TENT, facing: 1, walk: 0, moving: false, tick: 0, clock: ON_THE_WAY, apples: [0, 0, 0], sleeping: 0, napped: -1, fainted: 0, fresh: false, pop: { text: "", ink: "r", left: 0 } };
}

const clockText = (seconds: number) => {
  const minutes = Math.floor(seconds / 60) + 8 * 60;
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h < 10 ? "0" : ""}${h}:${m < 10 ? "0" : ""}${m}`;
};

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper camps in dry hills between a spring on the left and an apple tree on the right, with a tent in the middle. Two gauges at the top show food and water running down, water faster; when water hits zero her hearts start to go. She eats apples, drinks at the spring, and naps in the tent while the clock jumps ten minutes at once.",
      de: "Eine Imkerin als Pixel Art zeltet in trockenen Hügeln zwischen einer Quelle links und einem Apfelbaum rechts, in der Mitte ein Zelt. Zwei Anzeigen oben zeigen Essen und Wasser sinken, Wasser schneller; ist das Wasser bei null, schwinden ihre Herzen. Sie isst Äpfel, trinkt an der Quelle und schläft im Zelt, während die Uhr auf einen Schlag zehn Minuten springt.",
    },
    caption: {
      en: "Water drains at 0.15 a second, food at 0.08, so thirst comes first; at 20 or less a need is low. An empty need costs 1 health a second, counted by the exact time it was empty, so a ten-minute nap taken in one step costs what ten minutes of play would.",
      de: "Wasser sinkt um 0,15 pro Sekunde, Essen um 0,08, darum kommt der Durst zuerst; ab 20 abwärts wird es knapp. Ein leerer Vorrat kostet 1 Leben pro Sekunde, gezählt nach der genauen Zeit, die er leer war, also kostet ein Nickerchen von zehn Minuten in einem Schritt so viel wie zehn Minuten Spiel.",
    },
    try: {
      en: "Eat three apples in a row: food stops at 100. Let the water run out and watch the hearts shrink, 1 health for every second of game time. Then drink to about 80 and nap: you wake up hurt by exactly the seconds the water was gone, about a minute, not the whole ten.",
      de: "Iss drei Äpfel hintereinander: Essen bleibt bei 100 stehen. Lass das Wasser ausgehen und sieh, wie die Herzen schwinden, 1 Leben für jede Sekunde Spielzeit. Trink dann bis etwa 80 und schlaf: Du wachst um genau die Sekunden verletzt auf, in denen das Wasser weg war, etwa eine Minute, nicht die ganzen zehn.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "drink, eat an apple", de: "trinken, Apfel essen" },
    { buttons: ["b"], en: "nap in the tent", de: "im Zelt schlafen" },
  ],
  posterTicks: 720,

  start: begin,

  step(w, input) {
    const tick = w.tick + 1;
    const pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    const apples = w.apples.map((left) => Math.max(0, left - 1));
    if (w.fainted > 0) {
      if (w.fainted >= FAINT_TICKS) return { ...begin(), tick, fresh: true };
      return { ...w, tick, fainted: w.fainted + 1, apples, fresh: false, pop };
    }
    if (w.sleeping > 0) return { ...w, tick, sleeping: w.sleeping - 1, apples, fresh: false, pop };

    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(12, Math.min(W - 16, w.x + move));
    let drink = 0;
    let eat = 0;
    let dt = SECONDS;
    let napped = w.napped;
    let sleeping = 0;
    let newPop = pop;
    if (input.pressed.a && Math.abs(x - SPRING) < 14) {
      drink = GULP;
      newPop = { text: `+${GULP}`, ink: "b", left: 30 };
    } else if (input.pressed.a && Math.abs(x - TREE) < 16) {
      const hanging = apples.findIndex((left) => left === 0);
      if (hanging >= 0) {
        eat = APPLE;
        apples[hanging] = REGROW;
        newPop = { text: `+${APPLE}`, ink: "g", left: 30 };
      }
    } else if (input.pressed.b && Math.abs(x - TENT) < 12) {
      // the nap: ten minutes go by in one single step
      dt = NAP;
      napped = tick;
      sleeping = SLEEP_TICKS;
    }
    const needs = step(w.needs, { eat, drink, effort: 1 }, P, dt);
    const health = Math.max(0, w.health - needs.damage);
    if (dt === NAP && needs.damage > 0) newPop = { text: `-${Math.round(needs.damage)}`, ink: "r", left: SLEEP_TICKS + 50 };
    return { needs, health, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move), moving: move !== 0, tick, clock: w.clock + dt, apples, sleeping, napped, fainted: health <= 0 ? 1 : 0, fresh: false, pop: newPop };
  },

  draw(w, s) {
    const night = w.sleeping > 0;
    sky(s, night ? "night" : "day", w.tick / 60);
    if (!night) disc(s, 40 + ((w.clock / 20) % 200), 30, 6, "y");
    else disc(s, 150, 30, 5, "e");
    block(s, 0, GROUND, W, H - GROUND, "sand");
    // the spring: a rock basin with water
    draw(s, sprite("rock"), SPRING - 14, GROUND - 6);
    draw(s, sprite("rock"), SPRING + 4, GROUND - 6);
    water(s, SPRING - 6, GROUND - 4, 12, 4, w.tick);
    // the tent
    draw(s, TENT_PICTURE, TENT - 10, GROUND - 11);
    // the apple tree with what hangs on it now
    draw(s, sprite("tree"), TREE - 8, GROUND - 18);
    const hang = [[-4, -13], [3, -15], [1, -9]];
    w.apples.forEach((left, i) => {
      if (left > 0) return;
      rect(s, TREE + hang[i][0], GROUND + hang[i][1], 3, 3, "r");
      rect(s, TREE + hang[i][0], GROUND + hang[i][1], 1, 1, "p");
    });

    const now = phase(w.needs, P);
    if (w.fainted > 0) keeper(s, w.x, GROUND, { pose: "crouch", facing: w.facing, colors: { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } });
    else if (!night) {
      keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.moving ? "walk" : "stand" });
      // what she longs for when a need is low or empty
      const thirsty = w.needs.water <= lowLevel(P);
      const hungry = w.needs.food <= lowLevel(P);
      if ((thirsty || hungry) && Math.floor(w.tick / 30) % 3 !== 2) {
        bubble(s, Math.round(w.x) + 4, GROUND - 42, thirsty && hungry ? 22 : 13, 13, Math.round(w.x) + 3);
        if (thirsty) draw(s, sprite("drop"), Math.round(w.x) + 8, GROUND - 39);
        if (hungry) draw(s, sprite("apple"), Math.round(w.x) + (thirsty ? 15 : 7), GROUND - 40);
      }
    }
    if (w.pop.left > 0 && (w.pop.left < 50 || w.pop.ink !== "r")) {
      const y = GROUND - 30 - Math.floor((50 - Math.min(50, w.pop.left)) / 8);
      digits(s, w.pop.text, Math.round(w.x) - Math.floor(digitsWidth(w.pop.text) / 2), y, w.pop.ink);
    }

    // the two needs, with the mark where they count as low, and the clock
    panel(s, 3, 3, 96, 24);
    draw(s, sprite("apple"), 6, 5);
    bar(s, 16, 6, 58, 6, w.needs.food / P.maxNeed, w.needs.food <= lowLevel(P) ? "o" : "g");
    draw(s, sprite("drop"), 7, 16);
    bar(s, 16, 16, 58, 6, w.needs.water / P.maxNeed, w.needs.water <= lowLevel(P) ? "o" : "b");
    for (const y of [5, 15]) rect(s, 16 + Math.round(58 * P.lowFraction), y, 1, 8, "r");
    digits(s, Math.ceil(w.needs.food), 78, 7, now === "empty" && w.needs.food <= 0 ? "r" : "k");
    digits(s, Math.ceil(w.needs.water), 78, 17, now === "empty" && w.needs.water <= 0 ? "r" : "k");
    // health, as the demo keeps it: five hearts
    panel(s, W - 58, 3, 55, 24);
    for (let i = 0; i < 5; i++) draw(s, sprite("heart", w.health >= (i + 0.5) * (HEALTH / 5) ? 0 : 1), W - 55 + i * 10, 6);
    // the nap is one step: the clock and the needs jump together
    digits(s, clockText(w.clock), W - 50, 17, night ? "v" : "k");
  },

  state: (w) => phase(w.needs, P),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    // each round: to the tree for two apples, to the spring too late, drink up, nap in the tent, then to the spring again
    const t = tick % 720;
    const napped = w.napped > tick - t;
    if (t < 40 || w.fainted > 0 || w.sleeping > 0) return [];
    if (t < 175) return w.x < TREE - 2 ? ["right"] : t === 156 || t === 170 ? ["a"] : [];
    if (!napped && t <= 390) return w.x > SPRING + 2 ? ["left"] : t % 15 === 0 ? ["a"] : [];
    if (!napped) return w.x < TENT - 1 ? ["right"] : ["b"];
    return w.x > SPRING + 2 ? ["left"] : t % 15 === 0 && w.needs.water < 60 ? ["a"] : [];
  },
};
