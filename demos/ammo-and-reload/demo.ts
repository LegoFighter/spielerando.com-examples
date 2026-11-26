/* Ammo and reload, playable: wasps stream towards the hive, and the beekeeper squirts water at them
   from a spray bottle that she refills from her watering can. The bottle is the weapon, the can is
   the reserve. When a squirt goes off, when a refill starts, how long it takes and what moves from
   the can into the bottle are this blueprint's reference code (step, phase). The wasps, the rain
   cloud that fills the can and the walking, which stops a refill, are the demo's own. */

import { type Demo, TICK, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, digitsWidth, dot, draw, panel, pips, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 106;
const HOME = 150;
const START_RESERVE = 8; // a nearly empty can, so that the bottle and the can both run out within a minute
const RAIN = 5; // drops a rain cloud puts into the can each time one lands on her
const CYCLE = 720;
const SHOT_SPEED = 4;
const REACH = 64; // a squirt flies this far, then drops into the grass
const WASP_SPEED = 1.2;
const ROW = GROUND - 17; // head height, where the bottle is held

const BOTTLE = make(`
.kkkk..
kwwwkkk
.kkk...
.ksk...
kssbk..
ksbbk..
ksbbk..
.kkk...
`)[0];

const CAN = make(`
....kkkk....
...k....k...
kkkkkkkkkk..
kmeeemmmmk.k
kmemmmmmmkkk
kmmmmmmmmk..
kmmmmmmmmk..
kmmmmmmmmk..
.kkkkkkkk...
`)[0];

interface Wasp {
  x: number;
  /** Ticks since it was soaked and fell, or -1 while it flies. */
  wet: number;
  id: number;
}

interface World {
  ammo: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  tick: number;
  shots: { x: number; y: number; dir: number; flown: number }[];
  wasps: Wasp[];
  ids: number;
  soaked: number;
  through: number;
  /** The last thing shown over the can: "+5" from the rain, or what spilled over. */
  pop: { text: string; ink: "b" | "r"; left: number };
  puff: number;
}

/** Where the cloud is, by tick: it drifts in, rains over her spot for a while and drifts on. */
function cloudAt(tick: number): { x: number; raining: boolean } | null {
  const t = tick % CYCLE;
  if (t < 526 || t > 666) return null;
  const x = t < 566 ? -40 + ((t - 526) / 40) * (HOME + 40) : t < 606 ? HOME : HOME + ((t - 606) / 50) * 140;
  return { x, raining: between(t, 566, 606) };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands in front of her hive and squirts water from a spray bottle at a stream of wasps; a soaked wasp drops to the grass. Twelve blue pips at the top show the squirts in the bottle and a watering can shows the water in reserve. While she refills, a small bar over her hat runs and the pips only light up at its end; later a rain cloud fills the empty can.",
      de: "Eine Imkerin als Pixel Art steht vor ihrem Bienenstock und spritzt mit einer Sprühflasche Wasser auf einen Strom von Wespen; eine nasse Wespe fällt ins Gras. Zwölf blaue Punkte oben zeigen die Spritzer in der Flasche, eine Gießkanne das Wasser in Reserve. Beim Nachfüllen läuft ein kleiner Balken über ihrem Hut, und die Punkte leuchten erst an seinem Ende auf; später füllt eine Regenwolke die leere Kanne.",
    },
    caption: {
      en: "The bottle holds 12 squirts, at most 4 a second however fast you press. A refill takes 1.6 seconds and the water moves from the can only at its end, so walking off halfway loses nothing. An empty bottle and an empty can only puff.",
      de: "Die Flasche fasst 12 Spritzer, höchstens 4 pro Sekunde, egal wie schnell du drückst. Nachfüllen dauert 1,6 Sekunden, und das Wasser kommt erst am Ende aus der Kanne, also geht nichts verloren, wenn du mittendrin losläufst. Leere Flasche und leere Kanne geben nur ein Pff.",
    },
    try: {
      en: "Start a refill and walk off before the bar is full: the bottle and the can keep exactly what they had. Squirt until both are empty and press again: only a puff. Each cloud you stand under puts 20 into the can; once it holds 120, what does not fit shows in red.",
      de: "Fang an nachzufüllen und lauf los, bevor der Balken voll ist: Flasche und Kanne behalten genau, was sie hatten. Spritz, bis beide leer sind, und drück noch mal: nur ein Pff. Jede Wolke, unter der du stehst, gibt 20 in die Kanne; hat sie 120, zeigt Rot, was nicht mehr hineinpasst.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, stops a refill", de: "gehen, bricht Füllen ab" },
    { buttons: ["a"], en: "squirt, hold to keep on", de: "spritzen, halten" },
    { buttons: ["b"], en: "refill the bottle", de: "Flasche nachfüllen" },
  ],
  posterTicks: CYCLE,

  start: () => ({ ammo: initialState(P, START_RESERVE), x: HOME, facing: -1, walk: 0, moving: false, tick: 0, shots: [], wasps: [], ids: 0, soaked: 0, through: 0, pop: { text: "", ink: "b", left: 0 }, puff: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(60, Math.min(200, w.x + move));
    let { ids, soaked, through, pop, puff } = w;

    // the rain cloud: each drop that lands on her goes into the can
    const cloud = cloudAt(tick);
    const wet = cloud !== null && cloud.raining && Math.abs(cloud.x - x) < 16 && tick % 10 === 0;
    const ammo = step(w.ammo, { fire: input.held.a, reload: input.pressed.b, cancel: move !== 0, pickup: wet ? RAIN : 0 }, P, TICK);
    if (wet) pop = ammo.leftOver > 0 ? { text: `x${ammo.leftOver}`, ink: "r", left: 30 } : { text: `+${RAIN}`, ink: "b", left: 30 };
    else pop = { ...pop, left: Math.max(0, pop.left - 1) };
    puff = ammo.dryClick ? 12 : Math.max(0, puff - 1);
    const facing = move !== 0 ? move : w.facing;

    let shots = w.shots.map((shot) => ({ ...shot, x: shot.x + shot.dir * SHOT_SPEED, flown: shot.flown + SHOT_SPEED, y: shot.flown >= REACH ? shot.y + 2 : shot.y }));
    if (ammo.fired) shots.push({ x: x + facing * 9, y: ROW + 1, dir: facing, flown: 0 });

    // wasps come in two waves each round, from the wood on the left
    let wasps = w.wasps.map((wasp) => ({ ...wasp, x: wasp.wet < 0 ? wasp.x + WASP_SPEED : wasp.x, wet: wasp.wet < 0 ? -1 : wasp.wet + 1 }));
    const t = tick % CYCLE;
    // thirteen in the first wave, nine in the second
    if ((between(t, 0, 195) || between(t, 360, 495)) && t % 15 === 0) wasps.push({ x: -8, wet: -1, id: ids++ });
    for (const shot of shots) {
      const hit = shot.flown <= REACH && wasps.find((wasp) => wasp.wet < 0 && Math.abs(wasp.x - shot.x) < 6);
      if (hit) {
        hit.wet = 0;
        shot.x = -99;
        soaked++;
      }
    }
    shots = shots.filter((shot) => shot.x > -10 && shot.x < W + 10 && shot.y < GROUND);
    const reached = wasps.filter((wasp) => wasp.wet < 0 && wasp.x >= 212);
    through += reached.length;
    wasps = wasps.filter((wasp) => !reached.includes(wasp) && wasp.wet < 50);

    return { ammo, x, facing, walk: stepPhase(w.walk, move), moving: move !== 0, tick, shots, wasps, ids, soaked, through, pop, puff };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 50);
    draw(s, sprite("tree"), -4, GROUND - 18);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("hive"), 216, GROUND - 10);

    // the rain cloud
    const cloud = cloudAt(w.tick);
    if (cloud) {
      const cx = Math.round(cloud.x);
      rect(s, cx - 16, 26, 32, 6, "e");
      rect(s, cx - 10, 22, 18, 4, "e");
      rect(s, cx - 14, 32, 28, 2, "m");
      if (cloud.raining) for (let i = 0; i < 7; i++) {
        const rx = cx - 13 + i * 4;
        const ry = 36 + ((w.tick * 3 + i * 17) % (GROUND - 40));
        rect(s, rx, ry, 1, 3, "b");
      }
    }

    // her watering can, with the water left in it
    const canX = Math.round(w.x) - w.facing * 12 - 6;
    draw(s, CAN, canX, GROUND - 9);
    const level = Math.round((w.ammo.reserve / P.reserveMax) * 5);
    if (level > 0) rect(s, canX + 2, GROUND - 1 - level, 6, level, "b");

    const reloading = phase(w.ammo) === "reloading";
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.moving ? "walk" : "stand", arm: reloading ? 0.6 : 1.6 });
    const nozzleX = Math.round(w.x) + w.facing * 6;
    draw(s, BOTTLE, nozzleX - (w.facing < 0 ? 5 : 1), reloading ? GROUND - 13 : ROW - 3, { flip: w.facing < 0 });
    if (reloading) {
      // water pours from the can into the bottle; the bar over her hat is the time the refill still takes
      for (let i = 0; i < 5; i++) dot(s, canX + 6 + ((nozzleX - canX - 6) * i) / 5, GROUND - 12 - Math.sin((i / 5) * Math.PI) * 6 + ((w.tick + i) % 2), "s");
      bar(s, Math.round(w.x) - 8, GROUND - 33, 16, 4, 1 - w.ammo.reloadLeft / P.reloadTime, "s");
    }
    if (w.puff > 0) draw(s, sprite("puff", w.puff < 6 ? 1 : 0), nozzleX + w.facing * 6 - 3, ROW - 2);

    for (const shot of w.shots) rect(s, shot.x - 1, shot.y, 3, 2, "b");
    for (const wasp of w.wasps) {
      if (wasp.wet < 0) draw(s, sprite("wasp", Math.floor(w.tick / 5)), wasp.x - 5, ROW - 2 + Math.round(Math.sin((w.tick + wasp.id * 30) / 12) * 2));
      else {
        const y = Math.min(GROUND - 5, ROW - 2 + wasp.wet * 1.5);
        draw(s, sprite("wasp", 0), wasp.x - 5, y);
        if (wasp.wet < 20) dot(s, wasp.x, y - 2, "b");
      }
    }
    if (w.pop.left > 0) digits(s, w.pop.text, canX + 5 - Math.floor(digitsWidth(w.pop.text) / 2), GROUND - 20 - Math.floor((30 - w.pop.left) / 6), w.pop.ink);

    // the bottle: twelve squirts; the can: what is in reserve
    panel(s, 3, 3, 104, 13);
    pips(s, 7, 7, P.magazineSize, w.ammo.magazine, "b", "n", 4);
    draw(s, CAN, 77, 5);
    digits(s, w.ammo.reserve, 91, 7, w.ammo.reserve > 0 ? "k" : "r");
    // wasps soaked and wasps that got to the hive
    panel(s, W - 50, 3, 47, 13);
    draw(s, sprite("star"), W - 47, 6);
    digits(s, w.soaked, W - 38, 7, "k");
    digits(s, "x", W - 22, 7, "r");
    digits(s, w.through, W - 17, 7, "k");
  },

  state: (w) => phase(w.ammo),

  autoplay(tick, w) {
    const t = tick % CYCLE;
    // empty the bottle at the first wave, start a refill, walk off halfway, refill again; empty it all; stand in the rain and refill
    if (t === 280 || t === 330 || t === 612) return ["b"];
    if (between(t, 300, 310)) return ["right"];
    if (between(t, 310, 330) && w.x > HOME) return ["left"];
    // squirt at a wasp that has come within reach; on an empty bottle wait for the refill, with an empty can keep pressing
    const near = w.wasps.some((wasp) => wasp.wet < 0 && wasp.x < w.x && wasp.x > w.x - REACH - 6);
    const now = phase(w.ammo);
    return near && (now === "ready" || now === "dry") && t < 566 ? ["a"] : [];
  },
};
