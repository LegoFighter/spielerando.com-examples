/* Invincibility frames, playable: a cave passage with a bed of spikes and a stone that slams down
   from the ceiling, and a honey jar on the far side. The spikes touch her on every tick she stands
   on them; whether a touch takes health, how long she is protected and when the stone's piercing
   blow goes through anyway are this blueprint's reference code. The walking, the stone's rhythm and
   the jar are the demo's own. The strip in the floor is a record of the last ticks: grey where the
   spikes touched, red where a touch took health, pink while she was protected. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, bar, block, digits, dither, dot, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, shown, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 102;
const START = 14;
const SPIKES = { from: 52, to: 124 }; // the bed of spikes, in pixels along the floor
const STONE = { x: 140, w: 26 }; // the slamming stone's left edge and width
const JAR = 222; // reach this and the jar is carried home
const SPIKE_HIT = 1; // one point of health per touch that lands
const STONE_HIT = 3; // the stone's blow, piercing: it ignores protection
const CYCLE = 150; // ticks of the stone's rhythm, counted from the start of a round
const SLAM = 60; // the tick of the rhythm on which it strikes the floor
const FALL = 6; // ticks it takes to drop
const SIT = 14; // ticks it sits on the floor
const RISE = 18; // ticks it takes to rise again
const STRIP = 150; // ticks the record at the top keeps

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** Ticks since this round began: the stone's rhythm counts from it. */
  roundTick: number;
  rounds: number;
  jars: number;
  /** Ticks she has been lying down. */
  downFor: number;
  /** The last ticks, oldest first: 1 the spikes touched, 2 a touch took health, 4 she was protected, 8 the stone struck. */
  strip: number[];
  /** Hits of the spikes that landed in this round, for the autoplay. */
  landed: number;
  /** True on the tick a new round began. */
  fresh: boolean;
}

/** Ticks since the stone last struck the floor. */
const sinceSlam = (roundTick: number) => (((roundTick - SLAM) % CYCLE) + CYCLE) % CYCLE;
/** How far down the stone is, 0 up to 1 on the floor. */
const stoneAt = (roundTick: number) => {
  const d = sinceSlam(roundTick);
  if (d < SIT) return 1;
  if (d < SIT + RISE) return 1 - (d - SIT) / RISE;
  if (d >= CYCLE - FALL) return (d - (CYCLE - FALL)) / FALL;
  return 0;
};
const onSpikes = (x: number) => x > SPIKES.from + 2 && x < SPIKES.to - 2;
const underStone = (x: number) => x > STONE.x - 3 && x < STONE.x + STONE.w + 3;

function fresh(w: World | null): World {
  return {
    body: initialState(P),
    x: START,
    facing: 1,
    walk: 0,
    tick: w ? w.tick : 0,
    roundTick: 0,
    rounds: w ? w.rounds + 1 : 0,
    jars: w ? w.jars : 0,
    downFor: 0,
    strip: w ? w.strip : new Array<number>(STRIP).fill(0),
    landed: 0,
    fresh: w !== null,
  };
}

function drawStone(s: Stage, drop: number) {
  const top = 14 + Math.round(drop * (GROUND - 14 - 22 - 14));
  line(s, STONE.x + 6, 0, STONE.x + 6, top, "n");
  line(s, STONE.x + STONE.w - 7, 0, STONE.x + STONE.w - 7, top, "n");
  rect(s, STONE.x, top, STONE.w, 22, "k");
  rect(s, STONE.x + 1, top + 1, STONE.w - 2, 20, "m");
  rect(s, STONE.x + 1, top + 15, STONE.w - 2, 6, "n");
  rect(s, STONE.x + 4, top + 4, 5, 2, "e");
  rect(s, STONE.x + 15, top + 9, 6, 2, "n");
  for (let i = 0; i < STONE.w - 2; i += 4) {
    dot(s, STONE.x + 2 + i, top + 22, "k");
    dot(s, STONE.x + 3 + i, top + 22, "k");
    dot(s, STONE.x + 2 + i, top + 23, "k");
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper crosses a cave on a bed of spikes, and a stone on two chains slams down behind it. When a spike takes a heart she blinks and a small bar over her hat runs down; a strip below her marks every touch in grey and every touch that hurt in red, a second apart. The stone hurts her even while she blinks.",
      de: "Eine Imkerin als Pixel Art geht in einer Höhle über ein Bett aus Stacheln, dahinter kracht ein Stein an zwei Ketten herab. Nimmt ihr ein Stachel ein Herz, blinkt sie, und ein kleiner Balken über ihrem Hut läuft ab; ein Streifen unter ihr zeigt jede Berührung grau und jede, die wehgetan hat, rot, eine Sekunde auseinander. Der Stein trifft sie auch, während sie blinkt.",
    },
    caption: {
      en: "The spikes touch her on every tick, yet only one touch a second takes a heart: a hit that lands protects her for 1 second, and touches in that time change nothing, not even the time left. The stone's blow pierces: it takes 3 hearts through the protection and leaves the bar as it was.",
      de: "Die Stacheln berühren sie in jedem Tick, und doch nimmt nur eine Berührung pro Sekunde ein Herz: Ein Treffer schützt sie 1 Sekunde lang, und Berührungen in dieser Zeit ändern nichts, nicht einmal die verbleibende Zeit. Der Schlag des Steins geht durch: Er nimmt 3 Herzen trotz Schutz und lässt den Balken, wie er war.",
    },
    try: {
      en: "Stop on the spikes and count: the red marks in the strip come exactly one second apart, however long you stay, with grey touches in between that did nothing. Then walk under the stone while you still blink: it takes 3 hearts anyway. Wait for the bar to run out before the stone and slip under it when it is up.",
      de: "Bleib auf den Stacheln stehen und zähl mit: Die roten Striche im Streifen kommen genau eine Sekunde auseinander, egal wie lange du bleibst, dazwischen graue Berührungen, die nichts bewirkt haben. Dann geh unter den Stein, solange du noch blinkst: Er nimmt trotzdem 3 Herzen. Warte vor dem Stein, bis der Balken leer ist, und schlüpf drunter durch, wenn er oben ist.",
    },
  },
  controls: [{ buttons: ["left", "right"], en: "walk", de: "gehen" }],
  posterTicks: 543,

  start: () => fresh(null),

  step(w, input) {
    const now = phase(w.body);
    if (now === "down") {
      // lying still for a moment, then a new round from the left
      if (w.downFor >= 80) return { ...fresh(w), tick: w.tick + 1 };
      const body = step(w.body, { hit: 0, pierce: false, heal: 0 }, P, TICK);
      return { ...w, body, tick: w.tick + 1, roundTick: w.roundTick + 1, downFor: w.downFor + 1, strip: [...w.strip.slice(1), 0], fresh: false };
    }
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(6, Math.min(W - 6, w.x + move));
    const roundTick = w.roundTick + 1;
    const slam = sinceSlam(roundTick) === 0 && underStone(x);
    const touch = onSpikes(x);
    // the stone pierces; on the spikes every tick is a touch
    const hit = slam ? STONE_HIT : touch ? SPIKE_HIT : 0;
    const body = step(w.body, { hit, pierce: slam, heal: 0 }, P, TICK);
    const mark = (touch ? 1 : 0) | (body.hurt > 0 && !slam ? 2 : 0) | (body.protectLeft > 0 ? 4 : 0) | (slam ? 8 : 0);
    const next: World = {
      ...w,
      body,
      x,
      facing: move !== 0 ? move : w.facing,
      walk: stepPhase(w.walk, move),
      tick: w.tick + 1,
      roundTick,
      strip: [...w.strip.slice(1), mark],
      landed: w.landed + (body.hurt > 0 && !slam ? 1 : 0),
      fresh: false,
    };
    // the jar reached: carried home, and a new round
    if (x >= JAR && phase(body) !== "down") return { ...fresh(next), jars: w.jars + 1 };
    return next;
  },

  draw(w, s) {
    sky(s, "cave");
    // the cave's roof and the floor
    rect(s, 0, 0, W, 10, "x");
    for (let x = 0; x < W; x += 7) rect(s, x, 10, 4, 2 + Math.floor((x * 7) % 5), "x");
    draw(s, sprite("torch", Math.floor(w.tick / 9)), 26, GROUND - 40);
    draw(s, sprite("torch", Math.floor(w.tick / 9) + 1), 204, GROUND - 40);
    block(s, 0, GROUND, W, H - GROUND, "stone");
    // the jar on a ledge of rock at the far end
    draw(s, sprite("rock"), JAR - 2, GROUND - 6);
    draw(s, sprite("jar"), JAR, GROUND - 15);

    const drop = stoneAt(w.roundTick);
    drawStone(s, drop);

    const now = phase(w.body);
    if (now === "down") keeper(s, w.x, GROUND, { pose: "crouch", facing: w.facing, colors: { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } });
    // the flicker comes from the time left only; it decides nothing
    else if (shown(w.body, P)) keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: "walk" });
    // the spikes in front of her boots
    for (let x = SPIKES.from; x < SPIKES.to; x += 8) draw(s, sprite("spikes"), x, GROUND - 4);
    if (sinceSlam(w.roundTick) < 6) {
      draw(s, sprite("puff", 0), STONE.x - 6, GROUND - 5);
      draw(s, sprite("puff", 0), STONE.x + STONE.w, GROUND - 5);
    }
    // the protection left, as a bar over her hat
    if (now === "protected") bar(s, Math.round(w.x) - 8, GROUND - 32, 16, 4, w.body.protectLeft / P.protectTime, "s");

    // hearts and the jars carried home, up in the roof
    panel(s, 3, 2, 60, 11);
    for (let i = 0; i < P.maxHealth; i++) draw(s, sprite("heart", i < w.body.health ? 0 : 1), 6 + i * 9, 4);
    panel(s, W - 33, 2, 30, 12);
    draw(s, sprite("jar"), W - 30, 3);
    digits(s, w.jars, W - 18, 5, "k");
    // the record of the last ticks, set into the floor: the newest on the right
    const left = Math.round((W - STRIP) / 2);
    panel(s, left - 3, GROUND + 9, STRIP + 6, 18, "w");
    w.strip.forEach((mark, i) => {
      const x = left + i;
      if (mark & 4) rect(s, x, GROUND + 11, 1, 14, "p");
      if (mark & 8) rect(s, x, GROUND + 11, 1, 14, "v");
      else if (mark & 2) rect(s, x, GROUND + 11, 1, 14, "r");
      else if (mark & 1) rect(s, x, GROUND + 17, 1, 2, "m");
    });
    // a dot for every whole second, so the gaps can be read
    for (let x = left + STRIP - 1 - (w.tick % 60); x >= left; x -= 60) dot(s, x, GROUND + 25, "k");
  },

  state: (w) => phase(w.body),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    if (phase(w.body) === "down") return [];
    const now = phase(w.body);
    const since = sinceSlam(w.roundTick);
    if (w.rounds % 2 === 0) {
      // first round: stand on the spikes for three hits, then stand under the stone while still protected
      if (w.x >= 112 && w.x < 113 && w.landed < 3) return [];
      if (w.x >= 150 && w.x < 151) return [];
      return ["right"];
    }
    // second round: walk over the spikes, then wait before the stone until the bar is gone and the stone is up again
    if (w.x >= STONE.x - 10 && w.x < STONE.x - 6 && (now === "protected" || since < SIT + RISE + 4 || since > CYCLE - FALL - STONE.w - 12)) return [];
    return ["right"];
  },
};
