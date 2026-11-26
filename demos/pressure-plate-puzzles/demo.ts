/* Pressure plates, playable: a cellar with three plates in the floor and a door to the meadow. Carry
   a crate and two jars of honey onto the plates, stand on the last one, and run for the door. When a
   plate goes down, when it comes up again, and whether the door is open and for how much longer
   are this blueprint's reference code; what lies on each plate is added up by its loadOf. The
   cellar, the carrying and the weights of the things (a crate 1, a jar 0.5, the beekeeper 1) are
   the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, loadOf, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const PLATES = [60, 112, 162]; // the middle of each plate
const PLATE_W = 20;
const DOOR_X = 214; // the left edge of the doorway
const START = 14;
const SPEED = 1; // pixels a tick she walks: the demo's own
const ME = 1; // what the beekeeper weighs
const WEIGHT = { crate: 1, jar: 0.5 } as const;

interface Thing {
  kind: "crate" | "jar";
  x: number;
}

interface World {
  plates: State;
  x: number;
  facing: number;
  phase: number;
  things: Thing[];
  /** The thing she carries, by its place in `things`, or -1. */
  carried: number;
  /** How far the door has slid up, 0 to 1: it follows the reference's open, a little slower, for the eye. */
  lift: number;
  /** Times she got out through the door. */
  out: number;
  /** Ticks left of the moment outside, after which the cellar is set up again. */
  outside: number;
  restarted: boolean;
  tick: number;
}

const THINGS: Thing[] = [
  { kind: "crate", x: 28 },
  { kind: "jar", x: 38 },
  { kind: "jar", x: 46 },
];

const onPlate = (x: number, plate: number) => Math.abs(x - plate) <= PLATE_W / 2 - 2;

/** What lies on each plate: the things on it, and her with what she carries. */
function loads(w: { x: number; things: Thing[]; carried: number }): number[] {
  return PLATES.map((plate) => {
    const weights: number[] = w.things.filter((t, i) => i !== w.carried && onPlate(t.x, plate)).map((t) => WEIGHT[t.kind]);
    if (onPlate(w.x, plate)) weights.push(ME, w.carried >= 0 ? WEIGHT[w.things[w.carried].kind] : 0);
    return loadOf(weights);
  });
}

function fresh(out = 0): World {
  return { plates: initialState(P, PLATES.length), x: START, facing: 1, phase: 0, things: THINGS.map((t) => ({ ...t })), carried: -1, lift: 0, out, outside: 0, restarted: false, tick: 0 };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A dark cellar with three metal plates in the floor and a shut door on the right that leads out to a meadow. The beekeeper carries a crate onto the first plate and two jars of honey onto the second, then steps onto the third; three lamps over the door light up and it slides open. She runs for it, and a bar over the door shows how long it stays open after she left the plate.",
      de: "Ein dunkler Keller mit drei Metallplatten im Boden und einer geschlossenen Tür rechts, die auf eine Wiese führt. Die Imkerin trägt eine Kiste auf die erste Platte und zwei Honiggläser auf die zweite und stellt sich dann auf die dritte; drei Lampen über der Tür leuchten auf, und sie gleitet hoch. Sie rennt los, und ein Balken über der Tür zeigt, wie lange sie offen bleibt, nachdem sie die Platte verlassen hat.",
    },
    caption: {
      en: "A plate needs a weight of 1 to go down. One jar weighs 0.5 and does nothing alone; two on the same plate add up to 1. A plate comes up 0.3 seconds after the weight is gone, and the door stays open 1.5 seconds after the last plate let go, long enough to reach it.",
      de: "Eine Platte braucht ein Gewicht von 1, um nachzugeben. Ein Glas wiegt 0,5 und bewirkt allein nichts; zwei auf derselben Platte ergeben zusammen 1. Eine Platte kommt 0,3 Sekunden nachdem das Gewicht weg ist wieder hoch, und die Tür bleibt 1,5 Sekunden offen, nachdem die letzte Platte losgelassen hat, lang genug, um hinzukommen.",
    },
    try: {
      en: "Put one jar on a plate and walk away: the number under it stays red and the plate comes up. Bring the second jar and it stays down. With all three lamps lit, step off the last plate and run: the bar over the door runs out just after you could reach it. Hop off and on quickly and the plate does not even come up.",
      de: "Stell ein Glas auf eine Platte und geh weg: Die Zahl darunter bleibt rot, und die Platte kommt hoch. Bring das zweite Glas, und sie bleibt unten. Wenn alle drei Lampen leuchten, verlass die letzte Platte und renn: Der Balken über der Tür läuft erst ab, kurz nachdem du sie erreichen kannst. Spring schnell herunter und wieder drauf, und die Platte kommt gar nicht erst hoch.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "pick up, put down", de: "aufheben, abstellen" },
  ],
  posterTicks: 540,

  start: () => fresh(),

  step(w, input) {
    if (w.outside > 0) {
      // out in the meadow for a moment; then the cellar is set up again for the next try
      if (w.outside === 1) return { ...fresh(w.out), tick: w.tick + 1, restarted: true };
      return { ...w, outside: w.outside - 1, restarted: false, tick: w.tick + 1 };
    }
    const move = ((input.held.right ? 1 : 0) - (input.held.left ? 1 : 0)) * SPEED;
    // the door blocks the way while it is down
    const wall = w.lift > 0.8 ? W + 10 : DOOR_X - 6;
    const x = Math.max(6, Math.min(wall, w.x + move));
    let things = w.things;
    let carried = w.carried;
    if (input.pressed.a) {
      if (carried >= 0) {
        // put it down at her feet
        things = things.map((t, i) => (i === carried ? { ...t, x } : t));
        carried = -1;
      } else {
        let best = -1;
        things.forEach((t, i) => {
          if (Math.abs(t.x - x) < 10 && (best < 0 || Math.abs(t.x - x) < Math.abs(things[best].x - x))) best = i;
        });
        carried = best;
      }
    }
    if (carried >= 0) things = things.map((t, i) => (i === carried ? { ...t, x } : t));
    const plates = step(w.plates, { loads: loads({ x, things, carried }) }, P, TICK);
    const lift = Math.max(0, Math.min(1, w.lift + (plates.open ? 1 / 12 : -1 / 12)));
    const through = x > DOOR_X + 12;
    return {
      plates,
      x,
      facing: move !== 0 ? Math.sign(move) : w.facing,
      phase: stepPhase(w.phase, move),
      things,
      carried,
      lift,
      out: through ? w.out + 1 : w.out,
      outside: through ? 60 : 0,
      restarted: false,
      tick: w.tick + 1,
    };
  },

  draw(w, s) {
    sky(s, "cave");
    // the meadow behind the door, and the cellar's right wall around the doorway
    rect(s, DOOR_X, GROUND - 28, W - DOOR_X, 28, "i");
    block(s, DOOR_X, GROUND, W - DOOR_X, H - GROUND, "grass");
    draw(s, sprite("flower"), DOOR_X + 16, GROUND - 7);
    draw(s, sprite("bush"), DOOR_X + 12, GROUND - 5);
    rect(s, DOOR_X - 4, 0, 4, GROUND, "n");
    rect(s, DOOR_X - 4, 0, W - DOOR_X + 4, GROUND - 28, "n");
    for (let y = 4; y < GROUND - 28; y += 8) for (let x = DOOR_X - 4 + ((y / 8) % 2) * 6; x < W; x += 12) rect(s, x, y, 11, 1, "z");
    rect(s, DOOR_X - 4, GROUND - 28, W - DOOR_X + 4, 1, "k");
    block(s, 0, GROUND, DOOR_X, H - GROUND, "stone");
    for (const tx of [36, 136]) draw(s, sprite("torch", Math.floor(w.tick / 10) + tx), tx, GROUND - 52);

    // the door: planks that slide up into the wall
    const doorTop = GROUND - 28 - Math.round(w.lift * 26);
    for (let y = Math.max(GROUND - 28, doorTop); y < doorTop + 28; y++) {
      rect(s, DOOR_X, y, 12, 1, (y - doorTop) % 7 === 0 ? "h" : "t");
      rect(s, DOOR_X + 5, y, 1, 1, "h");
    }

    // three lamps over the door, one for each plate
    w.plates.plates.forEach((plate, i) => {
      const lx = DOOR_X - 2 + i * 9;
      rect(s, lx, GROUND - 48, 8, 8, "k");
      rect(s, lx + 1, GROUND - 47, 6, 6, plate.pressed ? "y" : "z");
      if (plate.pressed) rect(s, lx + 2, GROUND - 46, 2, 2, "w");
    });
    // how long the door stays open without every plate down: the bar runs out
    if (w.plates.open) bar(s, DOOR_X - 2, GROUND - 38, 26, 5, w.plates.holdLeft / P.holdTime, phase(w.plates) === "grace" ? "o" : "l");

    // the plates: up, or sunk flush with the floor; under each, the weight on it
    const now = loads(w);
    PLATES.forEach((px, i) => {
      const plate = w.plates.plates[i];
      rect(s, px - PLATE_W / 2 - 1, GROUND - 1, PLATE_W + 2, 4, "k");
      rect(s, px - PLATE_W / 2, plate.pressed ? GROUND : GROUND - 2, PLATE_W, 2, plate.pressed ? "y" : "m");
      if (!plate.pressed) rect(s, px - PLATE_W / 2, GROUND - 2, PLATE_W, 1, "e");
      const text = String(Math.round(now[i] * 10) / 10);
      panel(s, px - 9, GROUND + 9, 18, 9, "k", "n");
      digits(s, text, px - Math.floor(digitsWidth(text) / 2), GROUND + 11, now[i] >= P.pressWeight ? "l" : now[i] > 0 ? "r" : "m");
      // a plate held down only by its short wait: a bar that drains
      if (plate.pressed && now[i] < P.pressWeight) bar(s, px - 8, GROUND + 20, 16, 4, plate.releaseLeft / P.releaseDelay, "o");
    });

    // the things on the floor, and the one she carries over her head
    w.things.forEach((t, i) => {
      if (i === w.carried) return;
      const plate = PLATES.find((px) => onPlate(t.x, px));
      const sunk = plate !== undefined && w.plates.plates[PLATES.indexOf(plate)].pressed ? 0 : -2;
      if (t.kind === "crate") draw(s, sprite("crate"), t.x - 5, GROUND - 10 + sunk);
      else draw(s, sprite("jar"), t.x - 4, GROUND - 9 + sunk);
    });
    if (w.outside === 0) {
      keeper(s, w.x, GROUND, { phase: w.phase, facing: w.facing, arm: w.carried >= 0 ? Math.PI : undefined });
      if (w.carried >= 0) {
        const t = w.things[w.carried];
        if (t.kind === "crate") draw(s, sprite("crate"), w.x - 5, GROUND - 33);
        else draw(s, sprite("jar"), w.x - 4, GROUND - 32);
      }
    } else {
      // outside: a star over the doorway
      draw(s, sprite("star"), DOOR_X + 2, GROUND - 40 - Math.floor((60 - w.outside) / 6));
    }
    panel(s, 3, 3, 30, 12);
    draw(s, sprite("star"), 5, 5);
    digits(s, w.out, 15, 6, "k");
  },

  state: (w) => phase(w.plates),
  restarted: (w) => w.restarted,

  autoplay(_tick, w) {
    if (w.outside > 0) return [];
    // fetch the crate to the first plate, a jar to the second, the other jar too, stand on the third, run
    const goals: [number, boolean][] = [];
    const [crate, jar1, jar2] = w.things;
    const placed = (t: Thing, plate: number) => onPlate(t.x, plate) && w.carried !== w.things.indexOf(t);
    if (!placed(crate, PLATES[0])) goals.push([w.carried === 0 ? PLATES[0] : crate.x, true]);
    else if (!placed(jar1, PLATES[1])) goals.push([w.carried === 1 ? PLATES[1] : jar1.x, true]);
    else if (!placed(jar2, PLATES[1])) goals.push([w.carried === 2 ? PLATES[1] + 4 : jar2.x, true]);
    else if (!w.plates.open) goals.push([PLATES[2], false]);
    else goals.push([W, false]);
    const [target, act] = goals[0];
    if (Math.abs(target - w.x) >= SPEED) return [target > w.x ? "right" : "left"];
    // there: pick up or put down, a short press now and then so that each one is a new press
    return act && w.tick % 12 === 0 ? ["a"] : [];
  },
};
