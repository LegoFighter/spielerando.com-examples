/* Doors, keys and switches, playable: a gate in the garden wall, a key on a stump and a lever by
   the wall, with the hives behind it. Whether the gate is locked, how far it is open, how long it
   stays up, what a press or the lever does, when a key is used up and that it never comes down on
   someone in the gateway are this blueprint's reference code. The gate slides up into the wall
   instead of swinging, so that its height is the reference's `openness` and can be seen. The
   walking, the stump, the hives and the way through are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const GROUND = 108;
const GATE = { x: 120, half: 8, height: 30 }; // the gateway: its middle, half its width, its height
const WALL = { from: 106, to: 134, top: 48 };
const IN_GATEWAY = 11; // she stands in the gateway when her middle is this close to the gate's
const REACH = 22; // she can press the gate from this far
const LEVER = 94;
const STUMP = 30;
const HIVE = 206;
const START = 64;
const HEAD_ROOM = 0.6; // the gate must be at least this far up for her to walk under it, ducking below 0.8
const CHEERS = 38;
const WAIT_UNDER = 380; // the autoplay stands under the gate until this tick

const LEVER_PICTURE = make(`
......k.
.....kmk
....kmk.
...kmk..
..kmk...
.kkkkkk.
kmmmmmmk
kkkkkkkk

.k......
kmk.....
.kmk....
..kmk...
...kmk..
.kkkkkk.
kmmmmmmk
kkkkkkkk
`);

interface World {
  door: State;
  tick: number;
  x: number;
  facing: number;
  walk: number;
  /** The key still lies on the stump. */
  keyThere: boolean;
  /** Ticks left of a rattle of the locked gate. */
  rattle: number;
  cheer: number;
  restart: boolean;
}

const fresh = (): World => ({ door: initialState(DEFAULT_PARAMS, true, 0), tick: 0, x: START, facing: 1, walk: 0, keyThere: true, rattle: 0, cheer: 0, restart: false });
const inGateway = (x: number) => Math.abs(x - GATE.x) < IN_GATEWAY;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a wooden gate in a stone garden wall, with hives behind it. The locked gate shakes when she pushes it. A lever lifts it while the padlock stays on, and when the lever goes back the gate drops and is still locked. With the key from a stump the lock comes off, and the gate will not come down while she stands under it.",
      de: "Eine Imkerin als Pixel Art steht an einem Holztor in einer Gartenmauer aus Stein, dahinter Bienenstöcke. Das verschlossene Tor wackelt, wenn sie dagegen drückt. Ein Hebel hebt es an, das Vorhängeschloss bleibt dran, und wenn der Hebel zurückgeht, fällt das Tor und ist noch verschlossen. Mit dem Schlüssel vom Baumstumpf geht das Schloss ab, und das Tor kommt nicht herunter, solange sie darunter steht.",
    },
    caption: {
      en: "The gate takes 0.6 seconds to go up or down, stays up 4 seconds when opened by hand, and the lock takes 1 key. The lever holds it up but never opens the lock. A press on a gate that is still rising does nothing, and nothing shuts while she stands in the gateway.",
      de: "Das Tor braucht 0,6 Sekunden hoch oder runter, bleibt 4 Sekunden oben, wenn sie es von Hand öffnet, und das Schloss nimmt 1 Schlüssel. Der Hebel hält es oben, öffnet aber nie das Schloss. Ein Druck auf ein Tor, das noch hochgeht, bewirkt nichts, und nichts schließt sich, solange sie im Tor steht.",
    },
    try: {
      en: "Push the gate before you have the key: it shakes and the key count stays 0. Pull the lever, then pull it back: the padlock is still there. Open the gate with the key, press again while it rises: it keeps rising. Stand under it until the bar runs out: it stays up until you step away.",
      de: "Drück gegen das Tor, bevor du den Schlüssel hast: Es wackelt, und die Schlüsselzahl bleibt 0. Zieh den Hebel und stell ihn zurück: Das Vorhängeschloss ist noch dran. Öffne mit dem Schlüssel und drück noch mal, während es hochgeht: Es geht weiter hoch. Bleib darunter stehen, bis der Balken leer ist: Es bleibt oben, bis du weggehst.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "push gate, pull lever", de: "Tor drücken, Hebel ziehen" },
  ],
  posterTicks: 492, // she reaches the hives and the garden starts over on tick 491: a loop without a jump

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    if (w.cheer > 0) {
      if (w.cheer >= CHEERS) return { ...fresh(), restart: true };
      return { ...w, tick, cheer: w.cheer + 1, door: step(w.door, { use: false, flip: false, pickup: false, blocked: inGateway(w.x) }, DEFAULT_PARAMS, TICK), restart: false };
    }
    // walking: the gate is in the way unless it is up far enough, but once she is under it she may move on
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let x = Math.max(6, Math.min(W - 6, w.x + move));
    if (!inGateway(w.x) && inGateway(x) && w.door.openness < HEAD_ROOM) x = w.x;
    const moved = x - w.x;

    const nearLever = Math.abs(x - LEVER) < 6;
    const flip = input.pressed.a && nearLever;
    const use = input.pressed.a && !nearLever && Math.abs(x - GATE.x) < REACH;
    const pickup = w.keyThere && Math.abs(x - STUMP) < 5;
    const door = step(w.door, { use, flip, pickup, blocked: inGateway(x) }, DEFAULT_PARAMS, TICK);

    const cheer = x >= HIVE - 6 ? 1 : 0;
    return {
      door,
      tick,
      x,
      facing: move !== 0 ? move : w.facing,
      walk: stepPhase(w.walk, moved),
      keyThere: w.keyThere && !pickup,
      rattle: door.event === "rattled" ? 24 : Math.max(0, w.rattle - 1),
      cheer,
      restart: false,
    };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the hive garden behind the wall
    draw(s, sprite("tree"), 220, GROUND - 18);
    draw(s, sprite("hive"), HIVE - 7, GROUND - 10);
    draw(s, sprite("hive"), HIVE + 12, GROUND - 10);
    draw(s, sprite("flower"), 150, GROUND - 7);
    draw(s, sprite("flower"), 176, GROUND - 7);
    for (let i = 0; i < 3; i++) draw(s, sprite("bee", Math.floor(w.tick / 3) + i), HIVE + Math.cos(w.tick / 30 + i * 2) * 18, GROUND - 26 + Math.sin(w.tick / 20 + i) * 6);
    // the stump with the key, and the lever
    rect(s, STUMP - 6, GROUND - 6, 12, 6, "t");
    rect(s, STUMP - 6, GROUND - 7, 12, 1, "d");
    if (w.keyThere) draw(s, sprite("key"), STUMP - 4, GROUND - 11 - (Math.floor(w.tick / 20) % 2));
    draw(s, LEVER_PICTURE[w.door.powered ? 1 : 0], LEVER - 4, GROUND - 8);

    // the wire from the lever to the gate: lit while the lever holds it
    rect(s, LEVER + 3, GROUND - 2, WALL.from - LEVER - 3, 1, w.door.powered ? "v" : "n");
    // the wall with the gateway, and the gate in it at the height the reference says
    const shake = w.rattle > 0 ? (Math.floor(w.rattle / 2) % 2 === 0 ? 1 : -1) : 0;
    const gx = GATE.x - GATE.half;
    rect(s, WALL.from, WALL.top, WALL.to - WALL.from, GROUND - WALL.top, "n");
    for (let y = WALL.top + 3; y < GROUND; y += 6) {
      for (let x = WALL.from + 1 + (((y - WALL.top - 3) / 6) % 2) * 4 - 4; x < WALL.to - 1; x += 8) {
        const from = Math.max(x, WALL.from + 1);
        const to = Math.min(x + 7, WALL.to - 1);
        if (to > from) rect(s, from, y, to - from, 5, "m");
      }
    }
    rect(s, WALL.from - 1, WALL.top, WALL.to - WALL.from + 2, 3, "e");
    rect(s, WALL.from - 1, WALL.top + 3, WALL.to - WALL.from + 2, 1, "k");
    rect(s, gx, GROUND - GATE.height, GATE.half * 2, GATE.height, "x");
    const hidden = Math.round(GATE.height * w.door.openness);
    for (let i = 0; i < GATE.half * 2; i += 4) {
      rect(s, gx + i + shake, GROUND - GATE.height, 4, GATE.height - hidden, "t");
      rect(s, gx + i + shake, GROUND - GATE.height, 1, GATE.height - hidden, "h");
    }
    if (GATE.height - hidden > 2) rect(s, gx + shake, GROUND - hidden - 3, GATE.half * 2, 2, "h");
    rect(s, gx - 1, GROUND - GATE.height - 1, GATE.half * 2 + 2, 1, "k");
    if (w.door.locked) draw(s, sprite("lock"), GATE.x - 3 + shake, Math.min(GROUND - 10, GROUND - hidden - 12));
    if (w.rattle > 0) digits(s, "x", GATE.x - 1, GROUND - GATE.height - 10, "r");

    const duck = inGateway(w.x) && w.door.openness < 0.8;
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: duck ? "crouch" : "walk", arm: w.cheer > 0 ? Math.PI - 0.3 : undefined });
    if (w.cheer > 0) for (let i = 0; i < 3; i++) draw(s, sprite("star"), w.x - 14 + i * 11, GROUND - 36 - ((w.cheer + i * 5) % 12));

    // how long the gate stays up by hand, over the wall
    if (w.door.holdLeft > 0) bar(s, GATE.x - 12, WALL.top - 8, 24, 5, w.door.holdLeft / DEFAULT_PARAMS.holdOpen, inGateway(w.x) && w.door.openness >= 1 ? "s" : "y");

    panel(s, 3, 3, 30, 13);
    draw(s, sprite("key"), 6, 7);
    digits(s, w.door.keys, 20, 7, "k");
  },

  state: (w) => phase(w.door),
  restarted: (w) => w.restart,

  autoplay(tick, w) {
    if (w.cheer > 0) return [];
    const toward = (to: number): ("left" | "right")[] => (Math.abs(w.x - to) < 1 ? [] : [w.x < to ? "right" : "left"]);
    // push the locked gate; lift it with the lever and let it drop: still locked
    if (tick < 42) return toward(GATE.x - 16);
    if (tick < 46) return ["a"];
    if (tick < 60) return toward(LEVER);
    if (tick < 64) return ["a"];
    if (tick < 125) return [];
    if (tick < 129) return ["a"];
    // fetch the key, open the gate with it
    if (w.keyThere) return toward(STUMP);
    if (w.door.locked) return Math.abs(w.x - (GATE.x - 16)) < 1 ? ["a"] : toward(GATE.x - 16);
    // walk under it to the far side and shut it by hand, stepping straight back under it
    if (w.door.holdLeft > 0) return w.x < GATE.x + 14 ? ["right"] : phase(w.door) === "open" ? ["a"] : [];
    if (tick < WAIT_UNDER) {
      if (w.x >= GATE.x + 14 && w.door.openness > 0.82) return [];
      return w.x > GATE.x + 6 ? ["left"] : [];
    }
    // then on to the hives: the gate comes down behind her
    return ["right"];
  },
};
