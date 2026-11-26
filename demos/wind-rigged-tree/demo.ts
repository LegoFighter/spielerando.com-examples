/* The wind-rigged tree, playable: an apple tree on a meadow, grown by the blueprint's own code from a
   seed, and every branch and every leaf in the picture is where the reference's pose puts it this
   moment. The wind's strength is yours; the grass leans with the same wind, so you see a gust travel
   across the meadow and into the crown. The apples on the outer twigs, which drop when their twig
   swings far enough, and the beekeeper's basket are the demo's own. */

import { type Demo, between } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, dot, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Leaf, type Posed, type State, initialState, leafPositions, pose, step, windAt } from "./reference.ts";

const SCALE = 0.52; // pixels a unit of the tree: the default tree, about 200 units tall, fits the stage
/** The blueprint's own stiffness bends a twig of this tree by about 5 units in full wind, three pixels
    here; three times as loose shows the same movement, at the same pace, big enough to see. */
const P = { ...DEFAULT_PARAMS, stiffness: DEFAULT_PARAMS.stiffness * 3 };
const GROUND = 124;
const FOOT = 128; // the column of the trunk's foot
const SEEDS = [7, 12, 9, 21]; // a and b go through these
const LEAF_SHARE = 3; // one leaf in three is drawn: a pixel each, so the crown stays see-through
const FALL = 8; // units an apple's twig must swing from rest before the apple drops: the demo's own
const GROW = 70; // ticks a new tree takes to grow in, for the eye
const CLOCK_START = 40; // seconds

interface Apple {
  branch: number;
  /** Where its twig's tip is at rest, units from the foot. */
  restX: number;
  restY: number;
  /** On the twig, falling, or gone (caught or on the grass). */
  where: "on" | "falling" | "gone";
  x: number;
  y: number;
  vy: number;
}

interface World {
  tree: State;
  pick: number;
  /** The wind's strength, 0 to 1: it follows the buttons at once, and the tree still does not whip. */
  wind: number;
  x: number;
  facing: number;
  phase: number;
  apples: Apple[];
  caught: number;
  /** Ticks since the tree was planted. */
  grown: number;
  /** How far the clouds have drifted: faster in more wind. */
  clouds: number;
  tick: number;
}

/* the leaves that are drawn, chosen once for each seed */
const drawnLeaves = new Map<number, Leaf[]>();
function leavesOf(state: State, seed: number): Leaf[] {
  let leaves = drawnLeaves.get(seed);
  if (!leaves) {
    leaves = state.tree.leaves.filter((_, i) => i % LEAF_SHARE === 0);
    drawnLeaves.set(seed, leaves);
  }
  return leaves;
}

/** A tree from a seed, and apples on some of its outermost twigs, spread across the crown. */
function plant(pick: number): { tree: State; apples: Apple[] } {
  const seed = SEEDS[pick];
  // the tree's clock starts 40 seconds in, by one step of the reference: its slow gusts come about
  // every 16 seconds, and this way the first one arrives a few seconds after the start
  const tree = step(initialState({ ...P, seed }), { wind: 0, x: 0, y: 0 }, P, CLOCK_START);
  const rest = pose(tree.tree.branches, 0, 0, { sway: 0, gust: 0 }, 0, P);
  const parents = new Set(tree.tree.branches.map((b) => b.parent));
  const tips = tree.tree.branches
    .map((b, i) => ({ b, i, p: rest[i] }))
    .filter(({ b, i, p }) => !b.root && !parents.has(i) && b.depth >= 4 && p.tipY < -tree.tree.height * 0.35)
    .sort((a, b) => a.p.tipX - b.p.tipX);
  const apples: Apple[] = [];
  for (let k = 0; k < 7; k++) {
    const { i, p } = tips[Math.floor(((k + 0.5) / 7) * tips.length)];
    apples.push({ branch: i, restX: p.tipX, restY: p.tipY, where: "on", x: p.tipX, y: p.tipY, vy: 0 });
  }
  return { tree, apples };
}

function fresh(pick = 0, caught = 0, tick = 0, clouds = 0): World {
  return { ...plant(pick), pick, wind: 0.2, x: 60, facing: 1, phase: 0, caught, grown: tick === 0 ? GROW : 0, clouds, tick };
}

const BASKET = make(`
k......k
.kttttk.
.ktttht.
..kttk..
`)[0];

/* the wind, as three strokes */
const GUST = make(`
nnnn.....
....n....
nnnnnn...
......n..
nnnn..n..
`)[0];

const LEAF_INK = ["g", "l", "g", "g", "l", "g", "l"] as const;

type S = Parameters<Demo<World>["draw"]>[1];

/** A branch as a stroke as thick as its width, lit from the left, drawn only as far as the tree has grown. */
function limb(s: S, p: Posed, width: number, share: number, ink: "h" | "t"): void {
  const x0 = FOOT + p.x * SCALE;
  const y0 = GROUND + p.y * SCALE;
  const x1 = x0 + (p.tipX - p.x) * SCALE * share;
  const y1 = y0 + (p.tipY - p.y) * SCALE * share;
  const thick = Math.round(width * SCALE);
  if (thick <= 1) {
    line(s, x0, y0, x1, y1, ink);
    return;
  }
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const y = y0 + ((y1 - y0) * i) / steps;
    rect(s, x - thick / 2, y - thick / 2, thick, thick, ink);
    rect(s, x + thick / 2 - 1, y - thick / 2, 1, thick, "h");
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "An apple tree on a meadow, drawn as a thousand branches and thousands of single green pixels for leaves. The wind rises: a darker band runs through the grass, the crown leans and its outer twigs tremble while the trunk hardly moves, and an apple drops from a far-swinging twig into the beekeeper's basket. Then a new tree grows from the ground up.",
      de: "Ein Apfelbaum auf einer Wiese, gezeichnet als tausend Äste und tausende einzelne grüne Pixel als Blätter. Der Wind frischt auf: Ein dunklerer Streifen läuft durchs Gras, die Krone neigt sich, ihre äußeren Zweige zittern, während der Stamm sich kaum bewegt, und ein Apfel fällt von einem weit schwingenden Zweig in den Korb der Imkerin. Dann wächst ein neuer Baum vom Boden her.",
    },
    caption: {
      en: "Every branch and leaf is where the blueprint's code puts it in this frame: the wind bends each branch at its base, and what hangs on it follows. Stronger wind makes the sway wider, never quicker, so you can turn it from calm to full at once and nothing whips. The same seed always grows the same tree. The branches here bend three times as easily as the default, so the movement shows at this size.",
      de: "Jeder Ast und jedes Blatt steht dort, wo der Code des Blueprints es in diesem Bild hinsetzt: Der Wind biegt jeden Ast an seiner Basis, und was daran hängt, folgt. Stärkerer Wind macht das Schwanken weiter, nie schneller, also kannst du ihn auf einmal von still auf voll drehen, und nichts peitscht. Derselbe Seed lässt immer denselben Baum wachsen. Die Äste biegen sich hier dreimal so leicht wie voreingestellt, damit man die Bewegung in dieser Größe sieht.",
    },
    try: {
      en: "Turn the wind from nothing to full in one go: the crown leans further but keeps the same slow rhythm. In full wind watch a twig at the edge and then the trunk: the twig swings and trembles, the trunk barely moves, and the roots never do. Grow the next tree, then go back: the first one comes back branch for branch.",
      de: "Dreh den Wind auf einmal von null auf voll: Die Krone neigt sich weiter, behält aber denselben langsamen Takt. Sieh bei vollem Wind auf einen Zweig am Rand und dann auf den Stamm: Der Zweig schwingt und zittert, der Stamm bewegt sich kaum, und die Wurzeln nie. Lass den nächsten Baum wachsen und geh dann zurück: Der erste kommt Ast für Ast wieder.",
    },
  },
  controls: [
    { buttons: ["up", "down"], en: "more wind, less wind", de: "mehr Wind, weniger Wind" },
    { buttons: ["left", "right"], en: "walk with the basket", de: "mit dem Korb gehen" },
    { buttons: ["a"], en: "grow the next tree", de: "nächsten Baum wachsen" },
    { buttons: ["b"], en: "back to the last tree", de: "zurück zum letzten Baum" },
  ],
  posterTicks: 720,

  start: () => fresh(),

  step(w, input) {
    const tick = w.tick + 1;
    if (input.pressed.a) return fresh((w.pick + 1) % SEEDS.length, w.caught, tick, w.clouds);
    if (input.pressed.b) return fresh((w.pick + SEEDS.length - 1) % SEEDS.length, w.caught, tick, w.clouds);
    const wind = Math.max(0, Math.min(1, w.wind + (input.held.up ? 1 / 15 : 0) - (input.held.down ? 1 / 15 : 0)));
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(10, Math.min(W - 10, w.x + move));
    const tree = step(w.tree, { wind, x: 0, y: 0 }, P, 1 / 60);
    let caught = w.caught;
    const apples = w.apples.map((apple): Apple => {
      if (apple.where === "on") {
        const tip = tree.posed[apple.branch];
        const swing = Math.hypot(tip.tipX - apple.restX, tip.tipY - apple.restY);
        return { ...apple, x: tip.tipX, y: tip.tipY, where: swing > FALL && w.grown >= GROW ? "falling" : "on" };
      }
      if (apple.where === "falling") {
        const vy = apple.vy + 0.25;
        const y = apple.y + vy;
        const px = FOOT + apple.x * SCALE;
        const py = GROUND + y * SCALE;
        // into the basket at her hands, or onto the grass
        if (py >= GROUND - 14 && py < GROUND - 8 && Math.abs(px - x - 8 * w.facing) < 7) {
          caught++;
          return { ...apple, where: "gone", y };
        }
        return { ...apple, y, vy, where: py >= GROUND - 2 ? "gone" : "falling" };
      }
      return apple;
    });
    // when every apple is down, new ones ripen once the wind has dropped
    const ripe = apples.every((a) => a.where === "gone") && tick % 240 === 0 && wind < 0.5 ? plant(w.pick).apples : apples;
    return { ...w, tree, wind, x, facing: move !== 0 ? move : w.facing, phase: stepPhase(w.phase, move), apples: ripe, caught, grown: w.grown + 1, clouds: w.clouds + (0.3 + wind) / 12, tick };
  },

  draw(w, s) {
    const t = w.tree.t;
    sky(s, "meadow", w.clouds);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    // the grass leans with the same wind at its own place: a gust runs across the meadow
    for (let gx = 2; gx < W; gx += 3) {
      const wind = windAt((gx - FOOT) / SCALE, t, w.wind, P);
      const lean = Math.round((wind.sway * 0.8 + wind.gust * 1.4) * 2.2);
      const tall = 3 + ((gx * 7) % 3);
      line(s, gx, GROUND, gx + lean, GROUND - tall - (wind.gust > 0.3 ? 1 : 0), wind.gust > 0.3 ? "g" : "l");
    }

    const posed = w.tree.posed;
    const branches = w.tree.tree.branches;
    const growth = Math.min(1, w.grown / GROW) * (DEFAULT_PARAMS.maxDepth + 1.5);
    // roots and branches, thick ones first; a young tree shows only as far as it has grown
    for (let i = 0; i < branches.length; i++) {
      const b = branches[i];
      const share = Math.max(0, Math.min(1, growth - b.depth));
      if (share <= 0) continue;
      limb(s, posed[i], b.width, share, b.depth <= 1 ? "t" : "h");
    }
    // the leaves: one pixel each, where the reference puts them this moment
    const leaves = leavesOf(w.tree, SEEDS[w.pick]);
    const wind = windAt(0, t, w.wind, P);
    const spots = leafPositions(leaves, posed, wind, t);
    for (let k = 0; k < spots.length; k++) {
      const depth = branches[leaves[k].branch].depth;
      if (growth < depth + 1.2) continue;
      const ink = LEAF_INK[(k + depth) % LEAF_INK.length];
      dot(s, FOOT + spots[k].x * SCALE, GROUND + spots[k].y * SCALE, ink);
    }
    for (const apple of w.apples) {
      if (apple.where === "gone" || growth < DEFAULT_PARAMS.maxDepth + 1) continue;
      const ax = Math.round(FOOT + apple.x * SCALE);
      const ay = Math.round(GROUND + apple.y * SCALE);
      rect(s, ax - 1, ay, 3, 3, "r");
      dot(s, ax - 1, ay, "p");
      dot(s, ax, ay - 1, "t");
    }

    keeper(s, w.x, GROUND, { phase: w.phase, facing: w.facing, arm: 1.6 });
    draw(s, BASKET, Math.round(w.x + 8 * w.facing) - 4, GROUND - 14);

    // the wind's strength, and the apples in the basket
    panel(s, 3, 3, 58, 12);
    draw(s, GUST, 5, 5);
    bar(s, 14, 6, 44, 6, w.wind, "b");
    panel(s, W - 34, 3, 31, 12);
    rect(s, W - 30, 7, 4, 4, "r");
    dot(s, W - 29, 6, "t");
    digits(s, w.caught, W - 22, 7, "k");
  },

  autoplay(tick, w) {
    // calm, then the wind rises to full and the beekeeper follows a falling apple; the wind drops at
    // once; a new tree grows, and then the first one comes back
    const t = tick % 720;
    const keys: ("up" | "down" | "left" | "right" | "a" | "b")[] = [];
    if (between(t, 60, 100)) keys.push("up");
    if (between(t, 420, 460)) keys.push("down");
    if (t === 470) return ["a"];
    if (t === 630) return ["b"];
    const falling = w.apples.find((a) => a.where === "falling");
    const target = falling ? FOOT + falling.x * SCALE - 8 * w.facing : 60;
    if (Math.abs(target - w.x) > 2) keys.push(target > w.x ? "right" : "left");
    return keys;
  },
};
