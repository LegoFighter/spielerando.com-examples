/* Timed dialogue choices, playable: a neighbour at the market stall asks two questions in pictures, and
   the answers wait over the beekeeper's head while a clock runs. How much time a question gets, when
   the clock starts, when it counts as running low, that a pause stops it and what is taken when it runs
   out are this blueprint's reference code. The questions, the stall and the pictures are the demo's own.
   Each tick the player's press goes to the reference before the clock does, so a press on the last
   frame wins. */

import { type Button, type Demo, TICK } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, bar, block, bubble, digits, digitsWidth, dither, draw, frame, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, reduce } from "./reference.ts";

const GROUND = 112;
const ME = 52;
const HER = 186;
const PER_PICTURE = 6; // ticks the neighbour takes to "say" one picture of her line: the demo's own

const HOURGLASS = make(`
kkkkk
kyyyk
.kyk.
..k..
.kyk.
kyyyk
kkkkk
`)[0];

/** "No, thanks": walking away. */
const AWAY = make(`
...n.....
..nn.....
.nnnnnnnn
nnnnnnnnn
.nnnnnnnn
..nn.....
...n.....
`)[0];

/** A question: the pictures of the line, the answers, and the answer taken if time runs out (or none). */
interface Question {
  line: string[];
  answers: string[];
  fallback?: number;
}

/** Every picture a player reads counts as a word, the line's and the answers'. */
const QUESTIONS: Question[] = [
  // "Honey?" with three answers: buy it, a hug, no thanks; waiting means no thanks
  { line: ["jar"], answers: ["coin", "heart", "away"], fallback: 2 },
  // a long story: wasps at her hive, the bees cry, the flowers wilt; chase them, smoke them out, or walk away.
  // Nothing is taken for you here
  { line: ["wasp", "wasp", "hive", "bee", "drop", "bee", "drop", "flower", "drop"], answers: ["sword", "torch", "away"] },
];
const words = (q: Question) => q.line.length + q.answers.length;

function picture(s: Stage, name: string, cx: number, cy: number): void {
  const p = name === "away" ? AWAY : sprite(name);
  draw(s, p, cx - Math.floor(p.width / 2), cy - Math.floor(p.height / 2));
}

interface World {
  talk: State;
  /** The question being asked, or the next one while nobody asks. */
  question: number;
  cursor: number;
  tick: number;
  /** Ticks since the line began (pictures appear one by one) or since the answer was taken. */
  since: number;
}

const SCRIPT: [number, Button][] = [
  [150, "right"], [200, "left"], [262, "right"], // she cannot make up her mind, and the clock runs out
  [540, "b"], [600, "b"], [624, "right"], [641, "a"], // the long question: a pause, then an answer
];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a market stall facing a neighbour in a green jacket. The neighbour asks a question in pictures in a speech bubble, and three answer bubbles appear over the beekeeper while a bar at the top runs down and turns red near the end. The first time it runs out and the answer marked with an hourglass is taken; the second time the game is paused, the bar stands still, and then she answers.",
      de: "Eine Imkerin als Pixel Art steht an einem Marktstand einer Nachbarin in grüner Jacke gegenüber. Die Nachbarin stellt in einer Sprechblase eine Frage in Bildern, und über der Imkerin erscheinen drei Antwortblasen, während oben ein Balken abläuft und gegen Ende rot wird. Beim ersten Mal läuft er ab und die Antwort mit der Sanduhr wird genommen; beim zweiten Mal ist das Spiel pausiert, der Balken steht still, und dann antwortet sie.",
    },
    caption: {
      en: "The clock starts only when the answers are up. A question gets 4 seconds plus a quarter of a second for every picture to read: 5 seconds for the short one, 7 for the long one. The last quarter of the time is red. Run out and the hourglass answer is taken, or silence if there is none.",
      de: "Die Uhr startet erst, wenn die Antworten da sind. Eine Frage bekommt 4 Sekunden plus eine Viertelsekunde für jedes Bild, das zu lesen ist: 5 Sekunden für die kurze, 7 für die lange. Das letzte Viertel der Zeit ist rot. Läuft sie ab, wird die Antwort mit der Sanduhr genommen, oder Schweigen, wenn es keine gibt.",
    },
    try: {
      en: "Watch the bar while the neighbour is still talking: it stays full. Pause in the middle of the clock and wait: the number does not move, and the answers cannot be picked. Let the long question run out: no answer is marked, so the beekeeper says nothing.",
      de: "Schau auf den Balken, während die Nachbarin noch spricht: Er bleibt voll. Pausier mitten in der Zeit und warte: Die Zahl bewegt sich nicht, und die Antworten lassen sich nicht wählen. Lass die lange Frage ablaufen: Keine Antwort ist markiert, also sagt die Imkerin nichts.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "choose an answer", de: "Antwort wählen" },
    { buttons: ["a"], en: "answer", de: "antworten" },
    { buttons: ["b"], en: "pause the game", de: "Spiel pausieren" },
  ],
  posterTicks: 702,

  start: () => ({ talk: initialState(DEFAULT_PARAMS), question: 0, cursor: 0, tick: 0, since: 0 }),

  step(w, input) {
    let { talk, question, cursor } = w;
    let since = w.since + 1;
    const q = QUESTIONS[question];
    const status = talk.status;
    if (status === "idle" && since >= 40) {
      talk = reduce(talk, { type: "show", words: words(q), choices: q.answers.length, defaultIndex: q.fallback }, DEFAULT_PARAMS);
      cursor = 0;
      since = 0;
    } else if (status === "reading" && since >= q.line.length * PER_PICTURE + 24) {
      // every picture of the line is up: the answers appear, and only now does the clock start
      talk = reduce(talk, { type: "shown" }, DEFAULT_PARAMS);
    } else if (status === "open") {
      if (input.pressed.b) talk = reduce(talk, { type: talk.paused ? "resume" : "pause" }, DEFAULT_PARAMS);
      if (!talk.paused) {
        if (input.pressed.right) cursor = (cursor + 1) % q.answers.length;
        if (input.pressed.left) cursor = (cursor + q.answers.length - 1) % q.answers.length;
      }
      // the press first, then the clock: a press on the last frame wins. A pause key and an answer on
      // the same tick: the pause key, so that the answer never comes from a paused game.
      if (input.pressed.a && !input.pressed.b) talk = reduce(talk, { type: "pick", index: cursor }, DEFAULT_PARAMS);
      talk = reduce(talk, { type: "tick", dt: TICK }, DEFAULT_PARAMS);
      if (talk.status !== "open") since = 0;
    } else if ((status === "chosen" || status === "timedout") && since >= 60) {
      // the next question, or the end of the talk after the last one
      question = (question + 1) % QUESTIONS.length;
      const next = QUESTIONS[question];
      talk = question === 0 ? reduce(talk, { type: "close" }, DEFAULT_PARAMS) : reduce(talk, { type: "show", words: words(next), choices: next.answers.length, defaultIndex: next.fallback }, DEFAULT_PARAMS);
      cursor = 0;
      since = 0;
    }
    return { talk, question, cursor, tick: w.tick + 1, since };
  },

  draw(w, s) {
    sky(s, "day", w.tick / 50);
    // the stall: a counter with jars, an awning in stripes
    block(s, 0, GROUND, W, H - GROUND, "sand");
    for (let i = 0; i < 9; i++) rect(s, 150 + i * 9, 60, 9, 6, i % 2 === 0 ? "r" : "c");
    rect(s, 152, 66, 2, GROUND - 66, "h");
    rect(s, 228, 66, 2, GROUND - 66, "h");
    rect(s, 196, GROUND - 18, 34, 18, "t");
    rect(s, 196, GROUND - 18, 34, 2, "h");
    for (let i = 0; i < 3; i++) draw(s, sprite("jar"), 199 + i * 10, GROUND - 27);
    const q = QUESTIONS[w.question];
    const now = phase(w.talk);
    const talking = w.talk.status !== "idle";

    keeper(s, ME, GROUND, { pose: "stand", facing: 1 });
    keeper(s, HER, GROUND, { pose: "stand", facing: -1, colors: { c: "l", b: "g", u: "g", d: "l" }, arm: w.talk.status === "reading" ? 2 + Math.sin(w.tick / 4) * 0.3 : undefined });

    // her line: the pictures come one by one while she speaks
    if (talking) {
      const shownCount = w.talk.status === "reading" ? Math.min(q.line.length, Math.floor(w.since / PER_PICTURE) + 1) : q.line.length;
      const widths = q.line.map((name) => sprite(name).width + 2);
      const bw = widths.reduce((a, b) => a + b, 0) + 14;
      const bx = Math.min(W - bw - 3, HER - 20);
      bubble(s, bx, 44, bw, 20, HER - 4);
      let px = bx + 4;
      for (let i = 0; i < shownCount; i++) {
        picture(s, q.line[i], px + Math.floor(widths[i] / 2), 54);
        px += widths[i];
      }
      digits(s, "?", bx + bw - 8, 52, "b");
    }

    // the answers over the beekeeper, while they can be picked
    if (w.talk.status === "open") {
      q.answers.forEach((name, i) => {
        const x = 10 + i * 30;
        bubble(s, x, 54, 24, 20, ME);
        picture(s, name, x + 12, 64);
        if (i === w.cursor) {
          frame(s, x - 2, 52, 28, 24, w.talk.paused ? "m" : "b");
          frame(s, x - 1, 53, 26, 22, w.talk.paused ? "m" : "b");
        }
        if (i === w.talk.defaultIndex) draw(s, HOURGLASS, x + 20, 50);
      });
    }
    // what she said, or her silence
    if ((w.talk.status === "chosen" || w.talk.status === "timedout") && w.since < 56) {
      bubble(s, ME - 12, 54, 24, 20, ME);
      if (w.talk.picked === null) digits(s, "...", ME - 5, 62, "m");
      else picture(s, q.answers[w.talk.picked], ME, 64);
      if (w.talk.pickedBy === "time") draw(s, HOURGLASS, ME + 14, 50);
    }

    // the clock: full and grey while she speaks, running once the answers are up, red when low
    panel(s, 3, 3, W - 6, 15);
    draw(s, HOURGLASS, 7, 7);
    const total = w.talk.total || 1;
    const share = w.talk.status === "idle" ? 0 : w.talk.remaining / total;
    const ink = w.talk.status === "reading" ? "m" : now === "urgent" || w.talk.status === "timedout" ? "r" : "b";
    bar(s, 16, 7, 190, 7, share, ink);
    // where the clock turns red
    rect(s, 16 + Math.round(188 * DEFAULT_PARAMS.warnFraction), 5, 1, 2, "r");
    rect(s, 16 + Math.round(188 * DEFAULT_PARAMS.warnFraction), 14, 1, 2, "r");
    if (talking) {
      const left = w.talk.remaining.toFixed(1);
      digits(s, left, W - 8 - digitsWidth(left), 8, ink === "m" ? "m" : "k");
    }

    if (now === "paused") {
      dither(s, 0, 20, W, H - 20, "k", true);
      panel(s, W / 2 - 13, 76, 26, 24, "c");
      rect(s, W / 2 - 6, 81, 4, 14, "k");
      rect(s, W / 2 + 2, 81, 4, 14, "k");
    }
  },

  state: (w) => phase(w.talk),

  autoplay(tick) {
    const t = tick % 702;
    const hit = SCRIPT.find(([at]) => t >= at && t < at + 4);
    return hit ? [hit[1]] : [];
  },
};
