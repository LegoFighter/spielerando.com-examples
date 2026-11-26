/* Key items, playable: a garden wall with three doors and two keys in the grass. The bag at the top is
   full, the keys still go into their own pocket. Picking a key up, trying it on a door, throwing it
   away and the check for doors that can never open again are this blueprint's reference code. The
   doors, which key each needs, the walking and the full bag are the demo's own; the shed and the
   gate share one brass key that is used up, a mistake put in on purpose so the check has something
   to find. */

import { type Demo, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import type { Ink } from "../../kit/palette.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, draw, frame, line, panel, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Lock, type State, initialState, reduce, softLocks } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 110;
const START_X = 12;
const WALL_TOP = 80;

/** The doors in the wall, the key each one needs, and whether opening it uses the key up. */
const DOORS: { id: string; x: number; lock: Lock; wood: Partial<Record<Ink, Ink>> }[] = [
  { id: "shed", x: 34, lock: { needs: "brass-key", consumes: true }, wood: {} },
  { id: "vault", x: 104, lock: { needs: "vault-key", consumes: false }, wood: { t: "m", h: "n" } },
  { id: "gate", x: 150, lock: { needs: "brass-key", consumes: true }, wood: { t: "g", h: "h" } },
];
/** Where the keys lie in the grass. */
const KEYS: { id: string; x: number; ink: Ink }[] = [
  { id: "brass-key", x: 64, ink: "o" },
  { id: "vault-key", x: 194, ink: "b" },
];
const inkOf = (key: string): Ink => KEYS.find((k) => k.id === key)?.ink ?? "m";
const keyPicture = (key: string) => recolor(sprite("key"), { o: inkOf(key) });
const BAG = ["apple", "coin", "gem", "potion", "mushroom", "jar"];

interface World {
  keys: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** The door last tried, what came of it, and for how long that shows. */
  tried: { door: string; outcome: string; left: number };
  /** A throw that the pocket refused: the key flies up and comes back. */
  thrown: { key: string; left: number };
  /** A key on its way from the pocket to the used ones. */
  spent: { key: string; left: number };
}

function fresh(): State {
  return { ...initialState(P), locks: Object.fromEntries(DOORS.map((d) => [d.id, d.lock])) };
}

const doorAt = (x: number) => DOORS.find((d) => Math.abs(d.x + 6 - x) < 9);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks along a garden wall with three doors while her bag at the top is full. She picks up an orange key anyway, tries it on the wrong door, which stays shut, and cannot throw it away. It opens the green gate and is used up, and at once the shed, which needed the same key, is crossed out in red.",
      de: "Eine Imkerin als Pixel Art geht an einer Gartenmauer mit drei Türen entlang, während ihre Tasche oben voll ist. Sie hebt trotzdem einen orangen Schlüssel auf, probiert ihn an der falschen Tür, die zu bleibt, und kann ihn nicht wegwerfen. Er öffnet das grüne Tor und ist verbraucht, und sofort wird der Schuppen, der denselben Schlüssel brauchte, rot durchgestrichen.",
    },
    caption: {
      en: "Keys go into a pocket of their own that holds 16, so the full bag never stops one. A wrong door spends nothing and a key cannot be thrown away. The shed and the gate both need the one brass key, a mistake put in on purpose: once it is used, the check crosses out the door nothing can open any more.",
      de: "Schlüssel kommen in eine eigene Tasche für 16, deshalb hält die volle Tasche keinen auf. Eine falsche Tür verbraucht nichts, und wegwerfen lässt sich ein Schlüssel nicht. Schuppen und Tor brauchen beide den einen Messingschlüssel, ein absichtlich eingebauter Fehler: Ist er verbraucht, streicht die Prüfung die Tür durch, die nichts mehr öffnen kann.",
    },
    try: {
      en: "Take the orange key to the grey door: it stays shut and the key stays with you. Open the shed first instead of the gate, then start over and do it the other way round: each time the other door gets the red cross. The blue key opens the grey door and stays in the pocket.",
      de: "Bring den orangen Schlüssel zur grauen Tür: Sie bleibt zu, und der Schlüssel bleibt bei dir. Öffne einmal zuerst den Schuppen statt des Tors, fang dann neu an und mach es andersherum: Jedes Mal bekommt die andere Tür das rote Kreuz. Der blaue Schlüssel öffnet die graue Tür und bleibt in der Tasche.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["up"], en: "try the door", de: "Tür probieren" },
    { buttons: ["b"], en: "throw a key away", de: "Schlüssel wegwerfen" },
    { buttons: ["down"], en: "start over", de: "neu anfangen" },
  ],
  posterTicks: 540,

  start: () => ({ keys: fresh(), x: START_X, facing: 1, walk: 0, tick: 0, tried: { door: "", outcome: "", left: 0 }, thrown: { key: "", left: 0 }, spent: { key: "", left: 0 } }),

  step(w, input) {
    if (input.pressed.down) return { ...demo.start(), tick: w.tick + 1 };
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(6, Math.min(W - 6, w.x + move));
    let keys = w.keys;
    let tried = { ...w.tried, left: Math.max(0, w.tried.left - 1) };
    let thrown = { ...w.thrown, left: Math.max(0, w.thrown.left - 1) };
    let spent = { ...w.spent, left: Math.max(0, w.spent.left - 1) };

    // a key under her boots is picked up: the pocket decides, not the full bag
    for (const k of KEYS) {
      if (Math.abs(k.x + 4 - x) < 4 && !keys.keys.includes(k.id) && !keys.used.includes(k.id)) keys = reduce(keys, { type: "pickup", key: k.id }, P);
    }
    if (input.pressed.up) {
      const door = doorAt(x);
      if (door) {
        const before = keys;
        keys = reduce(keys, { type: "unlock", door: door.id }, P);
        tried = { door: door.id, outcome: keys.outcome, left: 50 };
        const gone = before.keys.find((k) => !keys.keys.includes(k));
        if (gone) spent = { key: gone, left: 30 };
      }
    }
    if (input.pressed.b) {
      const key = keys.keys[keys.keys.length - 1] ?? "brass-key";
      keys = reduce(keys, { type: "discard", key }, P);
      if (keys.outcome === "refused") thrown = { key, left: 36 };
    }
    return { keys, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move), tick: w.tick + 1, tried, thrown, spent };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    // the garden wall
    rect(s, 0, WALL_TOP, W, GROUND - WALL_TOP, "m");
    rect(s, 0, WALL_TOP - 3, W, 3, "n");
    for (let row = 0; WALL_TOP + row * 7 < GROUND; row++) {
      const y = WALL_TOP + row * 7;
      rect(s, 0, y + 6, W, 1, "n");
      for (let x = (row % 2) * 8; x < W; x += 16) rect(s, x, y, 1, 6, "n");
    }
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 214, WALL_TOP - 16);
    draw(s, sprite("tree"), 70, WALL_TOP - 14);
    draw(s, sprite("bush"), 76, GROUND - 5);
    draw(s, sprite("flower"), 128, GROUND - 7);

    const stuck = softLocks(w.keys);
    for (const d of DOORS) {
      const open = w.keys.opened.includes(d.id);
      const y = GROUND - 18;
      const shake = w.tried.door === d.id && w.tried.outcome === "refused" && w.tried.left > 30 ? (Math.floor(w.tick / 2) % 2 ? 1 : -1) : 0;
      rect(s, d.x - 2, y - 3, 16, 21, "n");
      if (open) {
        // what was behind it
        draw(s, recolor(sprite("door", 1), d.wood), d.x, y);
        draw(s, sprite("jar"), d.x + 2, y + 8);
      } else {
        draw(s, recolor(sprite("door", 0), d.wood), d.x + shake, y);
        // the lock shows the colour of the key it needs
        draw(s, recolor(sprite("lock"), { y: inkOf(d.lock.needs) }), d.x + 2 + shake, y + 5);
      }
      if (stuck.includes(d.id)) {
        // the check: this door can never open again
        for (const dx of [0, 1]) {
          line(s, d.x - 2 + dx, y - 3, d.x + 12 + dx, GROUND - 1, "r");
          line(s, d.x + 12 + dx, y - 3, d.x - 2 + dx, GROUND - 1, "r");
        }
        frame(s, d.x - 3, y - 4, 18, 23, "r");
      }
      if (w.tried.door === d.id && w.tried.left > 0 && w.tried.outcome === "refused") digits(s, "x", d.x + 4, y - 10, "r");
    }

    for (const k of KEYS) {
      if (w.keys.keys.includes(k.id) || w.keys.used.includes(k.id)) continue;
      const bob = Math.floor(w.tick / 15) % 2;
      draw(s, keyPicture(k.id), k.x, GROUND - 6 - bob);
      if (Math.floor(w.tick / 8) % 4 === 0) rect(s, k.x + 1, GROUND - 9 - bob, 1, 1, "w");
    }

    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.thrown.left > 26 ? "stand" : "walk", arm: w.thrown.left > 26 ? 2.8 : undefined });
    // a key thrown away flies up and falls back into the pocket
    if (w.thrown.left > 0) {
      const t = 1 - w.thrown.left / 36;
      draw(s, keyPicture(w.thrown.key), Math.round(w.x) - 4, GROUND - 30 - Math.round(Math.sin(t * Math.PI) * 22));
      if (w.thrown.left < 14) digits(s, "x", Math.round(w.x) + 6, GROUND - 38, "r");
    }

    // the bag: every slot taken
    panel(s, 3, 3, 98, 18);
    BAG.forEach((item, i) => {
      slot(s, 6 + i * 13, 6, 12);
      const p = sprite(item);
      draw(s, p, 6 + i * 13 + Math.floor((12 - p.width) / 2), 6 + Math.floor((12 - p.height) / 2));
    });
    digits(s, `${BAG.length}/${BAG.length}`, 85, 10, "r");
    // the pocket for keys, apart from the bag, and the keys used up, which never come back
    panel(s, 148, 3, 89, 18);
    w.keys.keys.forEach((k, i) => {
      if (w.thrown.left > 0 && k === w.thrown.key) return;
      draw(s, keyPicture(k), 152 + i * 12, 10);
    });
    const count = `${w.keys.keys.length}/${P.pocketSize}`;
    digits(s, count, 200 - digitsWidth(count), 10, "k");
    rect(s, 203, 5, 1, 14, "d");
    w.keys.used.forEach((k, i) => {
      const x = 207 + i * 13;
      draw(s, recolor(keyPicture(k), { [inkOf(k)]: "e" }), x, 10);
      line(s, x - 1, 15, x + 9, 8, "r");
    });
    if (w.spent.left > 0) {
      const t = 1 - w.spent.left / 30;
      draw(s, keyPicture(w.spent.key), Math.round(w.x + (207 - w.x) * t), Math.round(GROUND - 30 + (10 - GROUND + 30) * t));
    }
  },

  autoplay(tick, w) {
    const t = tick % 540;
    const to = (x: number): ("left" | "right")[] => (Math.abs(w.x - x) < 1 ? [] : [w.x < x ? "right" : "left"]);
    if (t < 20) return [];
    if (t < 120) return to(110); // over the orange key to the grey door
    if (between(t, 126, 130)) return ["up"]; // the wrong key: the door stays shut, the key stays
    if (between(t, 150, 154)) return ["b"]; // throwing it away is refused
    if (between(t, 190, 260)) return to(156); // to the gate
    if (between(t, 264, 268)) return ["up"]; // it opens, the key is used up, the shed is crossed out
    if (between(t, 290, 340)) return to(198); // the blue key
    if (between(t, 340, 440)) return to(110); // back to the grey door
    if (between(t, 444, 448)) return ["up"]; // it opens, the blue key stays
    if (between(t, 520, 524)) return ["down"];
    return [];
  },
};
