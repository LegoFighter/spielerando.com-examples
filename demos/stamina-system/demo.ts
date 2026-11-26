/* Stamina, playable: the beekeeper knocked a wasps' nest, and the swarm chases her across a long
   meadow to her cottage. Walking, the wasps catch up; sprinting, she pulls away; a leap carries her
   over a rock. What a sprint and a leap cost, whether a leap happens at all, the wait before the bar
   refills and when she is worn out are this blueprint's reference code (step). The meadow, the
   rocks, the swarm and the speeds are the demo's own, and so is the naming of the diagram's state,
   since the reference has no function for it: a tick that spent is "spend", then worn out, the
   wait, a full bar, else refilling. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, recoveryLevel, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const WALK = 0.8;
const SPRINT = 1.8;
const SWARM = 1.5; // the wasps: faster than walking, slower than a sprint
const LEAP = 30; // a leap over a rock costs this, all or nothing
const LEAP_TICKS = 32;
const CLIMB_TICKS = 50; // without a leap, climbing over a rock takes this long
const ROCKS = [230, 470, 640];
const HOUSE = 780;
const START = 40;
const SAFE_TICKS = 90;

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  tick: number;
  /** Ticks into a leap, or -1 on the ground. */
  leap: number;
  /** Ticks spent climbing the rock she stands against. */
  climb: number;
  swarm: number;
  stings: number;
  sting: number;
  /** A leap she pressed for that did not happen. */
  refused: number;
  safe: number;
  /** She has been worn out once this round. */
  wornOnce: boolean;
  rounds: number;
  fresh: boolean;
}

function begin(rounds: number): World {
  return { body: initialState(P), x: START, facing: 1, walk: 0, moving: false, tick: 0, leap: -1, climb: 0, swarm: START - 40, stings: 0, sting: 0, refused: 0, safe: 0, wornOnce: false, rounds, fresh: false };
}

function stateOf(w: World): string {
  const b = w.body;
  if (b.spent > 0) return "spend";
  if (b.exhausted) return "worn";
  if (b.delayLeft > 1e-9) return "wait";
  return b.stamina >= P.maxStamina ? "full" : "refill";
}

const rockAhead = (x: number) => ROCKS.find((r) => r - x > 0 && r - x < 12);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper runs across a long meadow towards her cottage with a swarm of wasps behind her. A green bar at the top drains while she sprints and pulls away; a leap over a rock takes a chunk at once. When the bar is empty it turns grey, she can only walk and the wasps catch up, until it has refilled to the mark.",
      de: "Eine Imkerin als Pixel Art rennt über eine lange Wiese zu ihrem Häuschen, hinter ihr ein Schwarm Wespen. Ein grüner Balken oben sinkt, während sie sprintet und davonzieht; ein Sprung über einen Felsen nimmt auf einmal ein Stück. Ist der Balken leer, wird er grau, sie kann nur noch gehen, und die Wespen holen auf, bis er sich bis zur Marke gefüllt hat.",
    },
    caption: {
      en: "Sprinting costs 18 a second of 100, a leap 30, and a leap needs all 30 or does not happen. After any spending the bar waits 0.7 seconds, then refills 30 a second. Run it empty and she is worn out until it is back at 25.",
      de: "Sprinten kostet 18 pro Sekunde von 100, ein Sprung 30, und ein Sprung braucht alle 30 oder findet nicht statt. Nach jedem Verbrauch wartet der Balken 0,7 Sekunden und füllt sich dann um 30 pro Sekunde. Läufst du ihn leer, ist sie erschöpft, bis er wieder bei 25 ist.",
    },
    try: {
      en: "Sprint the whole way and watch the bar run dry: she slows to a walk and the wasps sting until the bar reaches the mark. Next time ease off before a rock and keep 30 for the leap; with 29 she cannot leap and has to climb while the wasps close in.",
      de: "Sprinte den ganzen Weg und sieh, wie der Balken leer läuft: Sie wird langsam, und die Wespen stechen, bis der Balken die Marke erreicht. Nimm beim nächsten Mal vor einem Felsen Tempo raus und heb dir 30 für den Sprung auf; mit 29 kann sie nicht springen und muss klettern, während die Wespen aufholen.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "sprint, hold", de: "sprinten, halten" },
    { buttons: ["a"], en: "leap over a rock", de: "über Felsen springen" },
  ],
  posterTicks: 720,

  start: () => begin(0),

  step(w, input) {
    const tick = w.tick + 1;
    if (w.safe > 0) {
      // home: the swarm gives up; after a moment the chase starts over
      if (w.safe >= SAFE_TICKS) return { ...begin(w.rounds + 1), tick, fresh: true };
      const body = step(w.body, { action: "rest" }, P, TICK);
      return { ...w, body, tick, safe: w.safe + 1, swarm: w.swarm - 1.5, moving: false, fresh: false, sting: Math.max(0, w.sting - 1) };
    }
    const dir = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let leap = w.leap >= 0 ? w.leap + 1 : -1;
    if (leap >= LEAP_TICKS) leap = -1;
    // a leap is a burst: it happens only if the reference lets the whole cost through
    const tryLeap = input.pressed.a && leap < 0;
    const sprinting = input.held.b && dir !== 0;
    const body = step(w.body, tryLeap ? { action: "burst", cost: LEAP } : sprinting ? { action: "sprint" } : { action: "rest" }, P, TICK);
    let refused = Math.max(0, w.refused - 1);
    if (tryLeap && body.spent > 0) leap = 0;
    else if (tryLeap) refused = 24;
    // she is as fast as the reference let her be: a sprint only counts if it spent something
    const fast = sprinting && body.spent > 0 && !tryLeap;
    // a leap is a quick bound, as fast as a sprint
    const speed = dir === 0 ? 0 : fast || leap >= 0 ? SPRINT : WALK;
    let x = w.x + dir * speed;
    let climb = 0;
    // a rock stops her on the ground; she climbs over it slowly
    const blocking = ROCKS.find((r) => w.x <= r - 6 && x > r - 6);
    if (leap < 0 && blocking !== undefined) {
      climb = w.climb + 1;
      x = climb >= CLIMB_TICKS ? blocking + 8 : blocking - 6;
      if (climb >= CLIMB_TICKS) climb = 0;
    }
    x = Math.max(8, Math.min(HOUSE, x));

    // the swarm follows, never past her; touching her, it stings now and then
    const swarm = Math.min(x - 3, w.swarm + SWARM);
    const close = x - swarm < 6;
    let { stings, sting } = w;
    sting = Math.max(0, sting - 1);
    if (close && tick % 40 === 0) {
      stings++;
      sting = 20;
    }
    return { ...w, body, x, facing: dir !== 0 ? dir : w.facing, walk: stepPhase(w.walk, dir * speed), moving: dir !== 0 && x !== w.x, tick, leap, climb, swarm, stings, sting, refused, safe: x >= HOUSE ? 1 : 0, wornOnce: w.wornOnce || body.exhausted, fresh: false };
  },

  draw(w, s) {
    const cam = Math.max(0, Math.min(HOUSE + 40 - W, w.x - 90));
    sky(s, "meadow", cam / 8);
    block(s, 0, GROUND, W, H - GROUND, "grass", Math.round(cam));
    // the broken nest by the old tree at the start, the rocks, the cottage at the end
    const at = (wx: number) => Math.round(wx - cam);
    draw(s, sprite("tree"), at(6), GROUND - 18);
    draw(s, sprite("hive"), at(12), GROUND - 10);
    for (let i = 0; i < 16; i++) {
      const fx = at(60 + i * 47 + ((i * 13) % 17));
      if (fx > -8 && fx < W) draw(s, sprite(i % 3 === 0 ? "bush" : "flower"), fx, GROUND - (i % 3 === 0 ? 5 : 7));
    }
    for (const r of ROCKS) draw(s, sprite("rock"), at(r) - 5, GROUND - 6);
    const hx = at(HOUSE + 10);
    rect(s, hx - 15, GROUND - 25, 32, 25, "k");
    rect(s, hx - 14, GROUND - 24, 30, 24, "t");
    for (let y = GROUND - 21; y < GROUND; y += 4) rect(s, hx - 14, y, 30, 1, "h");
    for (let i = 0; i < 18; i++) rect(s, hx - 17 + i * 2, GROUND - 25 - Math.min(i, 17 - i), 2, Math.min(i, 17 - i) + 1, "r");
    rect(s, hx + 8, GROUND - 18, 6, 6, "k");
    rect(s, hx + 9, GROUND - 17, 4, 4, "a");
    draw(s, sprite("door"), hx - 8, GROUND - 18);

    const now = stateOf(w);
    const jump = w.leap >= 0 ? Math.round(Math.sin((w.leap / LEAP_TICKS) * Math.PI) * 14) : 0;
    const tired = now === "worn";
    keeper(s, at(w.x), GROUND - jump, { phase: w.walk, facing: w.facing, pose: w.leap >= 0 ? "air" : w.climb > 0 ? "climb" : w.moving ? "walk" : "stand", colors: w.sting > 0 && Math.floor(w.tick / 4) % 2 === 0 ? { c: "p" } : undefined });
    // worn out: drops of sweat
    if (tired) for (let i = 0; i < 2; i++) draw(s, sprite("drop"), at(w.x) - 6 + i * 9, GROUND - 30 - ((w.tick / 3 + i * 7) % 6));
    // a leap that the bar could not pay for
    if (w.refused > 0) {
      const cx = at(w.x);
      for (const d of [0, 1]) {
        line(s, cx - 3 + d, GROUND - 35, cx + 3 + d, GROUND - 29, "r");
        line(s, cx + 3 + d, GROUND - 35, cx - 3 + d, GROUND - 29, "r");
      }
    }
    for (let i = 0; i < 5; i++) {
      const wx = at(w.swarm) - 6 - i * 5 + Math.round(Math.sin((w.tick + i * 23) / 7) * 2);
      draw(s, sprite("wasp", Math.floor(w.tick / 4) + i), wx - 5, GROUND - 26 + ((i * 7) % 12) + Math.round(Math.cos((w.tick + i * 11) / 9) * 2));
    }

    // the bar, the mark she must refill to after running dry, and the stings
    panel(s, 3, 3, 116, 14);
    draw(s, sprite("bolt"), 6, 6);
    const ink = tired ? "m" : now === "spend" ? "o" : "g";
    bar(s, 15, 6, 82, 8, w.body.stamina / P.maxStamina, ink);
    const mark = 16 + Math.round((80 * recoveryLevel(P)) / P.maxStamina);
    rect(s, mark, 4, 1, 12, tired ? "r" : "n");
    digits(s, Math.floor(w.body.stamina), 101, 7, tired ? "r" : "k");
    panel(s, W - 44, 3, 41, 14);
    draw(s, sprite("wasp", 0), W - 41, 6);
    const text = String(w.stings);
    digits(s, text, W - 8 - digitsWidth(text), 8, "k");
  },

  state: stateOf,
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // run right; sprint until worn out once, after that sprint from 50 and stop at 35; leap at each rock
    if (w.safe > 0) return [];
    const keys: ("right" | "a" | "b")[] = ["right"];
    const b = w.body;
    const sprint = !b.exhausted && (!w.wornOnce || b.stamina >= 50 || (b.spent > 0 && b.stamina > 35));
    if (sprint) keys.push("b");
    if (rockAhead(w.x) !== undefined && w.leap < 0 && w.climb === 0) keys.push("a");
    return keys;
  },
};
