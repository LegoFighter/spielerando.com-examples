/* Block and guard, playable: wasps dart at the beekeeper on the porch of the bee house, mostly from
   the front and now and then from behind, and she holds up a shield. Whether a sting is parried,
   blocked or goes through, what the guard meter pays, when the guard breaks and when it can go up
   again are this blueprint's reference code. The wasps, the turning around and her health are the
   demo's own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { W, bar, block, digits, digitsWidth, dot, draw, keycap, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 104;
const X = 120; // where the beekeeper stands
const STING = 20; // what a wasp's sting is worth: the blueprint's "ordinary hit"
const HEALTH = 100; // her health, the demo's own
const SPEED = 2; // pixels a tick a wasp darts in
const LOOP = 600;
/** When a wasp reaches her, in ticks of a loop of ten seconds, and from which side: 1 from the right, -1 from the left. */
const WAVES: [number, 1 | -1][] = [[80, 1], [120, 1], [150, 1], [180, 1], [210, 1], [390, -1], [510, -1]];
const START = W / 2 + 12; // how far from her a wasp sets off
const TRAVEL = Math.ceil((START - 7) / SPEED); // ticks until it is close enough to sting

interface Wasp {
  x: number;
  from: 1 | -1;
  /** 0 on the way in; after the sting it flies off, and it spins if it was parried. */
  away: number;
  spin: boolean;
}

interface World {
  guard: State;
  facing: 1 | -1;
  health: number;
  wasps: Wasp[];
  tick: number;
  pop: { text: string; ink: "w" | "o" | "r"; left: number };
  aHeld: boolean;
}

const brightShield = recolor(sprite("shield"), { b: "a", s: "w" });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands on the wooden porch of a bee house at dusk and holds up a blue shield as wasps dart at her. A sting just after the shield goes up shows a white 0, later ones show a small 4 while the blue meter at the top runs down, and when it is empty the shield falls and stars circle her hat.",
      de: "Eine Imkerin als Pixel Art steht in der Dämmerung auf der Holzveranda eines Bienenhauses und hält einen blauen Schild hoch, während Wespen auf sie zuschießen. Ein Stich kurz nach dem Hochnehmen zeigt eine weiße 0, spätere eine kleine 4, während der blaue Balken oben schrumpft, und ist er leer, fällt der Schild und Sterne kreisen um ihren Hut.",
    },
    caption: {
      en: "A sting is 20. If the shield went up less than 0.15 seconds before, nothing gets through; later 4 get through and the meter pays 20. Sixty in the meter pays for three stings, the fourth breaks the guard for 1.2 seconds, and a sting from behind ignores the shield.",
      de: "Ein Stich zählt 20. Ging der Schild weniger als 0,15 Sekunden vorher hoch, kommt nichts durch; später kommen 4 durch, und der Balken zahlt 20. Sechzig im Balken reichen für drei Stiche, der vierte bricht die Deckung für 1,2 Sekunden, und ein Stich von hinten geht am Schild vorbei.",
    },
    try: {
      en: "Raise the shield just before a wasp arrives and you get a white 0 and a star. Raise it early and hold: every sting costs a third of the blue bar. Keep holding when it breaks: the shield stays down until you let go and press again. Turn to face the wasp from behind.",
      de: "Nimm den Schild kurz bevor eine Wespe ankommt hoch, dann gibt es eine weiße 0 und einen Stern. Nimm ihn früh hoch und halt ihn: Jeder Stich kostet ein Drittel vom blauen Balken. Halt weiter, wenn er bricht: Der Schild bleibt unten, bis du loslässt und neu drückst. Dreh dich zur Wespe von hinten.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "turn around", de: "umdrehen" },
    { buttons: ["a"], en: "hold up the shield", de: "Schild hochhalten" },
  ],
  posterTicks: 600,

  start: () => ({ guard: initialState(P), facing: 1, health: HEALTH, wasps: [], tick: 0, pop: { text: "", ink: "w", left: 0 }, aHeld: false }),

  step(w, input) {
    const tick = w.tick + 1;
    let facing = w.facing;
    if (input.pressed.right) facing = 1;
    if (input.pressed.left) facing = -1;

    // wasps set off so as to reach her at the times of the loop
    let wasps = w.wasps.map((wasp) => (wasp.away > 0 ? { ...wasp, away: wasp.away + 1, x: wasp.x + wasp.from * (wasp.spin ? 3 : 2) } : { ...wasp, x: wasp.x - wasp.from * SPEED })).filter((wasp) => wasp.away < 90);
    for (const [at, from] of WAVES) if (tick % LOOP === at - TRAVEL) wasps.push({ x: X + from * START, from, away: 0, spin: false });

    // a wasp that reaches her stings: from the front when it comes from the side she faces
    const stinger = wasps.find((wasp) => wasp.away === 0 && Math.abs(wasp.x - X) <= 7);
    const before = w.guard;
    const guard = step(before, { held: input.held.a, hit: stinger ? STING : 0, front: stinger ? stinger.from === facing : true }, P, TICK);
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    if (stinger) {
      const parried = guard.parriedCount > before.parriedCount;
      wasps = wasps.map((wasp) => (wasp === stinger ? { ...wasp, away: 1, spin: parried } : wasp));
      pop = { text: String(Math.round(guard.damage)), ink: guard.damage === 0 ? "w" : guard.damage < STING ? "o" : "r", left: 36 };
    }
    // her health is the demo's: what the guard lets through comes off, and it slowly comes back
    const health = Math.min(HEALTH, Math.max(0, w.health - guard.damage) + 0.04);
    return { guard, facing, health, wasps, tick, pop, aHeld: input.held.a };
  },

  draw(w, s) {
    sky(s, "dusk");
    // the bee house behind her, its porch under her feet
    rect(s, 150, 46, 80, GROUND - 46, "h");
    for (let y = 50; y < GROUND; y += 6) rect(s, 150, y, 80, 1, "t");
    rect(s, 144, 40, 92, 6, "k");
    rect(s, 178, 66, 14, 12, "y");
    rect(s, 184, 66, 1, 12, "k");
    rect(s, 178, 71, 14, 1, "k");
    draw(s, sprite("hive"), 200, GROUND - 10);
    draw(s, sprite("torch", Math.floor(w.tick / 12)), 154, GROUND - 26);
    block(s, 0, GROUND, W, 31, "wood");
    for (let x = 4; x < W; x += 24) rect(s, x, GROUND + 4, 2, 27, "k");

    const now = phase(w.guard);
    const up = now === "parry" || now === "guard";
    keeper(s, X, GROUND, { pose: now === "broken" ? "crouch" : "stand", facing: w.facing, arm: up ? 1.7 : now === "lowering" ? 0.9 : undefined });
    const sx = X + w.facing * 7 - 4;
    if (up) draw(s, now === "parry" ? brightShield : sprite("shield"), sx, GROUND - 22);
    else if (now === "lowering") draw(s, sprite("shield"), sx, GROUND - 13);
    else if (now === "broken") {
      // the shield on the floor, stars round her hat
      draw(s, sprite("shield"), X - w.facing * 16 - 4, GROUND - 10);
      for (let i = 0; i < 3; i++) {
        const a = w.tick / 9 + (i * Math.PI * 2) / 3;
        dot(s, X + Math.cos(a) * 8, GROUND - 26 + Math.sin(a) * 2, "y");
        dot(s, X + Math.cos(a) * 8 + 1, GROUND - 26 + Math.sin(a) * 2, "y");
      }
    }
    if (now === "parry") {
      for (const [dx, dy] of [[-3, -3], [3, -3], [-3, 3], [3, 3], [0, -5], [0, 5]]) dot(s, sx + 4 + dx * 2, GROUND - 17 + dy * 2, "w");
    }

    for (const wasp of w.wasps) {
      const y = GROUND - 22 + (wasp.spin ? Math.sin(wasp.away / 3) * 6 : wasp.away > 0 ? -wasp.away / 3 : Math.sin(wasp.x / 9));
      draw(s, sprite("wasp", Math.floor(w.tick / 4)), wasp.x - 5, y - 3, { flip: (wasp.away > 0 ? wasp.from : -wasp.from) < 0 });
    }

    if (w.pop.left > 0) digits(s, w.pop.text, X - Math.floor(digitsWidth(w.pop.text) / 2), GROUND - 40 - Math.floor((36 - w.pop.left) / 5), w.pop.ink);

    // her health, the guard meter with a notch for every sting it can pay, and what was parried and blocked
    panel(s, 3, 3, 104, 21);
    draw(s, sprite("heart"), 6, 6);
    bar(s, 16, 6, 64, 6, w.health / HEALTH, "r");
    digits(s, Math.ceil(w.health), 84, 7, "k");
    draw(s, sprite("shield"), 6, 13);
    const meterW = 64;
    bar(s, 16, 15, meterW, 6, w.guard.meter / P.guardMeter, now === "broken" ? "m" : "b");
    for (let m = STING; m < P.guardMeter; m += STING) rect(s, 16 + Math.round(((meterW - 2) * m) / P.guardMeter), 15, 1, 6, "k");
    digits(s, Math.floor(w.guard.meter), 84, 16, "k");
    panel(s, 112, 3, 50, 12);
    draw(s, sprite("star"), 115, 5);
    digits(s, w.guard.parriedCount, 124, 6, "k");
    draw(s, recolor(sprite("shield"), { b: "m", s: "e" }), 138, 4);
    digits(s, w.guard.blockedCount, 149, 6, "k");
    keycap(s, W - 13, 4, w.aHeld);
  },

  state: (w) => phase(w.guard),

  autoplay(tick, w) {
    const t = tick % LOOP;
    const held: Button[] = [];
    // raise the shield 4 ticks before the first wasp, hold it through the break and a little after, then let go
    if (t >= 75 && t < 300) held.push("a");
    // raise it again, and a wasp comes from behind; let go
    if (t >= 350 && t < 420) held.push("a");
    // turn to the side that wasp came from: the next one from there is in front, and is parried
    if (t >= 400 && t < 403) held.push("left");
    if (t >= 506 && t < 530) held.push("a");
    if (t >= 560 && t < 563) held.push("right");
    void w;
    return held;
  },
};
