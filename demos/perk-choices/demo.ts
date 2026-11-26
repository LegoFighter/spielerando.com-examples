/* Perk choices, playable: bees fill the honey meter, every full meter is a level, and every level
   lays a hand of perk cards over the meadow. Which cards come, what is left out, how level-ups pile
   up while a hand is open, what a new hand costs and when nothing is left are this blueprint's
   reference code, with its own pool of seven perks. The bees, the meter, the random numbers (the
   kit's `scatter`, the same on every run) and the pictures are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { PALETTE, type Ink } from "../../kit/palette.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, bar, block, digits, digitsWidth, draw, frame, panel, pips, rect, scatter, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, EXAMPLE_PERKS, type State, eligible, initialState, phase, reduce, stacksOf } from "./reference.ts";

const GROUND = 96;
const LEVEL_TICKS = 36; // a full honey meter: the demo's own pace, quick, so that levels pile up
const FULL_TICKS = 90; // how long "nothing left" shows before the demo starts over
const CARD_W = 28;
const CARD_H = 38;
const HAND_Y = 46;

const BOOT = make(`
.kkk...
.kbbk..
.kbbk..
.kbbk..
.kbbbkk
kbbbbbk
kkkkkkk
`)[0];
const EYE = make(`
..kkkkk..
.kwwwwwk.
kwwbbbwwk
kwwbkbwwk
kwwbbbwwk
.kwwwwwk.
..kkkkk..
`)[0];
const CLOVER = make(`
.ll.ll.
lggtggl
.lgggl.
.ggtgg.
lggtggl
.ll.ll.
...t...
`)[0];
const DIE = make(`
kkkkkkk
kwwwwwk
kwkwwwk
kwwwwwk
kwwwkwk
kwwwwwk
kkkkkkk
`)[0];
const SPIKES = recolor(sprite("spikes"), { e: "m", m: "n" });
/** A perk whose need is missing: only its outline, pale. */
const ghost = (icon: Pixels) => recolor(icon, Object.fromEntries(Object.keys(PALETTE).map((ink) => [ink, ink === "k" ? "m" : "e"])) as Partial<Record<Ink, Ink>>);
const GHOSTS = new Map<string, Pixels>();
/** A picture for each perk of the blueprint's example pool. */
const ICON: Record<string, () => Pixels> = {
  sturdy: () => sprite("shield"),
  swift: () => BOOT,
  "keen-eye": () => EYE,
  lucky: () => CLOVER,
  thorns: () => SPIKES,
  "second-wind": () => sprite("bolt"),
  jackpot: () => sprite("chest"),
};

/** The order the poster takes perks in. */
const PREFER = ["sturdy", "swift", "lucky", "thorns", "second-wind", "keen-eye", "jackpot"];

interface World {
  perks: State;
  cursor: number;
  tick: number;
  /** Ticks of honey in the meter towards the next level. */
  meter: number;
  /** How many sets of random numbers were used: the next set is drawn from this. */
  draws: number;
  /** Ticks since the hand or the place in the diagram last changed. */
  since: number;
  /** How many hands have opened so far. */
  hands: number;
  /** A perk just taken, lit up in the rack for a moment. */
  took: { id: string; left: number };
  /** Ticks to show the die in red after a new hand was refused. */
  refused: number;
  full: number;
  restarted: boolean;
}

const rolls = (n: number) => [scatter(n * 3 + 501), scatter(n * 3 + 502), scatter(n * 3 + 503)];

const fresh = (): World => ({ perks: initialState(DEFAULT_PARAMS, EXAMPLE_PERKS), cursor: 0, tick: 0, meter: 0, draws: 0, since: 0, hands: 0, took: { id: "", left: 0 }, refused: 0, full: 0, restarted: false });

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands by a hive while bees fill a honey meter. Each time it is full, three cards with pictures rise over the meadow and she keeps one; below, a rack of seven perks fills up, and some wear a lock until the perk they need is taken. When every perk is full, no more cards come.",
      de: "Eine Imkerin als Pixel Art steht an einem Bienenstock, während Bienen eine Honiganzeige füllen. Jedes Mal, wenn sie voll ist, steigen drei Karten mit Bildern über der Wiese auf, und sie behält eine; unten füllt sich ein Regal mit sieben Vorteilen, und manche tragen ein Schloss, bis der Vorteil genommen ist, den sie brauchen. Wenn alle voll sind, kommen keine Karten mehr.",
    },
    caption: {
      en: "Each level lays up to 3 different cards, drawn by weight from what may still be offered: nothing at its limit, nothing whose lock is still shut. Levels that come while a hand is open wait as a stack. You start with 2 new hands, and turning a hand down gives 1 back.",
      de: "Jede Stufe legt bis zu 3 verschiedene Karten, nach Gewicht gezogen aus dem, was noch angeboten werden darf: nichts an seiner Grenze, nichts, dessen Schloss noch zu ist. Stufen, die kommen, während eine Hand offen ist, warten als Stapel. Du hast anfangs 2 neue Hände, und eine Hand abzulehnen gibt 1 zurück.",
    },
    try: {
      en: "Take the shield and the spikes lose their lock; take it three times and it never shows on a card again. Ask for a new hand: cards you were not shown come in and the die drops by one; when too few are left, old cards fill the gaps. Leave a hand open and watch the stack grow.",
      de: "Nimm den Schild, und die Stacheln verlieren ihr Schloss; nimm ihn dreimal, und er kommt auf keiner Karte mehr. Verlang eine neue Hand: Karten, die du nicht gesehen hast, kommen dazu, und der Würfel sinkt um eins; sind zu wenige übrig, füllen alte Karten die Lücken. Lass eine Hand offen und sieh dem Stapel beim Wachsen zu.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "choose a card", de: "Karte wählen" },
    { buttons: ["a"], en: "take it, open next", de: "nehmen, nächste öffnen" },
    { buttons: ["b"], en: "new hand", de: "neue Hand" },
    { buttons: ["down"], en: "turn the hand down", de: "Hand ablehnen" },
  ],
  posterTicks: 720,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    let { perks, cursor, meter, draws } = w;
    let took = { ...w.took, left: Math.max(0, w.took.left - 1) };
    let refused = Math.max(0, w.refused - 1);
    const before = perks;

    if (perks.offer.length > 0) {
      if (input.pressed.right) cursor = Math.min(perks.offer.length - 1, cursor + 1);
      if (input.pressed.left) cursor = Math.max(0, cursor - 1);
      if (input.pressed.a) {
        const id = perks.offer[Math.min(cursor, perks.offer.length - 1)];
        perks = reduce(perks, { type: "pick", perk: id }, DEFAULT_PARAMS);
        took = { id, left: 30 };
      } else if (input.pressed.b) {
        perks = reduce(perks, { type: "reroll", rolls: rolls(draws++) }, DEFAULT_PARAMS);
        if (perks.outcome === "refused") refused = 20;
      } else if (input.pressed.down) perks = reduce(perks, { type: "skip" }, DEFAULT_PARAMS);
    } else if (input.pressed.a) perks = reduce(perks, { type: "open", rolls: rolls(draws++) }, DEFAULT_PARAMS);

    // the bees: a full meter is a level, and the reference decides what it brings. On a tick the
    // player already did something it waits one tick, so that every change is one move of the blueprint.
    meter = Math.min(LEVEL_TICKS, meter + 1);
    if (meter >= LEVEL_TICKS && perks === before) {
      meter = 0;
      perks = reduce(perks, { type: "levelUp", rolls: rolls(draws++) }, DEFAULT_PARAMS);
    }
    cursor = Math.max(0, Math.min(cursor, perks.offer.length - 1));

    const changed = phase(perks) !== phase(before) || perks.offer.join() !== before.offer.join();
    const full = phase(perks) === "full" ? w.full + 1 : 0;
    if (full > FULL_TICKS) return { ...fresh(), tick, restarted: true };
    const hands = w.hands + (before.offer.length === 0 && perks.offer.length > 0 ? 1 : 0);
    return { perks, cursor, tick, meter, draws, since: changed ? 0 : w.since + 1, hands, took, refused, full, restarted: false };
  },

  draw(w, s) {
    const p = w.perks;
    sky(s, "meadow", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 216, GROUND - 18);
    draw(s, sprite("hive"), 30, GROUND - 10);
    keeper(s, 16, GROUND, { pose: "stand", facing: 1, arm: w.took.left > 0 ? 2.6 : undefined });
    // a bee carries nectar home all the time; the meter is what they brought
    const flight = (w.meter / LEVEL_TICKS + 0.5) % 1;
    draw(s, sprite("bee", Math.floor(w.tick / 4)), 200 - flight * 150, 30 + Math.sin(flight * 9) * 6, { flip: true });

    // level and honey meter; new hands left
    panel(s, 3, 3, 92, 13);
    draw(s, sprite("star"), 6, 6);
    digits(s, p.level, 15, 7, "k");
    bar(s, 29, 6, 62, 7, w.meter / LEVEL_TICKS, "y");
    panel(s, W - 40, 3, 37, 13, w.refused > 0 ? "p" : "c");
    draw(s, DIE, W - 37, 6);
    digits(s, p.rerolls, W - 26, 7, w.refused > 0 ? "r" : "k");

    // the hand
    const n = p.offer.length;
    const left = Math.round(W / 2 - (n * CARD_W + (n - 1) * 6) / 2);
    p.offer.forEach((id, i) => {
      const x = left + i * (CARD_W + 6);
      const rise = Math.max(0, 8 - w.since);
      const y = HAND_Y + rise;
      panel(s, x, y, CARD_W, CARD_H, "c");
      if (i === w.cursor) {
        frame(s, x - 2, y - 2, CARD_W + 4, CARD_H + 4, "b");
        frame(s, x - 1, y - 1, CARD_W + 2, CARD_H + 2, "b");
      }
      const icon = ICON[id]();
      draw(s, icon, x + Math.floor((CARD_W - icon.width) / 2), y + 13 - Math.floor(icon.height / 2));
      const perk = p.pool.find((q) => q.id === id)!;
      const dot = 2;
      pips(s, x + Math.floor((CARD_W - perk.maxStacks * (dot + 2) + 2) / 2), y + 29, perk.maxStacks, stacksOf(p, id), "y", "n", dot);
    });

    // levels still owed: a stack of card backs, the open hand not counted
    const waiting = p.owed - (n > 0 ? 1 : 0);
    for (let k = Math.min(waiting, 4) - 1; k >= 0; k--) panel(s, 196 + k * 2, 54 - k * 2, 18, 24, "u");
    if (waiting > 0) {
      const pulse = n === 0 && Math.floor(w.tick / 10) % 2 === 0;
      panel(s, 196, 54, 18, 24, pulse ? "s" : "b");
      const text = `x${waiting}`;
      digits(s, text, 205 - Math.floor(digitsWidth(text) / 2), 63, "w");
    }
    if (phase(p) === "full") draw(s, sprite("star"), W / 2 - 3, HAND_Y + 14 - (Math.floor(w.tick / 12) % 2));

    // the rack: every perk of the pool, how often it was taken, and a lock while its need is missing
    panel(s, 2, 99, W - 4, 34, "d");
    const open = new Set(eligible(p).map((q) => q.id));
    p.pool.forEach((perk, i) => {
      const x = 6 + i * 33;
      const lit = w.took.left > 0 && w.took.id === perk.id;
      rect(s, x, 102, 30, 28, lit ? "a" : "c");
      const locked = perk.requires !== undefined && stacksOf(p, perk.requires) < 1;
      let icon = ICON[perk.id]();
      if (locked) {
        if (!GHOSTS.has(perk.id)) GHOSTS.set(perk.id, ghost(icon));
        icon = GHOSTS.get(perk.id)!;
      }
      draw(s, icon, x + Math.floor((30 - icon.width) / 2), 112 - Math.floor(icon.height / 2));
      if (locked) draw(s, sprite("lock"), x + 22, 103);
      const done = stacksOf(p, perk.id) >= perk.maxStacks;
      pips(s, x + Math.floor((30 - perk.maxStacks * 4 + 2) / 2), 124, perk.maxStacks, stacksOf(p, perk.id), done ? "o" : "y", "n", 2);
      if (!open.has(perk.id) && !locked && !done) frame(s, x, 102, 30, 28, "m");
    });
  },

  state: (w) => phase(w.perks),
  restarted: (w) => w.restarted,

  autoplay(_tick, w) {
    const p = w.perks;
    const where = phase(p);
    if (where === "waiting") return w.since === 14 ? ["a"] : [];
    if (where !== "choosing" || w.since < 10) return [];
    // the third hand: turn it down, which gives a new hand back; the fourth: let levels pile up;
    // the fifth, with six perks open: ask for a new hand once, and all three cards change
    if (w.hands === 3) return w.since === 24 ? ["down"] : [];
    if (w.hands === 4 && p.owed < 3) return [];
    if (w.hands === 5 && p.rerolls === DEFAULT_PARAMS.startingRerolls + DEFAULT_PARAMS.skipRerolls && p.outcome !== "refused") return w.since === 30 ? ["b"] : [];
    // take the card first in this order, walking the frame to it: the shield and the boot first, which open two locks
    const target = Math.max(0, p.offer.findIndex((id) => id === PREFER.find((q) => p.offer.includes(q))));
    const press = (b: Button): Button[] => (w.since % 6 === 0 ? [b] : []);
    if (w.cursor < target) return press("right");
    if (w.cursor > target) return press("left");
    return w.since >= 14 ? press("a") : [];
  },
};
