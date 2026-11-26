/* Turn order by initiative, playable: a skirmish on a snowfield, the beekeeper and her friend in
   pink against two wasps and a beetle. Each fighter's card at the top shows its speed, its roll and
   the score they add up to. The order those cards are sorted into, ties settled by speed and then
   by who came first, who is skipped once fallen, where a late helper is slotted in and where a
   fighter who waits goes are this blueprint's reference code. The dice, the hearts and the strikes
   are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite, turned } from "../../kit/sprites.ts";
import { type Pixels, type Stage, H, W, block, digits, digitsWidth, dither, dot, draw, keycap, panel, pips, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Action, type State, acting, initialState, phase, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 116;
/** The fighters in the order they come, the demo's own: side, speed, hearts and where they stand. */
const CAST = [
  { id: "keeper", side: 0, speed: 4, hearts: 5, x: 48 },
  { id: "wasp", side: 1, speed: 5, hearts: 1, x: 168 },
  { id: "pink", side: 0, speed: 3, hearts: 3, x: 24 },
  { id: "beetle", side: 1, speed: 2, hearts: 3, x: 212 },
  { id: "hornet", side: 1, speed: 6, hearts: 1, x: 146 },
] as const;
/** The helper who can be called in, once a fight. */
const HELPER = { id: "bee", side: 0, speed: 7, hearts: 2, x: 72 } as const;
/** The first fight's rolls, so the poster shows a tie and a lucky slow beetle; later fights roll. */
const FIRST_ROLLS: Record<string, number> = { keeper: 2, wasp: 1, pink: 3, beetle: 5, hornet: 0, bee: 4 };
const JOIN_EVERY = 16; // ticks between two fighters coming in before the fight
const THINK = 30; // ticks a fighter of the demo's own takes before it strikes
const STRIKE_TIME = 24; // ticks a strike plays out
const END_TIME = 90;

const DIE: Record<number, number[][]> = { 0: [], 1: [[4, 4]], 2: [[2, 2], [6, 6]], 3: [[2, 2], [4, 4], [6, 6]], 4: [[2, 2], [6, 2], [2, 6], [6, 6]], 5: [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]], 6: [[2, 2], [6, 2], [2, 4], [6, 4], [2, 6], [6, 6]] };
const BIG_BEE = make(`
....ss.ss...
...sssssss..
..kkyykky...
.kyykyykyyk.
kkyykyykyywk
.kyykyykyyk.
..kkyykkyk..
`)[0];
const HOURGLASS = make(`
kkkkk
.kyk.
..k..
.k.k.
kkkkk
`)[0];
const KEEPER_HEAD = make(`
..yyyy..
.yyyyyy.
..oooo..
yyyyyyyy
..sssk..
..ssss..
.cccccc.
`)[0];
const PINK_HEAD = recolor(KEEPER_HEAD, { c: "p" });
const ARROW_DOWN = recolor(turned(sprite("arrow"), 2), { k: "b" });
const HORNET = recolor(sprite("wasp"), { y: "o" });

interface World {
  fight: State;
  /** How many fights so far: it seeds the dice of the next one. */
  fights: number;
  tick: number;
  /** Ticks in this stretch: before the fight, in this turn, or since the fight ended. */
  clock: number;
  hearts: Record<string, number>;
  /** The last strike, while it plays out. */
  strike: { from: string; to: string; left: number };
  /** Ticks left to show that a press was refused. */
  refused: number;
  helperCalled: boolean;
  fresh: boolean;
}

const castOf = (id: string) => (id === HELPER.id ? HELPER : CAST.find((c) => c.id === id)!);
const rollFor = (fights: number, id: string, i: number) => (fights === 0 ? FIRST_ROLLS[id] : Math.floor(scatter(fights * 31 + i * 7) * (P.rollRange + 1)));

function newFight(w: World | null): World {
  const fights = w ? w.fights + 1 : 0;
  return {
    fight: initialState(P),
    fights,
    tick: w ? w.tick : 0,
    clock: 0,
    hearts: Object.fromEntries([...CAST, HELPER].map((c) => [c.id, c.hearts])),
    strike: { from: "", to: "", left: 0 },
    refused: 0,
    helperCalled: false,
    fresh: w !== null,
  };
}

function picture(id: string): Pixels | null {
  if (id === "wasp") return sprite("wasp");
  if (id === "hornet") return HORNET;
  if (id === "beetle") return sprite("beetle");
  if (id === "bee") return BIG_BEE;
  return null;
}

function die(s: Stage, x: number, y: number, n: number) {
  rect(s, x, y, 9, 9, "k");
  rect(s, x + 1, y + 1, 7, 7, "w");
  for (const [dx, dy] of DIE[n] ?? []) dot(s, x + dx, y + dy, "k");
}

/** A fighter's card: its picture, its speed, its roll on a die and the score they add up to. */
function card(s: Stage, w: World, id: string, x: number, y: number) {
  const f = w.fight.fighters.find((g) => g.id === id);
  if (!f) return;
  const now = acting(w.fight);
  panel(s, x, y, 26, 40, now === id ? "a" : "c", now === id ? "b" : "k");
  const p = picture(id) ?? (id === "pink" ? PINK_HEAD : KEEPER_HEAD);
  draw(s, p, x + 13 - Math.floor(p.width / 2), y + 3 + Math.floor((8 - p.height) / 2), { flip: f.side === 1 });
  draw(s, sprite("bolt"), x + 4, y + 12);
  digits(s, f.speed, x + 13, y + 13, "k");
  die(s, x + 3, y + 21, f.roll);
  digits(s, "+", x + 14, y + 23, "m");
  rect(s, x + 3, y + 31, 20, 1, "m");
  const score = String(f.initiative);
  digits(s, score, x + 13 - Math.floor(digitsWidth(score) / 2), y + 33, "k");
  if (f.waited) draw(s, HOURGLASS, x + 19, y + 2);
  if (!f.alive) {
    dither(s, x + 1, y + 1, 24, 38, "m");
    for (let i = 0; i < 20; i++) {
      dot(s, x + 3 + i, y + 6 + i * 1.5, "r");
      dot(s, x + 22 - i, y + 6 + i * 1.5, "r");
    }
  }
  if (w.fight.status === "fighting" && w.fight.order.indexOf(id) < w.fight.position && f.alive) dither(s, x + 1, y + 1, 24, 38, "d", true);
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "On a snowfield a pixel art beekeeper and her friend in pink face two wasps and a beetle. Cards at the top show each one's speed, a die and the score; at the start they sort themselves: the slow beetle first after a lucky 5, the ties behind it by speed. The beekeeper waits and her card moves to the end; a bee called in mid-round is slotted in, but first acts in the next round.",
      de: "Auf einem Schneefeld stehen eine Imkerin als Pixel Art und ihre Freundin in Rosa zwei Wespen und einem Käfer gegenüber. Karten oben zeigen Tempo, Würfel und Summe; zu Beginn sortieren sie sich: der langsame Käfer nach einer glücklichen 5 zuerst, die Gleichstände dahinter nach Tempo. Die Imkerin wartet, ihre Karte rückt ans Ende; eine Biene, mitten in der Runde gerufen, wird eingereiht, ist aber erst in der nächsten Runde dran.",
    },
    caption: {
      en: "Each fighter's score is its speed plus a roll from 0 to 6, sorted once and kept for the whole fight. A tie goes to the faster one, then to whoever came first, so the order never changes by chance. A fighter may wait once a round to go last, the fallen are skipped, and someone who joins during a round waits for the next one.",
      de: "Die Summe jedes Kämpfers ist sein Tempo plus ein Wurf von 0 bis 6, einmal sortiert und für den ganzen Kampf behalten. Bei Gleichstand geht der Schnellere vor, dann wer zuerst da war, also ändert sich die Reihenfolge nie durch Zufall. Einmal pro Runde darf einer warten und kommt zuletzt, Gefallene werden übersprungen, und wer während einer Runde dazukommt, wartet auf die nächste.",
    },
    try: {
      en: "On your turn, wait: your card goes to the end of the row and the next one acts. Try to wait again: it is refused. Call the bee in the middle of a round: its score is the highest, yet it gets no turn until the next round, and nobody acts twice.",
      de: "Warte, wenn du dran bist: Deine Karte rückt ans Ende der Reihe, und der Nächste handelt. Versuch, noch einmal zu warten: Es wird abgelehnt. Ruf die Biene mitten in einer Runde: Ihre Summe ist die höchste, und doch ist sie erst in der nächsten Runde dran, und niemand handelt zweimal.",
    },
  },
  controls: [
    { buttons: ["a"], en: "begin, strike", de: "beginnen, zuschlagen" },
    { buttons: ["b"], en: "wait", de: "warten" },
    { buttons: ["up"], en: "call the bee", de: "Biene rufen" },
  ],
  posterTicks: 513,

  start: () => newFight(null),

  step(w, input) {
    const tick = w.tick + 1;
    let fight = w.fight;
    let clock = w.clock + 1;
    let { hearts, strike, refused, helperCalled } = w;
    refused = Math.max(0, refused - 1);
    strike = { ...strike, left: Math.max(0, strike.left - 1) };
    const base = { ...w, tick, fresh: false };

    // the helper, once a fight, before or during it
    if (input.pressed.up && !helperCalled && fight.status !== "over") {
      fight = reduce(fight, { type: "join", id: HELPER.id, side: HELPER.side, speed: HELPER.speed, roll: rollFor(w.fights, HELPER.id, 9) }, P);
      helperCalled = true;
    }

    if (fight.status === "before") {
      // the fighters come in one by one; then a press begins the fight
      const joined = fight.fighters.filter((f) => f.id !== HELPER.id).length;
      if (joined < CAST.length && clock % JOIN_EVERY === 0) {
        const c = CAST[joined];
        fight = reduce(fight, { type: "join", id: c.id, side: c.side, speed: c.speed, roll: rollFor(w.fights, c.id, joined) }, P);
      }
      if (input.pressed.a && joined === CAST.length) {
        fight = reduce(fight, { type: "begin" }, P);
        clock = 0;
      }
      return { ...base, fight, clock, helperCalled };
    }
    if (fight.status === "over") {
      if (clock >= END_TIME) return newFight({ ...w, tick });
      return { ...base, fight, clock, strike, refused, helperCalled };
    }
    if (strike.left > 0) return { ...base, fight, clock, strike, refused, helperCalled };

    // whose turn: the beekeeper waits for you, the others strike on their own
    const me = acting(fight) as string;
    const mine = castOf(me);
    const foes = fight.order.filter((id) => fight.fighters.find((f) => f.id === id && f.alive && f.side !== mine.side));
    let act: "strike" | "wait" | null = null;
    if (me === "keeper") {
      if (input.pressed.b) act = "wait";
      else if (input.pressed.a) act = "strike";
    } else if (w.clock >= THINK) act = "strike";
    if (act === "wait") {
      const after = reduce(fight, { type: "wait" }, P);
      if (after.outcome === "refused") refused = 30;
      else {
        fight = after;
        clock = 0;
      }
    } else if (act === "strike" && foes.length > 0) {
      // a strike takes a heart from the foe standing nearest the middle
      const target = [...foes].sort((a, b) => Math.abs(castOf(a).x - 120) - Math.abs(castOf(b).x - 120))[0];
      hearts = { ...hearts, [target]: hearts[target] - 1 };
      strike = { from: me, to: target, left: STRIKE_TIME };
      if (hearts[target] <= 0) fight = reduce(fight, { type: "defeat", id: target }, P);
      if (fight.status === "fighting") fight = reduce(fight, { type: "endTurn" } as Action, P);
      clock = 0;
    }
    return { ...base, fight, clock, hearts, strike, refused, helperCalled };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 60);
    block(s, 0, GROUND, W, H - GROUND, "snow");
    draw(s, recolor(sprite("tree"), { g: "e", l: "w" }), 110, GROUND - 18);

    const fight = w.fight;
    const now = acting(fight);
    // the fighters on the snow
    for (const f of fight.fighters) {
      const c = castOf(f.id);
      let x = c.x;
      if (w.strike.left > 0 && w.strike.from === f.id) x += Math.round((castOf(w.strike.to).x - c.x) * 0.5 * Math.sin((w.strike.left / STRIKE_TIME) * Math.PI));
      const p = picture(f.id);
      if (!f.alive) {
        if (p) draw(s, turned(recolor(p, { y: "m", r: "m", o: "m" }), 2), x - Math.floor(p.width / 2), GROUND - p.height);
        else keeper(s, x, GROUND, { pose: "crouch", facing: 1, colors: { y: "m", o: "n", c: "d" } });
        continue;
      }
      if (p) {
        const y = f.id === "beetle" ? GROUND - p.height : GROUND - 18;
        draw(s, f.id === "wasp" || f.id === "hornet" ? (f.id === "hornet" ? recolor(sprite("wasp", Math.floor(w.tick / 5)), { y: "o" }) : sprite("wasp", Math.floor(w.tick / 5))) : p, x - Math.floor(p.width / 2), y, { flip: f.side === 1 });
      } else keeper(s, x, GROUND, { pose: "stand", facing: 1, colors: f.id === "pink" ? { c: "p" } : {}, arm: w.strike.left > 0 && w.strike.from === f.id ? 1.8 : undefined });
      pips(s, c.x - Math.floor((c.hearts * 4) / 2) + 1, GROUND + 6, c.hearts, w.hearts[f.id], "r", "n", 2);
      if (now === f.id && w.strike.left === 0) draw(s, ARROW_DOWN, c.x - 2, GROUND - 34 + (w.tick % 24 < 12 ? 0 : 1));
    }
    if (w.refused > 0) digits(s, "x", castOf("keeper").x - 1, GROUND - 40, "r");

    // the cards: in the order they came while waiting to begin, in the order of the round once it runs
    const ids = fight.status === "before" ? fight.fighters.map((f) => f.id) : fight.order;
    const left = Math.round((W - ids.length * 28) / 2);
    ids.forEach((id, i) => card(s, w, id, left + i * 28, 4));
    // the round
    if (fight.round > 0) {
      panel(s, W - 22, 4, 19, 11);
      digits(s, fight.round, W - 15, 7, "k");
    }
    if (fight.status === "before" && fight.fighters.length >= CAST.length) keycap(s, W / 2 - 5, 50, Math.floor(w.tick / 20) % 2 === 0, 11);
    if (fight.status === "over" && fight.winner !== null) draw(s, recolor(sprite("flag"), { r: fight.winner === 0 ? "g" : "r" }), fight.winner === 0 ? 30 : 190, GROUND - 46);
  },

  state: (w) => phase(w.fight),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const fight = w.fight;
    const tap = (b: Button): Button[] => (w.tick % 8 < 4 ? [b] : []);
    if (fight.status === "before") return fight.fighters.length >= CAST.length && w.clock > CAST.length * JOIN_EVERY + 24 ? tap("a") : [];
    if (fight.status !== "fighting" || w.strike.left > 0) return [];
    const me = acting(fight);
    // the bee is called while the first wasp is about to strike
    if (me === "wasp" && !w.helperCalled && w.clock > 10) return tap("up");
    if (me !== "keeper" || w.clock < 24) return [];
    const mine = fight.fighters.find((f) => f.id === "keeper");
    // in the first round she waits once, and then tries to wait a second time, which is refused
    if (fight.round === 1 && !mine?.waited) return tap("b");
    if (fight.round === 1 && mine?.waited && w.refused === 0 && w.clock < 40) return tap("b");
    return w.clock >= 50 || fight.round > 1 ? tap("a") : [];
  },
};
