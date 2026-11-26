/* A quest log, playable: an old beekeeper by a notice board hands out the blueprint's own example
   quests, and the log at the top keeps count. How far each goal counts, that one wasp driven off counts
   for every quest that wants it, that a goal stops at its number, that a quest with a hand-in waits,
   that the optional goal never blocks, and which quest the log points at are this blueprint's reference
   code with its QUESTS. The wasps, the woodpile and the pictures are the demo's own: the quests' "wolves"
   are wasps here, their "pelt" a wing a wasp has lost. The diagram on the page follows the first quest. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, block, digits, digitsWidth, dot, draw, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, QUESTS, type State, initialState, phase, reduce } from "./reference.ts";

const GROUND = 112;
const GIVER = 22;
const START_X = 30;
/** The places of the meadow where "a" makes a game event, by the event's name in the quests. */
const PLACES: [string, number][] = [["wood-gathered", 58], ["nail-found", 82], ["child-found", 108], ["pelt-found", 134], ["letter-delivered", 226]];
const WASP_FROM = 150;
const FOLLOWED = "wolves";

const WING = make(`
..sss..
.sseess
sseeee.
seee...
.s.....
`)[0];
const NAIL = make(`
mmmmm
..m..
..m..
..m..
..m..
...m.
`)[0];
const LOG = make(`
.ttttttttt.
thhttthhttt
.ttttttttt.
`)[0];
const LETTER = make(`
kkkkkkkkk
kwkwwwkwk
kwwkwkwwk
kwwwkwwwk
kwwwwwwwk
kkkkkkkkk
`)[0];
const GREY = Object.fromEntries((Object.keys(PALETTE) as Ink[]).map((ink) => [ink, ink === "k" ? "n" : ink === "w" ? "e" : "m"])) as Record<Ink, Ink>;
const HAT = make(`
..ggg..
.glllg.
ggggggg
`)[0];

/** The picture of a goal, by the event it counts. */
const GOAL_PICTURE: Record<string, Pixels> = {
  "wolf-killed": sprite("wasp"),
  "pelt-found": WING,
  "wood-gathered": LOG,
  "nail-found": NAIL,
  "letter-delivered": LETTER,
  "child-found": sprite("bee"),
};

interface Wasp {
  x: number;
  born: number;
  gone: number;
}

interface World {
  log: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  wasps: Wasp[];
  spawned: number;
  /** The last event or what the giver did, shown for a moment: where, and whether it counted. */
  pop: { x: number; counted: boolean; left: number };
  doneFor: number;
  /** Rounds played; in every second one the autoplay gives the first quest up once, at 2 of 3. */
  round: number;
  gaveUp: boolean;
  fresh: boolean;
}

const begin = (): World => ({ log: initialState(DEFAULT_PARAMS, QUESTS), x: START_X, facing: 1, walk: 0, tick: 0, wasps: [], spawned: 0, pop: { x: 0, counted: false, left: 0 }, doneFor: 0, round: 0, gaveUp: false, fresh: false });
const waspX = (w: Wasp, tick: number) => (w.gone > 0 ? w.x : Math.max(WASP_FROM + 8 + (w.born % 3) * 14, W + 10 - (tick - w.born) * 0.8) + Math.sin((tick + w.born) / 11) * 9);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper takes two quests from an older beekeeper in a green hat; at the top a log lists them as rows of pictures with counts. She drives off wasps, and each one moves both wasp rows at once; the short one is finished at 2 and the log points at the other. At 3 an exclamation mark appears over the older beekeeper. She picks up a wasp's wing on the way back and hands the quest in.",
      de: "Eine Imkerin als Pixel Art nimmt zwei Aufträge von einer älteren Imkerin mit grünem Hut an; oben listet ein Buch sie als Reihen von Bildern mit Zählern. Sie vertreibt Wespen, und jede bewegt beide Wespen-Reihen zugleich; die kurze ist bei 2 erledigt, und das Buch zeigt auf die andere. Bei 3 erscheint ein Ausrufezeichen über der Älteren. Auf dem Rückweg hebt sie einen Wespenflügel auf und gibt den Auftrag ab.",
    },
    caption: {
      en: "The blueprint's own five quests. One wasp counts for every quest that wants it. A goal stops at its number, so 3 of 3 never becomes 4. A quest with a hat must be handed in; until then it waits, and the dashed optional goal can still be done. Giving up starts a quest from zero.",
      de: "Die eigenen fünf Aufträge des Blueprints. Eine Wespe zählt für jeden Auftrag, der sie will. Ein Ziel bleibt bei seiner Zahl stehen, aus 3 von 3 wird nie 4. Ein Auftrag mit Hut muss abgegeben werden; bis dahin wartet er, und das gestrichelte Zusatzziel geht noch. Aufgeben startet einen Auftrag bei null.",
    },
    try: {
      en: "Drive off wasps before you take a quest: nothing counts. Take the wood quest and fetch six logs: it stops at 5. Give up the first quest when it reads 2 of 3: it is back to 0, and the arrow in the log moves to the next quest you are working on.",
      de: "Vertreib Wespen, bevor du einen Auftrag annimmst: Nichts zählt. Nimm den Holz-Auftrag und hol sechs Scheite: Er bleibt bei 5 stehen. Gib den ersten Auftrag bei 2 von 3 auf: Er steht wieder auf 0, und der Pfeil im Buch springt zum nächsten Auftrag, an dem du arbeitest.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "take, hand in, act", de: "annehmen, abgeben, tun" },
    { buttons: ["b"], en: "give up a quest", de: "Auftrag aufgeben" },
  ],
  posterTicks: 522,

  start: begin,

  step(w, input) {
    let { log, x, facing, walk, wasps, spawned, doneFor } = w;
    const tick = w.tick + 1;
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    x = Math.max(8, Math.min(W - 8, x + move));
    if (move !== 0) facing = move;
    walk = stepPhase(walk, move);

    // wasps come in from the right now and then, two at most
    wasps = wasps.filter((v) => v.gone === 0 || tick - v.gone < 20);
    if (wasps.filter((v) => v.gone === 0).length < 2 && tick % 90 === 30) {
      wasps = [...wasps, { x: 0, born: tick, gone: 0 }];
      spawned++;
    }

    if (input.pressed.a) {
      if (Math.abs(x - GIVER) <= 12) {
        // at the board: hand in what is ready, else take the next quest the log allows
        const ready = QUESTS.find((q) => log.quests[q.id].status === "ready");
        if (ready) log = reduce(log, { type: "handIn", quest: ready.id }, DEFAULT_PARAMS);
        else {
          const open = QUESTS.find((q) => log.quests[q.id].status === "open" && reduce(log, { type: "accept", quest: q.id }, DEFAULT_PARAMS).outcome === "ok");
          if (open) log = reduce(log, { type: "accept", quest: open.id }, DEFAULT_PARAMS);
        }
        pop = { x: GIVER, counted: log.outcome === "ok", left: 24 };
      } else {
        const wasp = wasps.find((v) => v.gone === 0 && Math.abs(waspX(v, tick) - x) <= 10);
        const place = PLACES.find(([, px]) => Math.abs(px - x) <= 6);
        const name = wasp ? "wolf-killed" : place?.[0];
        if (wasp) wasps = wasps.map((v) => (v === wasp ? { ...v, x: waspX(v, tick), gone: tick } : v));
        if (name) {
          log = reduce(log, { type: "event", name }, DEFAULT_PARAMS);
          pop = { x, counted: log.outcome === "ok", left: 30 };
        }
      }
    }
    let gaveUp = w.gaveUp;
    if (input.pressed.b && log.tracked) {
      if (log.tracked === FOLLOWED) gaveUp = true;
      log = reduce(log, { type: "abandon", quest: log.tracked }, DEFAULT_PARAMS);
    }

    // the first quest handed in: a moment to see it, then the meadow starts over
    doneFor = phase(log, FOLLOWED) === "done" ? doneFor + 1 : 0;
    if (doneFor > 81) return { ...begin(), tick, round: w.round + 1, fresh: true };
    return { log, x, facing, walk, tick, wasps, spawned, pop, doneFor, round: w.round, gaveUp, fresh: false };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 60);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the board, the woodpile, the toolbox, the flowers with a lost little bee, the wing, the hive
    rect(s, 6, GROUND - 26, 2, 26, "h");
    rect(s, 2, GROUND - 30, 12, 10, "t");
    for (let i = 0; i < 3; i++) rect(s, 4, GROUND - 28 + i * 3, 8, 1, "c");
    for (let i = 0; i < 3; i++) draw(s, LOG, 52 + (i % 2) * 2, GROUND - 3 - i * 3);
    rect(s, 76, GROUND - 6, 12, 6, "b");
    rect(s, 76, GROUND - 6, 12, 1, "s");
    rect(s, 80, GROUND - 8, 4, 2, "k");
    for (let i = 0; i < 3; i++) draw(s, sprite("flower"), 102 + i * 6, GROUND - 7);
    const rescued = w.log.quests.rescue.progress.find >= 1;
    if (!rescued) draw(s, sprite("bee", Math.floor(w.tick / 6)), 106, GROUND - 12);
    const winged = w.log.quests.wolves.progress.pelt >= 1;
    if (!winged) draw(s, WING, 131, GROUND - 5);
    draw(s, sprite("hive"), 219, GROUND - 10);

    keeper(s, GIVER, GROUND, { pose: "stand", facing: 1, colors: { y: "l", o: "g", c: "d", b: "t", u: "t" } });
    // something to hand in: the giver calls
    if (Object.values(w.log.quests).some((q) => q.status === "ready") && Math.floor(w.tick / 15) % 2 === 0) digits(s, "!", GIVER - 1, GROUND - 32, "o");
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing });
    for (const v of w.wasps) {
      const vx = waspX(v, w.tick);
      if (v.gone > 0) draw(s, sprite("puff", (w.tick - v.gone) > 10 ? 1 : 0), vx - 3, GROUND - 30 - (w.tick - v.gone));
      else draw(s, sprite("wasp", Math.floor(w.tick / 4)), vx - 5, GROUND - 30 + Math.sin((w.tick + v.born) / 7) * 4, { flip: true });
    }
    if (w.pop.left > 0) {
      const t = w.pop.counted ? "+" : "x";
      digits(s, t, w.pop.x - 1, GROUND - 36 - Math.floor((30 - w.pop.left) / 6), w.pop.counted ? "g" : "m");
    }

    // the log: a row for each quest, its goals with their counts, a hat if it must be handed in
    panel(s, 2, 2, 152, 58);
    QUESTS.forEach((q, i) => {
      const y = 5 + i * 11;
      const qs = w.log.quests[q.id];
      const status = qs.status;
      const tracked = w.log.tracked === q.id;
      if (status === "ready") rect(s, 13, y - 1, 138, 11, "y");
      else if (status === "done") rect(s, 13, y - 1, 138, 11, "f");
      if (tracked) {
        rect(s, 6, y + 2, 3, 5, "b");
        dot(s, 9, y + 4, "b");
      }
      let gx = 16;
      for (const g of q.goals) {
        // a quest not taken is drawn in grey
        const p = status === "open" ? recolor(GOAL_PICTURE[g.event], GREY) : GOAL_PICTURE[g.event];
        draw(s, p, gx, y + 4 - Math.floor(p.height / 2));
        gx += p.width + 3;
        const text = `${qs.progress[g.id]}/${g.need}`;
        digits(s, text, gx, y + 2, status === "open" ? "m" : "k");
        if (g.optional) for (let d = 0; d < digitsWidth(text) + p.width + 5; d += 2) dot(s, gx - p.width - 4 + d, y + 8, "m");
        gx += digitsWidth(text) + 10;
      }
      if (q.handIn) draw(s, HAT, 112, y + 3);
      if (q.requires && w.log.quests[q.requires].status !== "done") draw(s, sprite("lock"), 124, y);
      if (status === "done") draw(s, sprite("star"), 138, y);
      else if (status === "ready") digits(s, "!", 141, y + 2, "o");
    });
  },

  state: (w) => phase(w.log, FOLLOWED),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    const quests = w.log.quests;
    const goTo = (x: number, press: "a" | null = "a") => {
      if (Math.abs(w.x - x) <= 1) return press && tick % 10 === 0 ? [press] : [];
      return [w.x < x ? ("right" as const) : ("left" as const)];
    };
    // take the two wasp quests, drive off wasps until the first is ready, fetch the wing, hand it in
    if (quests.wolves.status === "open") return goTo(GIVER + 4);
    if (quests.cull.status === "open") return goTo(GIVER + 4);
    if (quests.wolves.status === "active") {
      if (w.round % 2 === 1 && !w.gaveUp && quests.wolves.progress.kill === 2) return ["b"];
      const wasp = w.wasps.find((v) => v.gone === 0);
      if (!wasp) return goTo(WASP_FROM, null);
      const vx = waspX(wasp, w.tick);
      if (Math.abs(vx - w.x) <= 6) return tick % 10 === 0 ? ["a"] : [];
      return [vx > w.x ? "right" : "left"];
    }
    if (quests.wolves.status === "ready") {
      if (quests.wolves.progress.pelt < 1) return goTo(134);
      return goTo(GIVER + 4);
    }
    return [];
  },
};
