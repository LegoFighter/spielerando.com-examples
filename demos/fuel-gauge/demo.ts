/* Fuel gauge, playable: the beekeeper drives a hive to the far meadow on a little motor cart. How
   much the engine burns, how much push it gives on the last stretch, when it cuts out, whether it
   starts and how much of a can or the pump fits in the tank are this blueprint's reference code
   (step, phase). The road, the rolling of the cart, the can by the road and the pump are the demo's
   own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, disc, dot, draw, keycap, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, IDLE, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const ROAD = 640; // the road comes round again after this many pixels
const TOP_SPEED = 1; // pixels a tick at full power
const CAN = 20; // fuel in a can by the road
const CAN_AT = 266;
const NOSE = 16; // from the middle of the cart to its front wheel, which reaches the can
const PUMP_AT = 430;
const PUMP_FLOW = 1; // units the pump offers each tick
const BARN_AT = 20;
const ROLL = 0.012; // how much speed the cart loses each tick when the engine pushes less
const START_FUEL = 14; // the morning's tank: a full one would take twelve seconds to reach the reserve

const CAN_PICTURE = make(`
.kkk...
.krk...
kkkkkk.
krrprrk
krprrrk
krrrrrk
krrrrrk
krrrrrk
kkkkkkk
`)[0];

const PUMP = make(`
.kkkkkkk..
.kwwwwwk..
.kwkkkwk..
.kwwwwwk..
.kkkkkkk..
.krrrrrkk.
.krpprrk.k
.krrrrrk.k
.krrrrrk.k
.krrrrrk.k
.krrrrrk..
.krrrrrk..
kkkkkkkkk.
`)[0];

interface World {
  tank: State;
  /** Where the cart is along the road, and how fast it rolls. */
  x: number;
  v: number;
  tick: number;
  /** Fuel left in the can by the road, put back each time round. */
  can: number;
  lap: number;
  gas: boolean;
  /** Ticks left to show that the gas did nothing because the engine is off. */
  shrug: number;
}

function morning(): State {
  // the tank as the reference holds it, with this morning's fuel in it
  return step({ ...initialState(P), fuel: START_FUEL }, IDLE, P, 0);
}

const wrap = (x: number) => ((x % ROAD) + ROAD) % ROAD;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper drives a small red motor cart with a hive on its back along a country road. A round gauge at the top falls from full towards empty; on the last red stretch a lamp blinks and the cart slows down, then the engine dies and the cart rolls to a stop. She pours in a red fuel can, starts the engine again and drives on to a pump.",
      de: "Eine Imkerin als Pixel Art fährt mit einem kleinen roten Motorkarren, einen Bienenstock hinten drauf, eine Landstraße entlang. Eine runde Anzeige oben fällt von voll Richtung leer; auf dem letzten roten Stück blinkt eine Lampe, und der Karren wird langsamer, dann geht der Motor aus, und der Karren rollt aus. Sie gießt einen roten Kanister ein, startet den Motor neu und fährt weiter zu einer Zapfsäule.",
    },
    caption: {
      en: "Full gas burns 4.2 a second of a 60 tank, idling 0.2. The last 9 are the reserve: the cart gets only 60 percent of its push, as a warning. At zero the engine stops, and fuel alone does not start it again.",
      de: "Vollgas verbraucht 4,2 pro Sekunde von einem 60er-Tank, Leerlauf 0,2. Die letzten 9 sind die Reserve: Der Karren bekommt nur noch 60 Prozent Schub, als Warnung. Bei null bleibt der Motor stehen, und Sprit allein startet ihn nicht wieder.",
    },
    try: {
      en: "Hold the gas until the lamp blinks and feel the cart slow down. Let it run dry before the can, keep holding the gas as you roll onto it: the tank fills, but nothing moves until you start the engine. At the pump the tank stops at 60.",
      de: "Halt das Gas, bis die Lampe blinkt, und spür, wie der Karren langsamer wird. Lass ihn vor dem Kanister leerlaufen und halte beim Ausrollen weiter Gas: Der Tank füllt sich, aber nichts bewegt sich, bis du den Motor startest. An der Zapfsäule bleibt der Tank bei 60 stehen.",
    },
  },
  controls: [
    { buttons: ["right"], en: "gas", de: "Gas geben" },
    { buttons: ["a"], en: "start the engine", de: "Motor starten" },
    { buttons: ["b"], en: "stop the engine", de: "Motor aus" },
  ],
  posterTicks: 720,

  start: () => ({ tank: morning(), x: BARN_AT + 30, v: 0, tick: 0, can: CAN, lap: 0, gas: false, shrug: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const here = wrap(w.x);
    // the can by the road gives what it holds as the cart rolls over it; the pump gives while the cart stands at it
    const atCan = w.can > 0 && Math.abs(here + NOSE - CAN_AT) < 10;
    const atPump = Math.abs(here - PUMP_AT) < 12 && w.v < 0.05;
    const offer = atCan ? w.can : atPump ? PUMP_FLOW : 0;
    const tank = step(w.tank, { start: input.pressed.a, stop: input.pressed.b, throttle: input.held.right ? 1 : 0, refuel: offer }, P, TICK);
    const can = atCan ? w.can - tank.accepted : w.can;

    // the cart: pushed by the power the engine gave, slowed by the road
    const push = tank.power * TOP_SPEED;
    const v = push > w.v ? w.v + (push - w.v) * 0.04 : Math.max(push, w.v - ROLL);
    let x = w.x + v;
    let lap = w.lap;
    let fresh = can;
    if (x >= ROAD * (lap + 1)) {
      lap++;
      fresh = CAN;
    }
    const shrug = input.held.right && !tank.running ? 2 : Math.max(0, w.shrug - 1);
    return { tank, x, v, tick, can: fresh, lap, gas: input.held.right, shrug };
  },

  draw(w, s) {
    const cam = w.x - 70;
    sky(s, "day", cam / 6);
    block(s, 0, GROUND, W, H - GROUND, "grass", Math.round(cam));
    // the road
    rect(s, 0, GROUND + 3, W, 6, "d");
    for (let i = -1; i < 9; i++) {
      const mx = Math.round(i * 32 - (cam % 32));
      rect(s, mx, GROUND + 5, 10, 1, "y");
    }
    // trees and bushes along the way, the same on every lap
    for (let i = 0; i < ROAD / 40; i++) {
      const at = i * 40 + Math.floor((((i * 37) % 11) / 11) * 20);
      for (const round of [-1, 0, 1]) {
        const sx = Math.round(at + Math.floor(w.x / ROAD + round) * ROAD - cam);
        if (sx < -20 || sx > W + 4) continue;
        if (Math.abs(at - CAN_AT) < 24 || Math.abs(at - PUMP_AT) < 30 || at < BARN_AT + 40) continue;
        if (i % 3 === 0) draw(s, sprite("tree"), sx - 8, GROUND - 18);
        else draw(s, sprite("bush"), sx - 6, GROUND - 5);
      }
    }
    const lapStart = Math.floor(w.x / ROAD) * ROAD;
    const place = (at: number) => [at + lapStart - cam, at + lapStart + ROAD - cam].map(Math.round);
    // the barn the trip starts from, the can by the road and the pump
    for (const sx of place(BARN_AT)) {
      rect(s, sx - 16, GROUND - 26, 34, 26, "r");
      for (let i = 0; i < 18; i++) rect(s, sx - 18 + i, GROUND - 26 - Math.min(i, 17 - i), 2, 1, "h");
      draw(s, sprite("door"), sx - 5, GROUND - 18);
    }
    for (const sx of place(CAN_AT)) if (w.can > 0) {
      draw(s, CAN_PICTURE, sx - 3, GROUND - 9);
      digits(s, Math.ceil(w.can), sx - Math.floor(digitsWidth(Math.ceil(w.can)) / 2), GROUND - 17, "k");
    }
    for (const sx of place(PUMP_AT)) draw(s, PUMP, sx - 5, GROUND - 13);

    // the cart: a bed with a hive, a seat, a red bonnet with a pipe that smokes while the engine runs
    const cx = Math.round(w.x - cam);
    const left = cx - 16;
    draw(s, sprite("hive"), left + 1, GROUND - 22);
    rect(s, left, GROUND - 12, 18, 4, "t");
    rect(s, left, GROUND - 12, 18, 1, "h");
    keeper(s, left + 21, GROUND - 9, { pose: "crouch", facing: 1, arm: 1.4 });
    rect(s, left + 24, GROUND - 16, 10, 8, "r");
    rect(s, left + 24, GROUND - 16, 10, 1, "p");
    rect(s, left + 33, GROUND - 14, 1, 5, "k");
    rect(s, left + 26, GROUND - 21, 2, 5, "n");
    rect(s, left, GROUND - 8, 34, 2, "k");
    for (const wx of [left + 5, left + 28]) {
      disc(s, wx, GROUND - 4, 4, "k");
      disc(s, wx, GROUND - 4, 2, "m");
      const turn = w.x / 4;
      dot(s, wx + Math.round(Math.cos(turn) * 3), GROUND - 4 + Math.round(Math.sin(turn) * 3), "e");
    }
    if (w.tank.running) {
      const puffs = w.tank.power > 0.7 ? 3 : w.tank.power > 0 ? 2 : 1;
      for (let i = 0; i < puffs; i++) {
        const age = (w.tick + i * 8) % 24;
        if (age < 16) draw(s, sprite("puff"), left + 24 - age / 2, GROUND - 28 - age / 2);
      }
    }
    // gas held with the engine off: a red cross over the bonnet
    if (w.shrug > 0 && Math.floor(w.tick / 8) % 2 === 0) {
      for (const d of [0, 1]) {
        line(s, left + 26 + d, GROUND - 34, left + 32 + d, GROUND - 28, "r");
        line(s, left + 32 + d, GROUND - 34, left + 26 + d, GROUND - 28, "r");
      }
    }

    // the gauge: a needle from empty to full, the reserve in red, and a lamp
    panel(s, 3, 3, 76, 26);
    const gx = 22;
    const gy = 24;
    for (let i = 0; i <= 40; i++) {
      const share = i / 40;
      const a = Math.PI + share * Math.PI;
      dot(s, gx + Math.cos(a) * 15, gy + Math.sin(a) * 15, share <= P.reserveFraction ? "r" : "n");
    }
    const share = w.tank.fuel / P.tankSize;
    const a = Math.PI + share * Math.PI;
    for (const d of [0, 1]) line(s, gx, gy - d, gx + Math.cos(a) * 12, gy + Math.sin(a) * 12 - d, "k");
    dot(s, gx + Math.cos(a) * 12, gy + Math.sin(a) * 12, "r");
    rect(s, gx - 3, gy - 1, 7, 3, "k");
    const now = phase(w.tank);
    const lamp = now === "dry" ? "r" : now === "reserve" && Math.floor(w.tick / 10) % 2 === 0 ? "o" : "n";
    disc(s, 47, 11, 3, lamp);
    digits(s, w.tank.fuel.toFixed(1), 42, 19, now === "dry" ? "r" : "k");
    // the engine: lit while it runs
    disc(s, 66, 11, 3, w.tank.running ? "g" : "n");
    keycap(s, 62, 17, w.gas);
  },

  state: (w) => phase(w.tank),

  autoplay(tick, w) {
    const now = phase(w.tank);
    const at = wrap(w.x);
    const atPump = Math.abs(at - PUMP_AT) < 12;
    // start, drive until the engine dies and keep the gas on while rolling onto the can; start again;
    // let go in time to roll to a stop at the pump, fill up, switch off
    if (tick === 20 || (now === "off" && tick > 60 && w.v < 0.02 && !atPump)) return ["a"];
    if (atPump && w.v < 0.05) return w.tank.fuel >= P.tankSize - 0.01 && now !== "off" ? ["b"] : [];
    const stopping = (w.v * w.v) / (2 * ROLL);
    if (tick > 30 && at < PUMP_AT - stopping - 2) return ["right"];
    return [];
  },
};
