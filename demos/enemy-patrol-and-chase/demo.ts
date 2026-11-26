/* Enemy patrol and chase, playable: a guard beetle walks its route in front of a honey jar, and the
   beekeeper wants the jar. Where the beetle walks, when it sees her, how long it pauses, how fast it
   runs, where it searches and when it gives up and walks home are this blueprint's reference code.
   The tall grass that hides a crouching figure, the jar, being caught and starting over on the left
   are the demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, W, block, digits, dot, draw, keycap, line, newStage, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, ranges, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 8; // pixels for one of the blueprint's units: the sight of 7 is 56 pixels
const GROUND = 104;
const HOME = 15; // the middle of the beetle's route, in units
const START = 2;
const SPEED = 5 / 60; // her speed in units a tick: a little over the beetle's chase, as the blueprint advises
const JAR = 28;
/** Patches of tall grass, from and to in units: crouching in one hides her. */
const GRASS: [number, number][] = [
  [3, 5.5],
  [13.5, 16],
];
const EYE = GROUND - 9;

function doubled(p: Pixels): Pixels {
  const out = newStage(p.width * 2, p.height * 2);
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const from = ((y >> 1) * p.width + (x >> 1)) * 4;
      out.data.set(p.data.subarray(from, from + 4), (y * out.width + x) * 4);
    }
  }
  return out;
}

const guard = [0, 1].map((f) => doubled(recolor(sprite("beetle", f), { r: "g", p: "l" })));

interface World {
  enemy: State;
  x: number;
  walk: number;
  facing: 1 | -1;
  crouching: boolean;
  jars: number;
  caught: number;
  /** Ticks left of the flash after being caught. */
  flash: number;
  tick: number;
  held: Button[];
}

const px = (u: number) => Math.round(u * UNIT);
const inGrass = (x: number) => GRASS.some(([a, b]) => x >= a && x <= b);

/** Dots along a line, every third pixel: a line of sight. */
function dotted(s: Parameters<typeof dot>[0], x0: number, y0: number, x1: number, y1: number, ink: Parameters<typeof dot>[3]): void {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
  for (let i = 0; i <= n; i++) dot(s, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, ink);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper sneaks towards a honey jar past a big green beetle that walks back and forth between two posts, its line of sight drawn as dots in front of it. When she comes into the dots a yellow mark pops up over it, then a red one, and it runs at her; she ducks into tall grass, and it stops where it last saw her with a question mark, then walks home.",
      de: "Eine Imkerin als Pixel Art schleicht zu einem Honigglas an einem großen grünen Käfer vorbei, der zwischen zwei Pfosten hin und her läuft; seine Sichtlinie ist als Punkte vor ihm gezeichnet. Kommt sie in die Punkte, erscheint ein gelbes Zeichen über ihm, dann ein rotes, und er rennt auf sie zu; sie duckt sich ins hohe Gras, und er bleibt mit einem Fragezeichen dort stehen, wo er sie zuletzt sah, dann geht er heim.",
    },
    caption: {
      en: "It notices her 7 units ahead and only 2 behind, pauses half a second, then runs at 4.5 units a second; she runs at 5. Once it has her it keeps her up to 11 away. Crouched in the grass she cannot be seen: it goes to the last place it saw her, looks for 3 seconds and walks home.",
      de: "Er bemerkt sie 7 Einheiten vor sich und nur 2 hinter sich, wartet eine halbe Sekunde und rennt dann mit 4,5 Einheiten pro Sekunde; sie läuft 5. Hat er sie einmal, behält er sie bis 11 Abstand im Blick. Geduckt im Gras ist sie unsichtbar: Er geht zur Stelle, wo er sie zuletzt sah, sucht 3 Sekunden und geht heim.",
    },
    try: {
      en: "Walk up behind the beetle: it does not turn until you are 2 away. Let it see you from the edge of the grass and crouch while the yellow mark shows: it goes back to its walk. Let it chase you, then crouch in the grass: it stops right next to you and gives up. Hide in the middle grass and let it walk past to reach the jar.",
      de: "Geh von hinten an den Käfer heran: Er dreht sich erst um, wenn du 2 entfernt bist. Lass dich vom Grasrand aus sehen und duck dich, solange das gelbe Zeichen da ist: Er geht weiter seinen Weg. Lass dich jagen und duck dich dann ins Gras: Er bleibt direkt neben dir stehen und gibt auf. Versteck dich im mittleren Gras, lass ihn vorbeigehen und hol das Glas.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["down"], en: "crouch", de: "ducken" },
  ],
  posterTicks: 720,

  start: () => ({ enemy: initialState(P, HOME), x: START, walk: 0, facing: 1, crouching: false, jars: 0, caught: 0, flash: 0, tick: 0, held: [] }),

  step(w, input) {
    const tick = w.tick + 1;
    const crouching = input.held.down;
    const move = crouching ? 0 : ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * SPEED;
    let x = Math.max(0.5, Math.min(29.5, w.x + move));
    const enemy = step(w.enemy, { playerX: x, hidden: crouching && inGrass(x) }, P, TICK);
    let { jars, caught } = w;
    let flash = Math.max(0, w.flash - 1);
    // the jar: taken home, and she starts again on the left
    if (x >= JAR - 0.5) {
      jars++;
      x = START;
    }
    // caught: back to the start; the beetle carries on by its own rules
    if (phase(enemy) === "chasing" && Math.abs(enemy.x - x) < 0.6) {
      caught++;
      x = START;
      flash = 40;
    }
    const held = (["left", "right", "down"] as Button[]).filter((b) => input.held[b]);
    return { enemy, x, walk: stepPhase(w.walk, (x - w.x) * UNIT), facing: move > 0 ? 1 : move < 0 ? -1 : w.facing, crouching, jars, caught, flash, tick, held };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    draw(s, sprite("tree"), 178, GROUND - 18);
    block(s, 0, GROUND, W, 31, "grass");
    // the posts at the two ends of the route
    for (const end of [HOME - P.patrolRadius, HOME + P.patrolRadius]) {
      rect(s, px(end) - 1, GROUND - 12, 3, 12, "t");
      rect(s, px(end) - 2, GROUND - 13, 5, 2, "h");
    }
    draw(s, sprite("jar"), px(JAR) - 4, GROUND - 9);

    const e = w.enemy;
    const mode = phase(e);
    const ex = px(e.x);
    const eye = ex + e.facing * 10;
    // its sight: dots ahead as far as it notices, red and further while it has her; a small ring for what it hears behind
    const known = mode === "noticing" || mode === "chasing";
    const reach = (known ? ranges(P).lose : P.sightRange) * UNIT;
    const ink = mode === "chasing" ? "r" : mode === "noticing" ? "o" : "m";
    dotted(s, eye, EYE, eye + e.facing * reach, EYE - 8, ink);
    dotted(s, eye, EYE, eye + e.facing * reach, EYE + 8, ink);
    line(s, eye + e.facing * reach, EYE - 8, eye + e.facing * reach, EYE + 8, ink);
    if (mode === "searching") {
      const sx = px(e.lastSeenX);
      line(s, sx - 2, GROUND + 3, sx + 2, GROUND + 7, "r");
      line(s, sx + 2, GROUND + 3, sx - 2, GROUND + 7, "r");
    }

    const shown = w.flash === 0 || Math.floor(w.flash / 4) % 2 === 0;
    if (shown) keeper(s, px(w.x), GROUND, { phase: w.walk, facing: w.facing, pose: w.crouching ? "crouch" : "walk" });
    draw(s, guard[Math.floor(w.tick / (mode === "chasing" || mode === "searching" ? 5 : 10)) % 2], ex - 12, GROUND - 16, { flip: e.facing < 0 });
    // the tall grass in front of everything
    for (const [a, b] of GRASS) {
      for (let x = px(a); x <= px(b); x += 2) {
        const h = 12 + ((x * 7) % 5);
        line(s, x, GROUND - 1, x + (Math.floor(w.tick / 30 + x) % 2), GROUND - h, x % 4 === 0 ? "g" : "l");
      }
    }
    // what is on its mind: noticed, after her, looking for her
    if (mode === "noticing") digits(s, "!", ex - 1, GROUND - 26, "o");
    if (mode === "chasing") digits(s, "!!", ex - 3, GROUND - 26, "r");
    if (mode === "searching") digits(s, "?", ex - 1, GROUND - 26, "k");

    panel(s, 3, 3, 64, 12);
    draw(s, sprite("jar"), 6, 4);
    digits(s, w.jars, 17, 6, "k");
    draw(s, recolor(sprite("beetle"), { r: "g", p: "l" }), 32, 5);
    digits(s, w.caught, 48, 6, "r");
    keycap(s, W - 13, 4, w.held.includes("down"));
  },

  state: (w) => phase(w.enemy),

  autoplay(tick, w) {
    const t = tick % 720;
    const mode = phase(w.enemy);
    const hide = (GRASS[0][0] + GRASS[0][1]) / 2;
    // walk up towards the route and wait; once the beetle has seen her, run back into the grass and crouch there
    if (mode !== "patrol" || t >= 420) {
      if (Math.abs(w.x - hide) > 0.1) return [w.x > hide ? "left" : "right"];
      return ["down"];
    }
    if (w.x < 11) return ["right"];
    return [];
  },
};
