/* Multiple endings, playable: a walk home across a meadow. On the way are beetles on their backs to help
   (kind), wasp nests to drive off (bold), a bush with something hidden in it, and a bridge that is the
   point of no return. Which ending fits the tallies, in which order the endings are checked, that the
   ending is fixed at the bridge, that dying overrides it and that the endings seen survive a new game
   are this blueprint's reference code. The meadow, the beetles, the nests and the amounts are the
   demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { recolor, sprite, turned } from "../../kit/sprites.ts";
import { type Pixels, H, W, bar, block, digits, draw, frame, panel, rect, sky, slot, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, ENDINGS, type Ending, type State, decide, highLine, initialState, phase, reduce, restart } from "./reference.ts";

const GROUND = 112;
const START_X = 16;
const DEED = 3; // what one deed adds to a tally: the demo's own
const BRIDGE_FROM = 158;
const BRIDGE_TO = 186;
const HOME = 228;
const ENDED_TICKS = 96;

/** The things on the way: kind deeds, bold deeds, the hidden flower, and the big nest past the bridge. */
const BEETLES = [22, 96];
const NESTS = [64, 124];
const BUSH = 146;
const BIG_NEST = 204;

const GREY = Object.fromEntries((Object.keys(PALETTE) as Ink[]).map((ink) => [ink, ink === "k" ? "n" : ink === "w" ? "e" : "m"])) as Record<Ink, Ink>;
function endingPicture(e: Ending): Pixels {
  if (e === "true") return sprite("star");
  if (e === "kind") return sprite("heart");
  if (e === "bold") return sprite("sword");
  if (e === "quiet") return sprite("hive");
  return sprite("heart", 1);
}

interface World {
  story: State;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  /** Which beetles were helped and which nests driven off, by index. */
  helped: boolean[];
  shooed: boolean[];
  /** A deed that counted nothing, and how long that still shows. */
  shrug: number;
  /** What the last deed added, and how long it still shows. */
  pop: { text: string; ink: Ink; left: number };
  endedFor: number;
  /** New games played so far: the autoplay picks a different way home each time. */
  round: number;
  fresh: boolean;
}

const fresh = (story: State, round: number): World => ({ story, x: START_X, facing: 1, walk: 0, tick: 0, helped: [false, false], shooed: [false, false], shrug: 0, pop: { text: "", ink: "k", left: 0 }, endedFor: 0, round, fresh: false });
const near = (x: number, at: number) => Math.abs(x - at) <= 6;

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks home across a meadow. She turns over beetles that lie on their backs and drives off wasp nests, and two bars at the top fill up, one with a heart, one with a sword. A slot in the corner shows the ending that fits right now: a house, then a heart, then a star once she finds a flower in a bush. On the bridge a lock closes over it, and at home the star comes up big.",
      de: "Eine Imkerin als Pixel Art geht über eine Wiese nach Hause. Sie dreht Käfer um, die auf dem Rücken liegen, und vertreibt Wespennester, und oben füllen sich zwei Balken, einer mit Herz, einer mit Schwert. Ein Fach in der Ecke zeigt das Ende, das gerade passt: einen Stock, dann ein Herz, dann einen Stern, sobald sie eine Blume im Busch findet. Auf der Brücke schließt sich ein Schloss darüber, und zu Hause erscheint der Stern groß.",
    },
    caption: {
      en: "Endings are checked from the top and the first that fits wins: the star needs the flower and both bars at 6, the heart needs kindness at 6 and at least as much as boldness, the sword boldness at 6, and staying home always fits. At the bridge the ending is fixed; only a fall can still change it.",
      de: "Die Enden werden von oben geprüft, und das erste, das passt, gewinnt: Der Stern braucht die Blume und beide Balken auf 6, das Herz Güte auf 6 und mindestens so viel wie Mut, das Schwert Mut auf 6, und Daheimbleiben passt immer. An der Brücke steht das Ende fest; nur ein Sturz kann es noch ändern.",
    },
    try: {
      en: "Fill both bars to 6 without the flower: the slot shows the heart, because a tie goes to kindness. Cross the bridge, then help the beetle behind it: the bars do not move. Drive off the big nest past the bridge and see the stings end your walk with the grey heart, locked ending or not.",
      de: "Füll beide Balken auf 6 ohne die Blume: Das Fach zeigt das Herz, denn Gleichstand geht an die Güte. Geh über die Brücke und hilf dann dem Käfer dahinter: Die Balken bewegen sich nicht. Vertreib das große Nest hinter der Brücke und sieh, wie die Stiche deinen Weg mit dem grauen Herz beenden, festes Ende oder nicht.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "help a beetle", de: "Käfer helfen" },
    { buttons: ["b"], en: "drive off a nest", de: "Nest vertreiben" },
    { buttons: ["down"], en: "search the bush", de: "Busch durchsuchen" },
  ],
  posterTicks: 336,

  start: () => fresh(initialState(DEFAULT_PARAMS), 0),

  step(w, input) {
    let { story, x, facing, walk, helped, shooed } = w;
    let pop = { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    let shrug = Math.max(0, w.shrug - 1);
    if (story.finished) {
      // the ending shows for a while, then a new game begins that remembers the endings seen
      if (w.endedFor >= ENDED_TICKS) return { ...fresh(restart(story, DEFAULT_PARAMS), w.round + 1), tick: w.tick + 1, fresh: true };
      return { ...w, tick: w.tick + 1, endedFor: w.endedFor + 1, pop, shrug, fresh: false };
    }
    const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    x = Math.max(6, Math.min(HOME, x + move));
    if (move !== 0) facing = move;
    walk = stepPhase(walk, move);

    const deed = (tally: "mercy" | "boldness") => {
      const before = story[tally];
      story = reduce(story, { type: "add", tally, amount: DEED }, DEFAULT_PARAMS);
      if (story.outcome === "ignored") shrug = 30;
      else pop = { text: `+${story[tally] - before}`, ink: tally === "mercy" ? "r" : "b", left: 36 };
    };
    if (input.pressed.a) {
      const i = BEETLES.findIndex((b, n) => near(x, b) && !helped[n]);
      if (i >= 0) {
        helped = helped.map((h, n) => h || n === i);
        deed("mercy");
      } else if (near(x, BIG_NEST - 10)) deed("mercy"); // the beetle past the bridge
    }
    if (input.pressed.b) {
      const i = NESTS.findIndex((b, n) => near(x, b) && !shooed[n]);
      if (i >= 0) {
        shooed = shooed.map((h, n) => h || n === i);
        deed("boldness");
      } else if (near(x, BIG_NEST + 8)) {
        // the big nest: a fight after the point of no return counts nothing, and the swarm is too much
        deed("boldness");
        story = reduce(story, { type: "die" }, DEFAULT_PARAMS);
      }
    }
    if (input.pressed.down && near(x, BUSH)) story = reduce(story, { type: "flag", name: "found-secret" }, DEFAULT_PARAMS);
    // the bridge is the point of no return; home is the end of the story
    if (!story.locked && x >= BRIDGE_FROM + 6) story = reduce(story, { type: "lockIn" }, DEFAULT_PARAMS);
    if (x >= HOME) story = reduce(story, { type: "finish" }, DEFAULT_PARAMS);
    return { story, x, facing, walk, tick: w.tick + 1, helped, shooed, shrug, pop, endedFor: 0, round: w.round, fresh: false };
  },

  draw(w, s) {
    const st = w.story;
    sky(s, "meadow", w.tick / 60);
    block(s, 0, GROUND, BRIDGE_FROM, H - GROUND, "grass");
    block(s, BRIDGE_TO, GROUND, W - BRIDGE_TO, H - GROUND, "grass");
    water(s, BRIDGE_FROM, GROUND + 6, BRIDGE_TO - BRIDGE_FROM, H - GROUND - 6, w.tick);
    rect(s, BRIDGE_FROM - 2, GROUND, BRIDGE_TO - BRIDGE_FROM + 4, 3, "t");
    rect(s, BRIDGE_FROM - 2, GROUND - 8, 2, 8, "h");
    rect(s, BRIDGE_TO, GROUND - 8, 2, 8, "h");
    rect(s, BRIDGE_FROM - 2, GROUND - 8, BRIDGE_TO - BRIDGE_FROM + 4, 1, "h");
    draw(s, sprite("hive"), HOME - 6, GROUND - 10);
    // the nests hang from small trees; the beetles lie on their backs until helped
    for (const [n, nx] of NESTS.entries()) {
      draw(s, sprite("tree"), nx - 2, GROUND - 18);
      if (!w.shooed[n]) {
        rect(s, nx + 4, GROUND - 12, 6, 7, "d");
        rect(s, nx + 5, GROUND - 11, 4, 5, "m");
        draw(s, sprite("wasp", Math.floor(w.tick / 4) + n), nx + 6 + Math.sin(w.tick / 9 + n) * 6, GROUND - 22);
      }
    }
    for (const [n, bx] of BEETLES.entries()) {
      // on its back, legs in the air
      if (!w.helped[n]) draw(s, turned(sprite("beetle", Math.floor(w.tick / 10)), 2), bx - 6, GROUND - 8, { flip: n % 2 === 1 });
    }
    // the beetle behind the bridge, on its back for good, and the big nest
    draw(s, turned(sprite("beetle", Math.floor(w.tick / 10)), 2), BIG_NEST - 16, GROUND - 8);
    rect(s, BIG_NEST + 4, GROUND - 30, 2, 30, "h");
    rect(s, BIG_NEST + 6, GROUND - 26, 10, 12, "d");
    rect(s, BIG_NEST + 7, GROUND - 25, 8, 10, "m");
    for (let i = 0; i < 3; i++) draw(s, sprite("wasp", Math.floor(w.tick / 4) + i), BIG_NEST + 6 + Math.sin(w.tick / 7 + i * 2) * 10, GROUND - 40 + i * 5);
    draw(s, sprite("bush"), BUSH - 6, GROUND - 5);
    if (st.flags.includes("found-secret")) draw(s, sprite("flower"), BUSH - 2, GROUND - 12);

    const down = st.finished && st.ending === "fallen";
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: down ? "crouch" : "walk", colors: down ? { c: "d", s: "e", b: "n", u: "n" } : undefined });
    if (w.pop.left > 0) digits(s, w.pop.text, w.x - 3, GROUND - 32 - Math.floor((36 - w.pop.left) / 6), w.pop.ink);
    if (w.shrug > 0) digits(s, "0", w.x - 1, GROUND - 34, "m");

    // the two tallies, the line where they count as high, and the mark
    panel(s, 3, 3, 104, 26);
    const high = highLine(DEFAULT_PARAMS);
    const rows: [Pixels, number, Ink][] = [[sprite("heart"), st.mercy, "r"], [sprite("sword"), st.boldness, "b"]];
    rows.forEach(([icon, value, ink], i) => {
      const y = 6 + i * 11;
      draw(s, i === 0 ? icon : icon, 6, i === 0 ? y + 1 : y - 2);
      bar(s, 16, y + 1, 62, 7, value / DEFAULT_PARAMS.tallyCap, st.locked ? "m" : ink);
      rect(s, 16 + 1 + Math.round(60 * (high / DEFAULT_PARAMS.tallyCap)), y - 1, 1, 11, "k");
      digits(s, value, 84, y + 2, "k");
    });
    slot(s, 92, 9, 13);
    if (st.flags.includes("found-secret")) draw(s, sprite("flower"), 96, 12);

    // the ending that fits now (pale), fixed with a lock at the bridge
    panel(s, 112, 3, 28, 26);
    const now = st.ending ?? decide(st, DEFAULT_PARAMS);
    const pic = endingPicture(now);
    draw(s, st.locked ? pic : recolor(pic, GREY), 126 - Math.floor(pic.width / 2), 16 - Math.floor(pic.height / 2));
    if (st.locked) draw(s, sprite("lock"), 131, 4);
    // the endings seen in all games so far, in the story's own order
    panel(s, 144, 3, 93, 18);
    ENDINGS.forEach((e, i) => {
      slot(s, 147 + i * 18, 5, 15);
      if (st.seen.includes(e)) {
        const p = endingPicture(e);
        draw(s, p, 155 + i * 18 - Math.floor(p.width / 2), 13 - Math.floor(p.height / 2));
      }
    });

    if (st.finished && st.ending) {
      const p = endingPicture(st.ending);
      panel(s, 92, 46, 56, 36, "w");
      for (let i = 0; i < 3; i++) draw(s, p, 104 + i * 12 - Math.floor(p.width / 2) + 4, 60 - Math.floor(p.height / 2) + (i === 1 ? -3 : 3));
      frame(s, 94, 48, 52, 32, st.ending === "fallen" ? "m" : "y");
    }
  },

  state: (w) => phase(w.story),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    // each new game takes another way home: everything; only kindness; only boldness; nothing; a fight past the bridge
    const plan = w.round % 5;
    const st = w.story;
    if (st.finished) return [];
    const helpBeetles = plan === 0 || plan === 1;
    const shooNests = plan === 0 || plan === 2;
    const beetle = BEETLES.findIndex((b, n) => near(w.x, b) && !w.helped[n]);
    if (helpBeetles && beetle >= 0 && Math.abs(w.x - BEETLES[beetle]) < 1) return w.tick % 12 === 0 ? ["a"] : [];
    const nest = NESTS.findIndex((b, n) => near(w.x, b) && !w.shooed[n]);
    if (shooNests && nest >= 0 && Math.abs(w.x - NESTS[nest]) < 1) return w.tick % 12 === 0 ? ["b"] : [];
    if (plan === 0 && !st.flags.includes("found-secret") && Math.abs(w.x - BUSH) < 1) return w.tick % 12 === 0 ? ["down"] : [];
    if (plan === 4 && Math.abs(w.x - (BIG_NEST + 8)) < 1) return w.tick % 12 === 0 ? ["b"] : [];
    return ["right"];
  },
};
