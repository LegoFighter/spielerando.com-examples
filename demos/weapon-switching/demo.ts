/* Weapon switching, playable: the beekeeper guards the hives in her workshop with three things in
   her belt, a sword for beetles on the floor, a smoker for wasps in the air and one bomb. Putting
   one away and drawing the next, stepping past an empty slot, each weapon's own wait after it was
   used, and what happens when the bomb has left her hand are this blueprint's reference code. The
   beetles, the wasps, what each weapon reaches and the bee that brings a new bomb are the demo's
   own. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, bar, block, digits, dither, draw, frame, panel, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const KX = 62; // where she stands
const SWORD_REACH = [KX + 4, KX + 28]; // beetles on the floor in this stretch
const SMOKE_REACH = [KX + 4, KX + 52]; // wasps in the air in this stretch
const BOMB_AT = KX + 74; // where the bomb lands
const BLAST = 26; // how far its blast reaches either way
const BOMB_FLIGHT = 30; // ticks in the air
const NEW_BOMB = 280; // ticks until a bee brings the next bomb
const HIVES = 34; // a foe that gets here has reached the hives
/** Who comes when, the demo's own: the tick of the loop, and whether it walks or flies. */
const WAVES: [number, "beetle" | "wasp"][] = [[40, "wasp"], [120, "beetle"], [134, "beetle"], [300, "wasp"], [380, "beetle"]];
const BEETLE_SPEED = 0.6;
const WASP_SPEED = 1.2;
const LOOP = 600;

/** A beekeeper's smoker: a tin can with a spout on top and bellows at the side. */
const SMOKER = make(`
....kk.....
...kmmk....
..kmmmmk...
..kmemmkhh.
..kmemmkttk
..kmmmmkttk
..kmmmmkttk
..kmmmmkhhk
..kkkkkk...
`)[0];
const ICONS: Pixels[] = [sprite("sword"), SMOKER, sprite("bomb")];

interface Foe {
  kind: "beetle" | "wasp";
  x: number;
}

interface World {
  hands: State;
  tick: number;
  foes: Foe[];
  /** Whether there is a bomb in the third slot, and when a new one comes. */
  bomb: boolean;
  bombBack: number;
  /** A bomb in the air: ticks since it was thrown, or -1. */
  flying: number;
  /** Puffs where something was driven off, with ticks left. */
  puffs: { x: number; y: number; left: number }[];
  /** A short flash of the weapon that was just used: ticks left. */
  used: number;
  driven: number;
  /** Foes that reached the hives. */
  reached: number;
  /** A press of attack that did nothing, shown for a moment. */
  refused: number;
}

const owned = (w: World) => [true, true, w.bomb];
const inReach = (f: Foe, [from, to]: number[]) => f.x >= from && f.x <= to;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "In her workshop a pixel art beekeeper guards two hives from beetles on the floor and wasps in the air. At the top three slots hold a sword, a smoker and a bomb, each with a small bar for its own wait. When a wasp comes she puts the sword away, draws the smoker and puffs; when two beetles come at once she throws the bomb, her hands are empty for a moment, and the sword comes back by itself.",
      de: "In ihrer Werkstatt schützt eine Imkerin als Pixel Art zwei Bienenstöcke vor Käfern am Boden und Wespen in der Luft. Oben halten drei Fächer ein Schwert, einen Smoker und eine Bombe, jedes mit einem kleinen Balken für seine eigene Wartezeit. Kommt eine Wespe, steckt sie das Schwert weg, zieht den Smoker und pafft; kommen zwei Käfer zugleich, wirft sie die Bombe, ihre Hände sind kurz leer, und das Schwert kommt von selbst zurück.",
    },
    caption: {
      en: "A change takes 0.2 seconds to put the weapon away and 0.35 to draw the next, and nothing can strike in between. Each weapon keeps its own wait of 0.5 seconds after it was used, so swapping away and back never makes it ready sooner. Stepping skips an empty slot.",
      de: "Ein Wechsel dauert 0,2 Sekunden zum Wegstecken und 0,35 zum Ziehen der nächsten Waffe, und dazwischen kann nichts zuschlagen. Jede Waffe behält nach dem Einsatz ihre eigene Wartezeit von 0,5 Sekunden, also macht Hin- und Zurückwechseln sie nie früher bereit. Beim Weiterschalten wird ein leeres Fach übersprungen.",
    },
    try: {
      en: "Strike and switch at once: the strike happens, then the change starts. Mash strike while she draws: nothing until the weapon is up. Throw the bomb, then step through the slots: the empty one is skipped. Step twice quickly: she goes two weapons on, not one.",
      de: "Schlag zu und wechsle im selben Moment: Erst kommt der Schlag, dann beginnt der Wechsel. Hämmer auf Zuschlagen, während sie zieht: nichts, bis die Waffe oben ist. Wirf die Bombe und schalte dann durch die Fächer: Das leere wird übersprungen. Schalte zweimal schnell: Sie geht zwei Waffen weiter, nicht eine.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "previous, next weapon", de: "vorige, nächste Waffe" },
    { buttons: ["a"], en: "strike", de: "zuschlagen" },
  ],
  posterTicks: LOOP,

  start: () => ({ hands: initialState(P), tick: 0, foes: [{ kind: "beetle", x: 118 }], bomb: true, bombBack: 0, flying: -1, puffs: [], used: 0, driven: 0, reached: 0, refused: 0 }),

  step(w, input) {
    const tick = w.tick + 1;
    const cycle: -1 | 0 | 1 = input.pressed.right && !input.pressed.left ? 1 : input.pressed.left && !input.pressed.right ? -1 : 0;
    const hands = step(w.hands, { attack: input.pressed.a, select: null, cycle, owned: owned(w) }, P, TICK);
    let { bomb, bombBack, flying, driven, reached } = w;
    let used = Math.max(0, w.used - 1);
    let refused = Math.max(0, w.refused - 1);
    let puffs = w.puffs.map((p) => ({ ...p, left: p.left - 1 })).filter((p) => p.left > 0);
    // foes come in waves, walk or fly towards the hives
    let foes = w.foes.map((f) => ({ ...f, x: f.x - (f.kind === "beetle" ? BEETLE_SPEED : WASP_SPEED) }));
    for (const [at, kind] of WAVES) if (tick % LOOP === at) foes.push({ kind, x: W + 8 });
    const arrived = foes.filter((f) => f.x < HIVES);
    reached += arrived.length;
    foes = foes.filter((f) => f.x >= HIVES);
    const drive = (gone: Foe[]) => {
      for (const f of gone) puffs = [...puffs, { x: f.x, y: f.kind === "wasp" ? GROUND - 24 : GROUND - 6, left: 14 }];
      driven += gone.length;
      foes = foes.filter((f) => !gone.includes(f));
    };

    // the reference says whether the weapon in hand struck; what it reaches is the demo's own
    if (hands.attacked) {
      used = 10;
      if (w.hands.current === 0) drive(foes.filter((f) => f.kind === "beetle" && inReach(f, SWORD_REACH)).slice(0, 1));
      if (w.hands.current === 1) drive(foes.filter((f) => f.kind === "wasp" && inReach(f, SMOKE_REACH)));
      if (w.hands.current === 2) {
        bomb = false;
        bombBack = NEW_BOMB;
        flying = 0;
      }
    } else if (input.pressed.a) refused = 12;
    if (flying >= 0) {
      flying++;
      if (flying >= BOMB_FLIGHT) {
        drive(foes.filter((f) => Math.abs(f.x - BOMB_AT) <= BLAST));
        puffs = [...puffs, { x: BOMB_AT - 8, y: GROUND - 8, left: 18 }, { x: BOMB_AT + 8, y: GROUND - 8, left: 18 }, { x: BOMB_AT, y: GROUND - 16, left: 18 }];
        flying = -1;
      }
    }
    if (!bomb) {
      bombBack--;
      if (bombBack <= 0) bomb = true;
    }
    return { hands, tick, foes, bomb, bombBack, flying, puffs, used, driven, reached, refused };
  },

  draw(w, s) {
    sky(s, "room");
    // a window and a shelf with jars on the wall
    panel(s, 150, 22, 40, 30, "a", "h");
    rect(s, 169, 23, 2, 28, "h");
    rect(s, 151, 36, 38, 2, "h");
    rect(s, 96, 42, 40, 3, "h");
    for (let i = 0; i < 4; i++) draw(s, sprite("jar"), 98 + i * 10, 33);
    block(s, 0, GROUND, W, H - GROUND, "wood");
    draw(s, sprite("hive"), 4, GROUND - 10);
    draw(s, sprite("hive"), 20, GROUND - 10);

    const now = phase(w.hands);
    // the weapon in her hand: sinking while it is put away, rising while it is drawn
    const share = now === "lowering" ? 1 - w.hands.timer / P.lowerTime : now === "raising" ? w.hands.timer / P.raiseTime : 0;
    const shownSlot = now === "raising" ? w.hands.target : w.hands.current;
    keeper(s, KX, GROUND, { pose: "stand", facing: 1, arm: now === "bare" ? 0.4 : now === "ready" ? (w.used > 0 ? 2.2 : 1.4) : 1.4 - share });
    if (now !== "bare" && !(shownSlot === 2 && !w.bomb)) {
      const p = ICONS[shownSlot];
      const y = GROUND - 22 - (w.used > 0 && now === "ready" ? 4 : 0) + Math.round(share * 12);
      draw(s, p, KX + 4, y);
    }
    // the foes
    for (const f of w.foes) {
      if (f.kind === "beetle") draw(s, sprite("beetle", Math.floor(w.tick / 8)), f.x - 6, GROUND - 8, { flip: true });
      else draw(s, sprite("wasp", Math.floor(w.tick / 4)), f.x - 5, GROUND - 27, { flip: true });
    }
    // smoke from the smoker, a swing of the sword, the bomb in the air
    if (w.used > 0 && w.hands.current === 1) for (let i = 0; i < 3; i++) draw(s, sprite("puff", i % 2), KX + 14 + i * 12 + (10 - w.used) * 2, GROUND - 28 - i);
    if (w.used > 0 && w.hands.current === 0) dither(s, KX + 8, GROUND - 16, 20, 12, "e", true);
    if (w.flying >= 0) {
      const k = w.flying / BOMB_FLIGHT;
      draw(s, sprite("bomb"), KX + 6 + (BOMB_AT - KX - 6) * k - 4, GROUND - 20 - Math.sin(k * Math.PI) * 30);
    }
    for (const p of w.puffs) draw(s, sprite("puff", p.left < 7 ? 1 : 0), p.x - 3, p.y - 2);
    // a bee on its way with a new bomb
    if (!w.bomb && w.bombBack < 60) {
      const k = 1 - w.bombBack / 60;
      draw(s, sprite("bee", Math.floor(w.tick / 3)), W - (W - 40) * k, 20 + Math.sin(k * 6) * 4, { flip: true });
    }

    // the belt: three slots, each with its own wait; the one in hand lit, the one being changed to in orange
    panel(s, 3, 3, 70, 30);
    ICONS.forEach((p, i) => {
      const x = 7 + i * 22;
      slot(s, x, 6, 18, i === w.hands.current && now !== "bare");
      if (now !== "ready" && i === w.hands.target && w.hands.target !== w.hands.current) frame(s, x, 6, 18, 18, "o");
      if (w.hands.queued === i) rect(s, x + 7, 25, 4, 1, "o");
      if (owned(w)[i]) draw(s, p, x + 9 - Math.floor(p.width / 2), 15 - Math.floor(p.height / 2));
      bar(s, x, 27, 18, 4, w.hands.cooldowns[i] / P.attackTime, "r", "c");
    });
    if (w.refused > 0) digits(s, "x", KX - 1, GROUND - 36, "r");
    // driven off, and what reached the hives
    panel(s, W - 50, 3, 47, 13);
    draw(s, sprite("puff"), W - 47, 7);
    digits(s, w.driven, W - 39, 7, "k");
    draw(s, sprite("hive"), W - 29, 4);
    digits(s, w.reached, W - 13, 7, "r");
  },

  state: (w) => phase(w.hands),

  autoplay(_tick, w) {
    const now = phase(w.hands);
    if (now !== "ready") return [];
    const tap = (b: Button): Button[] => (w.tick % 8 < 4 ? [b] : []);
    // which weapon fits: the smoker for a wasp close by, the bomb for two beetles together, else the sword
    const near = w.foes.filter((f) => f.x < KX + 110);
    const wasp = near.some((f) => f.kind === "wasp");
    const crowd = near.filter((f) => f.kind === "beetle").length >= 2 && w.bomb;
    const want = wasp ? 1 : crowd ? 2 : 0;
    if (w.hands.current !== want) return tap((want - w.hands.current + 3) % 3 === 1 ? "right" : "left");
    const ready = (want === 0 && near.some((f) => f.kind === "beetle" && inReach(f, SWORD_REACH))) || (want === 1 && near.some((f) => f.kind === "wasp" && inReach(f, SMOKE_REACH))) || (want === 2 && near.some((f) => Math.abs(f.x - BOMB_AT) < BLAST - 4));
    return ready ? tap("a") : [];
  },
};
