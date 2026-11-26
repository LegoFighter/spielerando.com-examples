/* Turn-based combat, playable: the beekeeper and a big bee against a wasp and a beetle in a meadow.
   Who acts in which order, what a hit takes off after defence and a block, who is skipped because
   they have fallen, when a round is over and when one side has won are this blueprint's reference
   code. The menu, the enemies' choices, the steps forward and the pictures are the demo's own. The
   row at the top is the order of the round: the one whose turn it is framed, the ones who acted
   dimmed, the fallen crossed out. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, recolor, sprite, turned } from "../../kit/sprites.ts";
import { type Pixels, type Stage, H, W, bar, block, digits, digitsWidth, dither, draw, frame, keycap, line, panel, rect, ring, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Action, type State, type Unit, initialState, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 100;
const unit = (id: string, side: 0 | 1, hp: number, attack: number, defense: number, speed: number): Unit => ({ id, side, hp, maxHp: hp, attack, defense, speed, guarding: false });
/** The line-up, the demo's own: listed in this order, they act by speed. */
const KEEPER = unit("keeper", 0, 20, 6, 2, 4);
const BEE = unit("bee", 0, 9, 6, 0, 6);
const FOES = [unit("wasp", 1, 10, 7, 1, 7), unit("beetle", 1, 13, 8, 1, 2)];
/** The line-up with the one in front listed first. */
const lineUp = (front: string): Unit[] => (front === "bee" ? [BEE, KEEPER, ...FOES] : [KEEPER, BEE, ...FOES]);
const FRONT = 64; // where the one in front stands, and the one behind
const BEHIND = 34;
const FOE_PLACE: Record<string, { x: number; y: number }> = { wasp: { x: 170, y: GROUND - 12 }, beetle: { x: 204, y: GROUND } };
function placeOf(w: World, id: string) {
  if (id === "keeper" || id === "bee") {
    const x = id === w.front ? FRONT : BEHIND;
    return { x, y: id === "bee" ? GROUND - 16 : GROUND };
  }
  return FOE_PLACE[id];
}
const STEP_TIME = 34; // ticks an action takes to play out
const THINK = 30; // ticks an enemy waits before it acts
const END_TIME = 80; // ticks the result shows before the next line-up
const ACTIONS = ["attack", "guard", "wait"] as const;

const BIG_BEE = make(`
....ss.ss...
...sssssss..
..kkyykky...
.kyykyykyyk.
kkyykyykyywk
.kyykyykyyk.
..kkyykkyk..
`)[0];
const WASP = make(`
......ss.ss.......
.....sssssss......
......sssss.......
...kkkkkkkkkkk....
..kyykkyykkyykkk..
kkyyykkyyykkyykwk.
..kyykkyykkyykkkkk
...kkkkkkkkkkk....
......k...k.......
.....k...k........

..................
..................
..................
...kkkkkkkkkkk....
..kyykkyykkyykkk..
kkyyykkyyykkyykwk.
..kyykkyykkyykkkkk
...kkkkkkkkkkk....
.....sssssss......
......ss.ss.......
`);
const BEETLE = make(`
......kkkkkkkk......
....kkrrrrrrrrkk....
...krrpprrrrrrrrk...
..krrpprrrrrrrrrkkk.
..krrrrrrrrrrrrrknnk
.krrrrrrrrrrrrrrknwk
.krrrrrrrrrrrrrrknnk
.kkkkkkkkkkkkkkkkkk.
..k..k...k...k..k...
.k..k...k...k..k....
`)[0];
const HOURGLASS = make(`
kkkkkkk
.kyyyk.
..kyk..
...k...
..k.k..
.k.y.k.
kkkkkkk
`)[0];
const CROSS = make(`
r.....r
.r...r.
..r.r..
...r...
..r.r..
.r...r.
r.....r
`)[0];

const ARROW_DOWN = recolor(turned(sprite("arrow"), 2), { k: "o" });
/** The beekeeper's hat and face, for the row at the top. */
const KEEPER_HEAD = make(`
..yyyy..
.yyyyyy.
..oooo..
yyyyyyyy
..sssk..
..sssk..
..ssss..
`)[0];

interface World {
  /** null while the line-up stands and the battle has not begun. */
  battle: State | null;
  tick: number;
  /** Ticks the current turn has lasted, and ticks left of the action being played out. */
  think: number;
  busy: number;
  last: { actor: string; target: string | null; kind: string; value: number };
  /** The menu: which action, which enemy. */
  pick: number;
  aim: number;
  /** The round of the last action, as it was shown when it was played. */
  shownRound: number;
  ended: number;
  wins: number;
  fresh: boolean;
  setup: number;
  /** Who stands in front of the two: listed first, and the one the enemies go for. */
  front: string;
}

const living = (b: State, side: 0 | 1) => b.units.filter((u) => u.side === side && u.hp > 0);
const byId = (b: State, id: string) => b.units.find((u) => u.id === id) as Unit;

function stateOf(w: World): string {
  if (!w.battle) return "setup";
  if (w.battle.winner === "draw") return "draw";
  if (w.battle.winner !== null) return "won";
  return w.battle.acted.length === 0 ? "first" : "turn";
}

function picture(id: string): Pixels {
  if (id === "bee") return BIG_BEE;
  if (id === "wasp") return WASP[0];
  return BEETLE;
}

function drawUnit(s: Stage, w: World, u: Unit, x: number, y: number) {
  const down = u.hp <= 0;
  if (u.id === "keeper") keeper(s, x, y, { pose: down ? "crouch" : "stand", facing: 1, colors: down ? { y: "m", o: "n", c: "d" } : {}, arm: w.busy > 0 && w.last.actor === "keeper" && w.last.kind === "attack" ? 1.8 : undefined });
  else {
    const p = down ? turned(recolor(picture(u.id), { y: "m", r: "m", p: "e" }), 2) : picture(u.id);
    const flip = u.side === 1;
    draw(s, u.id === "wasp" && !down ? WASP[Math.floor(w.tick / 5) % 2] : p, x - Math.floor(p.width / 2), down ? GROUND - p.height : y - p.height, { flip });
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "In a meadow a pixel art beekeeper and a big bee face a wasp and a beetle. A row at the top shows the order of the round: the wasp first, the beetle last, the one whose turn it is in a frame. Each steps forward in turn and numbers pop up; the beekeeper raises her shield once and the beetle's blow is halved. The wasp falls, is crossed out in the row and is skipped from then on, until the beetle falls too.",
      de: "Auf einer Wiese stehen eine Imkerin als Pixel Art und eine große Biene einer Wespe und einem Käfer gegenüber. Eine Reihe oben zeigt die Reihenfolge der Runde: die Wespe zuerst, der Käfer zuletzt, wer dran ist, im Rahmen. Jeder tritt der Reihe nach vor, und Zahlen erscheinen; einmal hebt die Imkerin den Schild, und der Stoß des Käfers wird halbiert. Die Wespe fällt, wird in der Reihe durchgestrichen und von da an übersprungen, bis auch der Käfer fällt.",
    },
    caption: {
      en: "The fastest acts first, whatever the order they were listed in, and everyone acts once per round. A fallen fighter loses their turn and the round still moves on. A hit always does at least 1, a raised shield lets half through until its owner's next turn, and after 30 rounds the battle is a draw.",
      de: "Wer am schnellsten ist, handelt zuerst, egal in welcher Reihenfolge alle aufgestellt wurden, und jeder handelt einmal pro Runde. Wer gefallen ist, verliert seinen Zug, und die Runde geht trotzdem weiter. Ein Treffer macht immer mindestens 1, ein erhobener Schild lässt die Hälfte durch, bis seine Trägerin wieder dran ist, und nach 30 Runden endet der Kampf unentschieden.",
    },
    try: {
      en: "Before the start, swap who stands in front: the row at the top stays the same, because speed decides. Knock the wasp out in the first round: in the next round it is crossed out and the bee goes first. Raise the shield just before the beetle's turn: its blow of 6 comes through as 3, and the shield is gone when your turn comes. Only wait, again and again: every round still ends.",
      de: "Tausch vor dem Start, wer vorne steht: Die Reihe oben bleibt gleich, denn das Tempo entscheidet. Schalte die Wespe in der ersten Runde aus: In der nächsten ist sie durchgestrichen, und die Biene ist zuerst dran. Heb den Schild kurz vor dem Zug des Käfers: Sein Stoß von 6 kommt als 3 an, und der Schild ist weg, wenn du wieder dran bist. Warte nur, immer wieder: Jede Runde endet trotzdem.",
    },
  },
  controls: [
    { buttons: ["up", "down"], en: "choose action", de: "Aktion wählen" },
    { buttons: ["left", "right"], en: "choose enemy, swap places", de: "Gegner wählen, tauschen" },
    { buttons: ["a"], en: "start, act", de: "starten, handeln" },
  ],
  posterTicks: 615,

  start: () => ({ battle: null, tick: 0, think: 0, busy: 0, last: { actor: "", target: null, kind: "", value: 0 }, pick: 0, aim: 0, shownRound: 1, ended: 0, wins: 0, fresh: false, setup: 0, front: "keeper" }),

  step(w, input) {
    const tick = w.tick + 1;
    const base = { ...w, tick, fresh: false };
    if (!w.battle) {
      // in the line-up the arrows swap who stands in front; it changes who is listed first, not who is faster
      if (input.pressed.left || input.pressed.right) return { ...base, front: w.front === "keeper" ? "bee" : "keeper", setup: w.setup + 1 };
      if (input.pressed.a) {
        const battle = initialState(P, lineUp(w.front));
        return { ...base, battle, think: 0, pick: 0, aim: 0, shownRound: battle.round, setup: 0 };
      }
      return { ...base, setup: w.setup + 1 };
    }
    const b = w.battle;
    if (b.winner !== null) {
      // the result shows for a while, then the line-up stands again
      if (w.ended + 1 >= END_TIME) return { ...base, battle: null, ended: 0, busy: 0, think: 0, last: { actor: "", target: null, kind: "", value: 0 }, fresh: true, setup: 0 };
      return { ...base, ended: w.ended + 1, busy: Math.max(0, w.busy - 1) };
    }
    if (w.busy > 0) return { ...base, busy: w.busy - 1 };
    const me = byId(b, b.current as string);
    const enemies = living(b, me.side === 0 ? 1 : 0);
    let { pick, aim } = w;
    let action: Action | null = null;
    if (me.side === 1) {
      // the enemies go for whoever stands in front, else the one behind
      if (w.think >= THINK) action = { type: "attack", target: (enemies.find((u) => u.id === w.front) ?? enemies[0]).id };
    } else {
      if (input.pressed.down) pick = (pick + 1) % ACTIONS.length;
      if (input.pressed.up) pick = (pick + ACTIONS.length - 1) % ACTIONS.length;
      if (input.pressed.right) aim = (aim + 1) % enemies.length;
      if (input.pressed.left) aim = (aim + enemies.length - 1) % enemies.length;
      aim = Math.min(aim, enemies.length - 1);
      if (input.pressed.a) action = pick === 0 ? { type: "attack", target: enemies[aim].id } : { type: ACTIONS[pick] } as Action;
    }
    if (!action) return { ...base, pick, aim, think: w.think + 1 };
    const target = action.type === "attack" ? byId(b, action.target) : null;
    const battle = reduce(b, action, P);
    const value = target ? target.hp - byId(battle, target.id).hp : 0;
    return {
      ...base,
      battle,
      pick: 0,
      aim: 0,
      think: 0,
      busy: STEP_TIME,
      last: { actor: me.id, target: target ? target.id : null, kind: action.type, value },
      shownRound: battle.winner === null ? battle.round : w.shownRound,
      wins: battle.winner === 0 ? w.wins + 1 : w.wins,
    };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 50);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 112, GROUND - 18);
    draw(s, sprite("flower"), 90, GROUND - 7);
    draw(s, sprite("flower"), 140, GROUND - 7);
    const b = w.battle ?? initialState(P, lineUp(w.front));

    // everyone at their place; the one acting steps towards the one they hit
    for (const u of b.units) {
      const home = placeOf(w, u.id);
      let x = home.x;
      if (w.busy > 0 && w.last.actor === u.id && w.last.kind === "attack" && w.last.target) {
        const to = placeOf(w, w.last.target).x;
        const k = Math.sin(((STEP_TIME - w.busy) / STEP_TIME) * Math.PI);
        x = Math.round(home.x + (to - home.x) * 0.6 * k);
      }
      drawUnit(s, w, u, x, home.y);
      // health under each, and a shield over a raised guard
      bar(s, home.x - 9, GROUND + 5, 18, 4, u.hp / u.maxHp, u.side === 0 ? "g" : "r");
      if (u.guarding && u.hp > 0) draw(s, sprite("shield"), home.x + (u.side === 0 ? 6 : -14), home.y - 26);
    }
    // whose turn it is: an arrow over them that bobs
    if (w.battle && w.battle.current && w.busy === 0) {
      const at = placeOf(w, w.battle.current);
      draw(s, ARROW_DOWN, at.x - 2, at.y - 34 + (w.tick % 24 < 12 ? 0 : 1));
    }
    // what the last action did, over its target
    if (w.busy > 0 && w.last.target) {
      const at = placeOf(w, w.last.target);
      const text = `-${w.last.value}`;
      digits(s, text, at.x - Math.floor(digitsWidth(text) / 2), Math.min(at.y, GROUND - 14) - 30 + Math.floor(w.busy / 6), "r");
    }

    // the order of the round
    const order = b.order;
    panel(s, 3, 3, 12 + order.length * 18, 18);
    order.forEach((id, i) => {
      const u = byId(b, id);
      const x = 8 + i * 18;
      slot(s, x, 5, 14, w.battle !== null && w.battle.current === id);
      const p = id === "keeper" ? KEEPER_HEAD : id === "bee" ? BIG_BEE : sprite(id);
      draw(s, p, x + 7 - Math.floor(p.width / 2), 12 - Math.floor(p.height / 2), { flip: u.side === 1 });
      if (w.battle && w.battle.acted.includes(id)) dither(s, x + 1, 6, 12, 12, "d");
      if (u.hp <= 0) draw(s, CROSS, x + 4, 9);
    });
    // the round
    panel(s, W - 34, 3, 31, 13);
    ring(s, W - 27, 9, 3, "k");
    rect(s, W - 25, 4, 3, 1, "k");
    rect(s, W - 24, 5, 1, 1, "k");
    digits(s, w.battle ? w.shownRound : 0, W - 20, 7, "k");

    // the menu, when it is the player's turn
    if (w.battle && w.battle.winner === null && w.busy === 0 && byId(w.battle, w.battle.current as string).side === 0) {
      const x = 84;
      const y = GROUND + 12;
      panel(s, x, y, 72, 20);
      [sprite("sword"), sprite("shield"), HOURGLASS].forEach((p, i) => {
        slot(s, x + 4 + i * 22, y + 3, 14, i === w.pick);
        draw(s, p, x + 11 + i * 22 - Math.floor(p.width / 2), y + 10 - Math.floor(p.height / 2));
      });
      if (w.pick === 0) {
        const foes = living(w.battle, 1);
        const target = foes[Math.min(w.aim, foes.length - 1)];
        if (target) {
          const at = placeOf(w, target.id);
          line(s, at.x - 7, GROUND + 2, at.x + 7, GROUND + 2, "r");
          frame(s, at.x - 9, at.y - 24, 18, 26, "r");
        }
      }
    }
    // before the battle: the key to start blinks; after it: a flag over the side that won
    if (!w.battle) keycap(s, W / 2 - 5, GROUND + 14, Math.floor(w.tick / 20) % 2 === 0, 11);
    else if (w.battle.winner !== null) {
      const flag = w.battle.winner === "draw" ? recolor(sprite("flag"), { r: "m" }) : recolor(sprite("flag"), { r: "g" });
      const x = w.battle.winner === 1 ? 190 : 48;
      draw(s, flag, x, GROUND - 40);
    }
  },

  state: stateOf,
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    if (!w.battle) return w.setup >= 40 && w.setup % 6 < 3 ? ["a"] : [];
    const b = w.battle;
    if (b.winner !== null || w.busy > 0) return [];
    const me = byId(b, b.current as string);
    if (me.side === 1) return [];
    // the poster's plan: both go for the wasp first, then the beetle; in round 2 the beekeeper raises her shield
    const want = me.id === "keeper" && b.round === 2 ? 1 : 0;
    const foes = living(b, 1);
    const target = foes.findIndex((u) => u.id === (foes.some((f) => f.id === "wasp") ? "wasp" : "beetle"));
    const tap = (button: Button): Button[] => (w.tick % 8 < 4 ? [button] : []);
    if (w.think < 20) return [];
    if (w.pick !== want) return tap("down");
    if (want === 0 && w.aim !== target) return tap("right");
    return tap("a");
  },
};
