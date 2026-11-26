/* Skill tree, playable: the beekeeper's own skills grow like a tree, roots at the bottom. Every jar
   of honey she fills is a level and brings a point; the points buy ranks. What can be bought, what
   can be given back, and what a reset returns are this blueprint's reference code, run on the
   demo's own tree of five beekeeping skills, which the reference checks for loops and missing
   skills when the demo loads. What each skill changes in the meadow is the demo's own.

   The diagram on the page follows one skill: calming the bees, which needs rank 2 of smoke. It is
   the node with the ring. */

import { type Button, type Demo } from "../../kit/demo.ts";
import type { Ink } from "../../kit/palette.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { type Pixels, H, W, bar, block, digits, draw, frame, line, panel, pips, rect, ring, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type SkillNode, type State, canBuy, canRefund, initialState, rankOf, reduce, requirementsMet, validateTree } from "./reference.ts";

const TREE: SkillNode[] = [
  { id: "smoke", cost: 1, maxRank: 3, requires: [] },
  { id: "veil", cost: 1, maxRank: 2, requires: [] },
  { id: "calm", cost: 2, maxRank: 2, requires: [{ node: "smoke", rank: 2 }] },
  { id: "swarm", cost: 2, maxRank: 1, requires: [{ node: "smoke", rank: 1 }, { node: "veil", rank: 1 }] },
  { id: "queen", cost: 3, maxRank: 1, requires: [{ node: "calm", rank: 1 }, { node: "swarm", rank: 1 }] },
];
const problems = validateTree(TREE);
if (problems.length > 0) throw new Error(`the skill tree of the demo is broken: ${problems.join("; ")}`);

const FOLLOWED = "calm";
const GROUND = 112;
const LEVEL_TICKS = 50; // a jar of honey fills: the demo's own pace
const MAX_LEVEL = TREE.reduce((sum, n) => sum + n.cost * n.maxRank, 0); // enough points for the whole tree, no more
const NODE = 22;
/** Where each node sits in the tree, its centre; "reset" is the button that gives everything back. */
const AT: Record<string, { x: number; y: number }> = {
  queen: { x: 186, y: 34 },
  calm: { x: 156, y: 66 },
  swarm: { x: 216, y: 66 },
  smoke: { x: 156, y: 100 },
  veil: { x: 216, y: 100 },
  reset: { x: 126, y: 120 },
};
/** Where the frame goes from each node with each arrow. */
const MOVES: Record<string, Partial<Record<Button, string>>> = {
  smoke: { up: "calm", right: "veil", left: "reset", down: "reset" },
  veil: { up: "swarm", left: "smoke" },
  calm: { up: "queen", down: "smoke", right: "swarm" },
  swarm: { up: "queen", down: "veil", left: "calm" },
  queen: { down: "calm", left: "calm", right: "swarm" },
  reset: { right: "smoke", up: "smoke" },
};

const ICON: Record<string, Pixels> = {
  smoke: make(`
...e..
..mm..
.kkkk.
tkmmk.
tkmek.
tkmmk.
.kkkk.
`)[0],
  veil: make(`
..yyyy..
.yyyyyy.
yyyyyyyy
.mememe.
.emememe
.mememe.
`)[0],
  calm: make(`
.....kkkk
.......k.
......k..
.ss..kkkk
kykyk....
ykykwk...
kykyk....
`)[0],
  swarm: make(`
....kyky.
...kykywk
....kyky.
..yyy....
.yoooy...
yyyyyyy..
ooooooo..
yyykyyy..
`)[0],
  queen: make(`
y..y..y
yy.y.yy
yyyyyyy
yrybyry
yyyyyyy
`)[0],
  reset: make(`
..kkk..
.k...k.
k.....k
k...kkk
.k...k.
..kk...
`)[0],
};
const CROWN = ICON.queen;

interface World {
  tree: State;
  cursor: string;
  tick: number;
  meter: number;
  /** A node that just refused, and the node that holds it back, for a moment. */
  no: { node: string; holder: string; left: number };
}

const fresh = (): World => ({ tree: initialState(DEFAULT_PARAMS, TREE), cursor: "smoke", tick: 0, meter: 0, no: { node: "", holder: "", left: 0 } });

/** The state of the followed skill in the blueprint's diagram. */
function stateOf(tree: State): "locked" | "open" | "owned" {
  if (rankOf(tree, FOLLOWED) > 0) return "owned";
  return requirementsMet(TREE.find((n) => n.id === FOLLOWED)!, tree.ranks) ? "open" : "locked";
}

/** The skill a refund would leave without its need, to show why the refund was refused. */
function holder(tree: State, id: string): string {
  const after = { ...tree.ranks, [id]: rankOf(tree, id) - 1 };
  return TREE.find((n) => rankOf({ ranks: after }, n.id) > 0 && !requirementsMet(n, after))?.id ?? "";
}

/** The poster: [the node to walk the frame to, the button to press there, at this tick]. A point comes every 50 ticks. */
const PLAN: [string, Button, number][] = [
  ["smoke", "a", 50], // one rank of smoke
  ["smoke", "a", 100], // two ranks: calming opens
  ["calm", "a", 200], // calming bought with 2 points, the bees settle
  ["smoke", "b", 240], // give smoke back? refused: calming needs rank 2
  ["smoke", "a", 262], // a third rank
  ["smoke", "b", 300], // that spare rank can go back
  ["calm", "b", 340], // calming back: open again
  ["smoke", "b", 380], // smoke down to 1: calming locks
  ["smoke", "a", 410], // and up to 2 again
  ["calm", "a", 445],
  ["reset", "a", 530], // everything back
  ["veil", "a", 600],
];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper works at her hive beside a tree of five skill pictures: a smoker and a veil at the roots, a sleeping bee and a caught swarm above them, a crown at the top. Points from filled honey jars buy ranks; when she has calming, the buzzing bees settle on the hive. A refund that would cut a branch flashes red, and a reset gives every point back.",
      de: "Eine Imkerin als Pixel Art arbeitet an ihrem Bienenstock neben einem Baum aus fünf Fähigkeitsbildern: Smoker und Schleier an den Wurzeln, eine schlafende Biene und ein gefangener Schwarm darüber, eine Krone an der Spitze. Punkte aus vollen Honiggläsern kaufen Ränge; sobald sie Beruhigen kann, setzen sich die summenden Bienen auf den Stock. Eine Rückgabe, die einen Ast abschneiden würde, blinkt rot, und ein Neuanfang gibt alle Punkte zurück.",
    },
    caption: {
      en: "Every full jar is a level and brings 1 point. Calming the bees needs rank 2 of smoke, catching swarms needs smoke and the veil, the crown needs calming and swarms. A rank can go back only if every skill that stays still has what it needs. The diagram follows the ringed skill, calming.",
      de: "Jedes volle Glas ist eine Stufe und bringt 1 Punkt. Bienen beruhigen braucht Rang 2 beim Rauch, Schwärme fangen braucht Rauch und Schleier, die Krone braucht Beruhigen und Schwärme. Ein Rang kann nur zurück, wenn jede Fähigkeit, die bleibt, noch hat, was sie braucht. Das Diagramm folgt der Fähigkeit mit dem Ring, dem Beruhigen.",
    },
    try: {
      en: "Buy smoke twice and calming, then try to give smoke back: it is refused, and the line to calming flashes red. Buy a third rank of smoke and that one can go back. Give calming back first and smoke can follow. The reset in the corner returns every point.",
      de: "Kauf Rauch zweimal und dann Beruhigen, und versuch, Rauch zurückzugeben: Es wird abgelehnt, und die Linie zum Beruhigen blinkt rot. Kauf einen dritten Rang Rauch, und der kann zurück. Gib zuerst Beruhigen zurück, dann kann Rauch folgen. Der Neuanfang in der Ecke gibt alle Punkte zurück.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "move the frame", de: "Rahmen bewegen" },
    { buttons: ["a"], en: "buy a rank, reset", de: "Rang kaufen, zurücksetzen" },
    { buttons: ["b"], en: "give a rank back", de: "Rang zurückgeben" },
  ],
  posterTicks: 660,

  start: fresh,

  step(w, input) {
    const tick = w.tick + 1;
    let { tree, cursor, meter } = w;
    let no = { ...w.no, left: Math.max(0, w.no.left - 1) };
    for (const b of ["left", "right", "up", "down"] as const) if (input.pressed[b]) cursor = MOVES[cursor][b] ?? cursor;

    if (input.pressed.a) {
      if (cursor === "reset") tree = reduce(tree, { type: "respec" }, DEFAULT_PARAMS);
      else if (canBuy(tree, cursor)) tree = reduce(tree, { type: "buy", node: cursor }, DEFAULT_PARAMS);
      else no = { node: cursor, holder: "", left: 40 };
    } else if (input.pressed.b && cursor !== "reset") {
      if (canRefund(tree, cursor)) tree = reduce(tree, { type: "refund", node: cursor }, DEFAULT_PARAMS);
      else no = { node: cursor, holder: rankOf(tree, cursor) > 0 ? holder(tree, cursor) : "", left: 40 };
    }

    if (tree !== w.tree) no = { node: "", holder: "", left: 0 };
    // her work: a jar fills, and a full jar is a level. Not on a tick that already changed the tree.
    meter = tree.level >= MAX_LEVEL ? meter : Math.min(LEVEL_TICKS, meter + 1);
    if (meter >= LEVEL_TICKS && tree === w.tree) {
      meter = 0;
      tree = reduce(tree, { type: "levelUp" }, DEFAULT_PARAMS);
    }
    return { tree, cursor, tick, meter, no };
  },

  draw(w, s) {
    const t = w.tree;
    const rank = (id: string) => rankOf(t, id);
    sky(s, "meadow", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("tree"), 2, GROUND - 18);

    // the meadow shows what she can do: a second hive from a caught swarm, a crown, calm or busy bees
    draw(s, sprite("hive"), 70, GROUND - 10);
    if (rank("swarm") > 0) draw(s, sprite("hive"), 88, GROUND - 10);
    if (rank("queen") > 0) draw(s, CROWN, 74, GROUND - 17);
    const calm = rank("calm");
    for (let b = 0; b < 4; b++) {
      if (calm >= 1 && b < 2 + calm) {
        draw(s, sprite("bee", calm >= 2 ? 0 : Math.floor(w.tick / 12)), 68 + b * 5, GROUND - 13 - (b % 2), { flip: b % 2 === 0 });
        continue;
      }
      const hop = Math.floor(w.tick / 4);
      const a = hop * 0.45 + b * 1.6;
      draw(s, sprite("bee", hop + b), 74 + Math.cos(a) * 18, GROUND - 24 + Math.sin(a * 1.3) * 9, { flip: Math.sin(a) > 0 });
    }
    const veiled = rank("veil") > 0;
    keeper(s, 50, GROUND, { pose: "stand", facing: 1, arm: Math.floor(w.tick / 40) % 2 === 0 ? 1.7 : undefined, colors: veiled ? { o: "m" } : {} });
    if (veiled) for (let k = 0; k < rank("veil") + 1; k++) rect(s, 47 + k * 2, GROUND - 22, 1, 4, "e");
    // smoke from her smoker, more with every rank
    for (let k = 0; k < rank("smoke"); k++) {
      const u = ((w.tick + k * 13) % 40) / 40;
      draw(s, sprite("puff", u > 0.6 ? 1 : 0), 56 + u * 12, GROUND - 18 - u * 10 - k * 3);
    }
    // the jar that fills with her work: a full one is a level
    panel(s, 3, 3, 80, 13);
    draw(s, sprite("jar"), 5, 5);
    bar(s, 16, 6, 46, 7, w.meter / LEVEL_TICKS, "y");
    digits(s, t.level, 66, 7, "k");

    // the tree
    panel(s, 110, 3, W - 113, H - 6, "c");
    draw(s, sprite("star"), 114, 7);
    digits(s, t.points, 124, 8, "k");
    for (const n of TREE) {
      for (const r of n.requires) {
        const from = AT[r.node];
        const to = AT[n.id];
        const held = w.no.left > 0 && w.no.holder === n.id && w.no.node === r.node && Math.floor(w.tick / 6) % 2 === 0;
        const met = rank(r.node) >= r.rank;
        const ink: Ink = held ? "r" : met ? "o" : "m";
        line(s, from.x, from.y - NODE / 2, to.x, to.y + NODE / 2 + 4, ink);
        line(s, from.x + 1, from.y - NODE / 2, to.x + 1, to.y + NODE / 2 + 4, ink);
        if (r.rank > 1) {
          const mx = Math.round((from.x + to.x) / 2) + 4;
          const my = Math.round((from.y + to.y) / 2) + 2;
          digits(s, r.rank, mx, my, ink);
        }
      }
    }
    for (const n of TREE) {
      const { x, y } = AT[n.id];
      const owned = rank(n.id) > 0;
      const open = requirementsMet(n, t.ranks);
      const blink = w.no.left > 0 && Math.floor(w.tick / 6) % 2 === 0;
      // a refusal: the node itself turns pink, and the skill that holds it back is outlined red
      const refused = blink && w.no.node === n.id;
      const holds = blink && w.no.holder === n.id;
      const left = x - NODE / 2;
      const top = y - NODE / 2;
      rect(s, left, top, NODE, NODE, refused || holds ? "r" : owned ? "o" : open ? "k" : "m");
      rect(s, left + 1, top + 1, NODE - 2, NODE - 2, refused ? "p" : owned ? "y" : open ? "w" : "d");
      if (holds) rect(s, left + 1, top + 1, NODE - 2, 1, "r");
      const icon = ICON[n.id];
      draw(s, icon, x - Math.floor(icon.width / 2), y - 2 - Math.floor(icon.height / 2));
      if (!open) draw(s, sprite("lock"), left + NODE - 6, top - 2);
      pips(s, x - Math.floor((n.maxRank * 4 - 2) / 2), y + 7, n.maxRank, rank(n.id), "o", "d", 2);
      // its price in points, in the corner: green while it can be bought
      digits(s, n.cost, left + 2, top + 2, canBuy(t, n.id) ? "g" : "m");
      if (n.id === FOLLOWED) ring(s, x - 0.5, y - 0.5, 15, "v", true);
    }
    const r = AT.reset;
    rect(s, r.x - 8, r.y - 8, 16, 16, "k");
    rect(s, r.x - 7, r.y - 7, 14, 14, "a");
    draw(s, ICON.reset, r.x - 3, r.y - 3);
    const c = AT[w.cursor];
    const size = w.cursor === "reset" ? 16 : NODE;
    frame(s, c.x - size / 2 - 2, c.y - size / 2 - 2, size + 4, size + 4, "b");
    frame(s, c.x - size / 2 - 3, c.y - size / 2 - 3, size + 6, size + 6, "b");

  },

  state: (w) => stateOf(w.tree),

  autoplay(_tick, w) {
    const tick = w.tick;
    // walk the frame to the next step's node along the tree, and press its button on its tick
    const step = PLAN.find(([, , at]) => tick <= at);
    if (!step) return [];
    const [target, button, at] = step;
    if (w.cursor === target) return tick === at ? [button] : [];
    if (tick % 8 !== 0) return [];
    for (const b of ["up", "down", "left", "right"] as const) {
      const next = MOVES[w.cursor][b];
      if (next && route(next, target) < route(w.cursor, target)) return [b];
    }
    return [];
  },
};

/** Steps from one node to another over the frame's moves. */
function route(from: string, to: string): number {
  const seen = new Map([[from, 0]]);
  const queue = [from];
  while (queue.length > 0) {
    const here = queue.shift()!;
    if (here === to) return seen.get(here)!;
    for (const next of Object.values(MOVES[here])) {
      if (next && !seen.has(next)) {
        seen.set(next, seen.get(here)! + 1);
        queue.push(next);
      }
    }
  }
  return 99;
}
