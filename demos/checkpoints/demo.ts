/* Checkpoints, playable: a cave with two flags, four gems, a beetle and a pit. Which flag counts,
   which gems are safe, when the beekeeper comes back after a death and how long hits do nothing
   after that are this blueprint's reference code. The walking, the jump, the beetle's round, the
   pit and the exit door are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dither, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const GROUND = 104;
const START = 14;
const SPEED = 1; // pixels a tick: the demo's own
const JUMP = 3.2; // the jump: pixels a tick up at the start, and what gravity takes off each tick
const GRAVITY = 0.2;
const MARKERS = [
  { n: 1, x: 60 },
  { n: 2, x: 174 },
];
const GEMS = [36, 72, 106, 196];
const PIT = { from: 138, to: 158 };
const EXIT = 222;
/** The beetle walks to and fro between these two places, half a pixel a tick. */
const BEETLE = { from: 50, to: 116, speed: 0.5, start: 116 };
const CHEERS = 40; // ticks of joy at the exit before the cave starts over

/** Where a gem is: still in the cave, carried since the last flag (lost with a death), or banked at a flag. */
type Gem = "there" | "loose" | "banked";

interface World {
  run: State;
  tick: number;
  x: number;
  /** Height above the ground, pixels; below zero she is falling into the pit. */
  up: number;
  vy: number;
  facing: number;
  walk: number;
  gems: Gem[];
  /** Where she went down, and whether it was the pit. */
  downAt: { x: number; up: number; fell: boolean };
  /** Ticks into the cheer at the exit, 0 before. */
  cheer: number;
  restart: boolean;
}

function beetleAt(tick: number): { x: number; dir: number } {
  const span = BEETLE.to - BEETLE.from;
  const along = (BEETLE.start - BEETLE.from + span * 2 - tick * BEETLE.speed) % (span * 2);
  const pos = ((along % (span * 2)) + span * 2) % (span * 2);
  // first leftwards from its start, then back
  return pos <= span ? { x: BEETLE.from + pos, dir: -1 } : { x: BEETLE.from + span * 2 - pos, dir: 1 };
}

const overPit = (x: number) => x > PIT.from + 2 && x < PIT.to - 2;
const returnX = (s: State) => MARKERS.find((m) => m.n === s.checkpoint)?.x ?? START;

const fresh = (): World => ({ run: initialState(), tick: 0, x: START, up: 0, vy: 0, facing: 1, walk: 0, gems: GEMS.map(() => "there"), downAt: { x: 0, up: 0, fell: false }, cheer: 0, restart: false });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks through a cave past two flags, picking up gems. She touches the first flag and it turns green; a beetle then knocks her down, and after a short wait she comes back at that flag, blinking, while the beetle walks through her. The gems she took after the flag are back in their places.",
      de: "Eine Imkerin als Pixel Art geht durch eine Höhle an zwei Fahnen vorbei und sammelt Edelsteine. Sie berührt die erste Fahne, und die wird grün; dann wirft ein Käfer sie um, und nach einer kurzen Pause kommt sie blinkend an dieser Fahne zurück, während der Käfer durch sie hindurchläuft. Die Steine, die sie nach der Fahne genommen hatte, liegen wieder an ihrem Platz.",
    },
    caption: {
      en: "A flag only counts if its number is higher than the green one. After a death she waits 1.2 seconds and comes back at the green flag, and for 1.5 seconds hits do nothing; the pit still does. Gems in the chest are safe, the ones carried since the flag go back.",
      de: "Eine Fahne zählt nur, wenn ihre Nummer höher ist als die der grünen. Nach einem Tod wartet sie 1,2 Sekunden und kommt an der grünen Fahne zurück, und 1,5 Sekunden lang wirken Treffer nicht; die Grube schon. Steine in der Truhe sind sicher, die seit der Fahne getragenen kommen zurück.",
    },
    try: {
      en: "Pick up a gem, then let the beetle catch you before the next flag: the gem number goes back to 0 and the gem lies in the cave again. Touch flag 2, walk back to flag 1 and die: you come back at 2. Right after coming back, walk into the beetle: nothing happens until the blinking stops.",
      de: "Nimm einen Stein und lass dich vor der nächsten Fahne vom Käfer erwischen: Die Steinzahl geht auf 0 zurück, und der Stein liegt wieder in der Höhle. Berühr Fahne 2, geh zurück zu Fahne 1 und stirb: Du kommst an der 2 zurück. Lauf gleich nach dem Zurückkommen in den Käfer: Es passiert nichts, bis das Blinken aufhört.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "jump", de: "springen" },
  ],
  posterTicks: 432, // the run ends at the exit on tick 431 and starts over: a loop without a jump

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    // at the exit: a moment of joy, then the cave starts over
    if (w.cheer > 0) {
      if (w.cheer >= CHEERS) return { ...fresh(), restart: true };
      return { ...w, tick, cheer: w.cheer + 1, restart: false };
    }
    const down = phase(w.run) === "respawning";
    let { x, up, vy, facing, walk } = w;
    let moved = 0;
    if (!down) {
      const onGround = up === 0;
      const move = (input.held.right ? SPEED : 0) - (input.held.left ? SPEED : 0);
      if (up >= 0) {
        const nx = Math.max(6, Math.min(W - 6, x + move));
        moved = nx - x;
        x = nx;
      }
      if (move !== 0) facing = Math.sign(move);
      if (onGround && input.pressed.a && !overPit(x)) vy = JUMP;
      if (vy !== 0 || up !== 0 || overPit(x)) {
        up += vy;
        vy -= GRAVITY;
        // back on the ground, unless the ground is not there
        if (up <= 0 && !overPit(x) && w.up >= 0) {
          up = 0;
          vy = 0;
        }
      }
      if (onGround && up === 0) walk = stepPhase(walk, moved);
    }

    const beetle = beetleAt(tick);
    const hit = !down && Math.abs(beetle.x - x) < 8 && up < 8;
    const fell = !down && up < -30;
    const touched = down ? null : MARKERS.find((m) => Math.abs(m.x - x) < 4 && up < 20)?.n ?? null;
    const taking = down ? [] : GEMS.map((g, i) => (w.gems[i] === "there" && Math.abs(g - x) < 5 && up < 24 ? i : -1)).filter((i) => i >= 0);

    const run = step(w.run, { touched, hit, fell, pickups: taking.length }, DEFAULT_PARAMS, TICK);

    // the gems follow what the reference counted, never the other way round
    let gems = w.gems;
    let downAt = w.downAt;
    if (run.deaths > w.run.deaths) downAt = { x, up, fell };
    else if (!down) {
      gems = gems.map((g, i) => (taking.includes(i) ? "loose" : g));
      if (run.banked > w.run.banked) gems = gems.map((g) => (g === "loose" ? "banked" : g));
    }
    if (run.respawned) {
      gems = gems.map((g) => (g === "loose" ? "there" : g));
      x = returnX(run);
      up = 0;
      vy = 0;
      facing = 1;
    }
    const cheer = !down && phase(run) !== "respawning" && x >= EXIT - 2 && up === 0 ? 1 : 0;
    return { run, tick, x, up, vy, facing, walk, gems, downAt, cheer, restart: false };
  },

  draw(w, s) {
    sky(s, "cave");
    // the ground, with the pit
    block(s, 0, GROUND, PIT.from, H - GROUND, "stone");
    block(s, PIT.to, GROUND, W - PIT.to, H - GROUND, "stone");
    rect(s, PIT.from, GROUND, PIT.to - PIT.from, H - GROUND, "x");
    dither(s, PIT.from, GROUND, PIT.to - PIT.from, 6, "z");
    // where the cave starts, and the way out
    rect(s, 0, GROUND - 22, 8, 22, "x");
    rect(s, 8, GROUND - 22, 1, 22, "n");
    draw(s, sprite("door", 0), EXIT - 4, GROUND - 18);
    draw(s, sprite("torch", Math.floor(w.tick / 10)), 30, GROUND - 46);
    draw(s, sprite("torch", Math.floor(w.tick / 10) + 1), 140, GROUND - 52);

    // the flags: green is the one she comes back to, grey ones are behind it, red ones still ahead
    for (const m of MARKERS) {
      const active = w.run.checkpoint === m.n;
      const behind = w.run.checkpoint > m.n;
      const flag = active ? recolor(sprite("flag"), { r: "g" }) : behind ? recolor(sprite("flag"), { r: "m" }) : sprite("flag");
      draw(s, flag, m.x, GROUND - 12);
      panel(s, m.x - 3, GROUND - 22, 9, 9, active ? "l" : "c");
      digits(s, m.n, m.x, GROUND - 20, "k");
    }
    GEMS.forEach((g, i) => {
      if (w.gems[i] === "there") draw(s, sprite("gem"), g - 3, GROUND - 10 - (Math.floor((w.tick + i * 9) / 20) % 2));
    });

    const beetle = beetleAt(w.tick);
    draw(s, sprite("beetle", Math.floor(w.tick / 8)), beetle.x - 6, GROUND - 8, { flip: beetle.dir < 0 });

    const now = phase(w.run);
    if (now === "respawning") {
      // where she went down, and over the place she will come back to a bar that fills
      if (!w.downAt.fell) {
        keeper(s, w.downAt.x, GROUND - Math.round(w.downAt.up), { pose: "crouch", facing: w.facing, colors: { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } });
        draw(s, sprite("puff", Math.floor(w.tick / 12)), w.downAt.x - 3, GROUND - 30);
      }
      const back = returnX(w.run);
      bar(s, back - 8, GROUND - 40, 16, 5, 1 - w.run.respawnLeft / DEFAULT_PARAMS.respawnDelay, "y");
      draw(s, turned(sprite("arrow"), 2), back - 2, GROUND - 33);
    } else {
      const blinking = w.run.graceLeft > 0;
      const y = GROUND - Math.round(w.up);
      if (!blinking || Math.floor(w.tick / 4) % 2 === 0) keeper(s, w.x, y, { phase: w.walk, facing: w.facing, pose: w.up !== 0 ? "air" : "walk", arm: w.cheer > 0 ? Math.PI - 0.3 : undefined });
      if (blinking) bar(s, Math.round(w.x) - 7, y - 30, 14, 4, w.run.graceLeft / DEFAULT_PARAMS.graceTime, "s");
      if (w.cheer > 0) for (let i = 0; i < 3; i++) draw(s, sprite("star"), w.x - 14 + i * 11, y - 36 - ((w.cheer + i * 5) % 12));
    }

    // safe in the chest, and carried since the last flag
    panel(s, 3, 3, 66, 16);
    draw(s, sprite("chest"), 6, 5);
    digits(s, w.run.banked, 23, 9, "k");
    draw(s, sprite("gem"), 38, 7);
    digits(s, w.run.pickups, 48, 9, w.run.pickups > 0 ? "o" : "k");
    // how often she went down
    panel(s, W - 30, 3, 27, 16);
    draw(s, recolor(sprite("puff", 0), { e: "n" }), W - 26, 9);
    digits(s, w.run.deaths, W - 7 - digitsWidth(w.run.deaths), 9, "k");
  },

  state: (w) => phase(w.run),
  restarted: (w) => w.restart,

  autoplay(_tick, w) {
    if (phase(w.run) === "respawning" || w.cheer > 0) return [];
    // the first time, she walks on past the flag and into the beetle
    if (w.run.deaths === 0) return ["right"];
    // back at the flag: stand still while she blinks and let the beetle walk through her
    if (w.run.graceLeft > 0) return [];
    // then on: behind a beetle that walks away, wait until it turns; jump it as it comes, and the pit
    const beetle = beetleAt(w.tick);
    const ahead = beetle.x - w.x;
    if (w.up === 0 && beetle.dir > 0 && ahead > -8 && ahead < 24) return [];
    const jump = w.up === 0 && ((beetle.dir < 0 && ahead > 9 && ahead < 16) || (w.x >= 126 && w.x < 134));
    return jump ? ["right", "a"] : ["right"];
  },
};
