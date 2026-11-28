/* A dialogue system, playable: a gatekeeper in front of a shut gate, and the blueprint's own example
   conversation ("The gate is shut." / ask why, show the key, or leave). Which answers are on offer,
   where an answer leads, that asking only works once and that the key answer needs the key are this
   blueprint's reference code with its EXAMPLE_GRAPH. The key under the bush, the gate that opens and the
   walk are the demo's own. Every line is a picture: a lock for the shut gate, wasps for the danger
   behind it, an arrow through the gate for "go through".

   Where to stand to talk again is shown, not guessed: while the gate is shut the beekeeper cannot walk
   past talking distance, so walking up to the gatekeeper ends on the right spot, and the gatekeeper's
   bubble with three dots gets a blue frame, the same frame the chosen answer has, wherever a press
   starts a conversation. */

import { type Demo } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { make, sprite } from "../../kit/sprites.ts";
import { type Stage, H, W, block, bubble, digits, draw, frame, panel, rect, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, EXAMPLE_GRAPH, type State, initialState, reduce, visibleChoices } from "./reference.ts";

const GROUND = 112;
const GATE = 166; // the gate's left post
const KEEPER = 150; // the gatekeeper
const STOP = KEEPER - 34; // as near as the beekeeper comes while the gate is shut: talking distance
const REACH = 42; // from this far before that spot on, the gatekeeper can be talked to
const BUSH = 18;
const START_X = 98;

/** Whether a press starts a conversation from here. */
const inReach = (x: number): boolean => x >= STOP - REACH && x <= STOP;

const THROUGH = make(`
.....g...
.....gg..
ggggggggg
ggggggggg
ggggggggg
.....gg..
.....g...
`)[0];
const AWAY = make(`
...n.....
..nn.....
.nnnnnnnn
nnnnnnnnn
.nnnnnnnn
..nn.....
...n.....
`)[0];

/** The picture for each line of the example conversation, by the line's text as the reference keeps it. */
function linePicture(s: Stage, text: string, cx: number, cy: number): void {
  const node = Object.values(EXAMPLE_GRAPH.nodes).find((n) => n.text === text);
  if (node === EXAMPLE_GRAPH.nodes.greet) draw(s, sprite("lock"), cx - 3, cy - 4);
  else if (node === EXAMPLE_GRAPH.nodes.reason) {
    // wasps, since the snow melted
    draw(s, sprite("wasp", 0), cx - 9, cy - 4);
    draw(s, sprite("drop"), cx + 3, cy - 3);
  } else draw(s, THROUGH, cx - 5, cy - 3);
}

function answerPicture(s: Stage, id: string, cx: number, cy: number): void {
  if (id === "ask") digits(s, "?", cx - 1, cy - 2, "b");
  else if (id === "key") draw(s, sprite("key"), cx - 4, cy - 2);
  else draw(s, AWAY, cx - 4, cy - 3);
}

interface World {
  talk: State;
  /** The conversation is on screen; when it has ended the beekeeper can walk. */
  talking: boolean;
  cursor: number;
  x: number;
  facing: number;
  walk: number;
  tick: number;
  hasKey: boolean;
  gateOpen: boolean;
  /** Ticks since the conversation or the frame last changed. */
  since: number;
  /** A new conversation began, or the demo started over, on this tick. */
  fresh: boolean;
}

const begin = (): World => ({ talk: initialState(DEFAULT_PARAMS, EXAMPLE_GRAPH), talking: true, cursor: 0, x: START_X, facing: 1, walk: 0, tick: 0, hasKey: false, gateOpen: false, since: 0, fresh: false });

/** Which state of the blueprint's diagram the conversation is in, from what the reference says is on offer. */
function stateOf(talk: State): string {
  if (talk.node === null) return "ended";
  const node = talk.graph.nodes[talk.node];
  if (!node.choices?.length) return "line";
  return visibleChoices(talk).length === 0 ? "stuck" : "choices";
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper talks to a gatekeeper in grey before a shut wooden gate. The gatekeeper's bubble shows a lock; answer bubbles over the beekeeper show a question mark and an arrow that walks away. After asking, wasps appear in her bubble and the question mark is gone. While the beekeeper fetches a key from under a bush, three dots wait in her bubble. Back with her, a key answer appears and the gate opens.",
      de: "Eine Imkerin als Pixel Art spricht mit einer Torwächterin in Grau vor einem geschlossenen Holztor. Die Blase der Wächterin zeigt ein Schloss; Antwortblasen über der Imkerin zeigen ein Fragezeichen und einen Pfeil, der weggeht. Nach der Frage zeigt ihre Blase Wespen, und das Fragezeichen ist weg. Während die Imkerin einen Schlüssel unter einem Busch holt, warten drei Punkte in der Blase. Zurück bei ihr erscheint eine Schlüssel-Antwort, und das Tor geht auf.",
    },
    caption: {
      en: "The blueprint's own example conversation, line by line. Asking why is offered once, then it is gone. The key answer is hidden until the game remembers that you have the key. Leaving is always on offer, so this conversation can never leave you with nothing to pick.",
      de: "Das eigene Beispielgespräch des Blueprints, Satz für Satz. Die Frage nach dem Warum gibt es einmal, dann ist sie weg. Die Schlüssel-Antwort bleibt verborgen, bis das Spiel sich merkt, dass du den Schlüssel hast. Gehen ist immer im Angebot, darum kann dich dieses Gespräch nie ohne Antwort stehen lassen.",
    },
    try: {
      en: "Talk without the key: only the question mark and the arrow are there. Ask, and on the way back to the lock the question mark is gone. Fetch the key from the bush on the left, walk back to the gatekeeper until her bubble gets a blue frame, and talk again: now the key is one of the answers, and it opens the gate.",
      de: "Sprich ohne Schlüssel: Nur das Fragezeichen und der Pfeil sind da. Frag, und zurück beim Schloss ist das Fragezeichen weg. Hol den Schlüssel aus dem Busch links, geh zurück zur Torwächterin, bis ihre Blase einen blauen Rahmen bekommt, und sprich noch einmal: Jetzt ist der Schlüssel eine der Antworten, und er öffnet das Tor.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk, choose", de: "gehen, wählen" },
    { buttons: ["a"], en: "talk, go on, answer", de: "reden, weiter, antworten" },
  ],
  posterTicks: 549,

  start: begin,

  step(w, input) {
    let { talk, talking, cursor, x, facing, walk, hasKey, gateOpen } = w;
    let since = w.since + 1;
    let fresh = false;
    if (talking) {
      const offered = visibleChoices(talk);
      if (offered.length > 0) {
        if (input.pressed.right) cursor = (cursor + 1) % offered.length;
        if (input.pressed.left) cursor = (cursor + offered.length - 1) % offered.length;
        if (input.pressed.right || input.pressed.left) since = 0;
      }
      if (input.pressed.a) {
        const before = talk;
        talk = offered.length > 0 ? reduce(talk, { type: "choose", choice: offered[Math.min(cursor, offered.length - 1)].id }, DEFAULT_PARAMS) : reduce(talk, { type: "next" }, DEFAULT_PARAMS);
        if (talk !== before) {
          // the gate opens when the conversation passes through "Then go through."
          if (talk.node === "open") gateOpen = true;
          cursor = 0;
          since = 0;
        }
      }
      if (talk.node === null) talking = false;
    } else {
      const move = (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
      const limit = gateOpen ? W + 20 : STOP;
      x = Math.max(8, Math.min(limit, x + move));
      if (move !== 0) facing = move;
      walk = stepPhase(walk, move);
      if (!hasKey && x <= BUSH + 8) hasKey = true;
      if (input.pressed.a && inReach(x) && !gateOpen) {
        // a new conversation: the game hands in what it remembers, the key among it
        const flags = [...new Set([...talk.flags, ...(hasKey ? ["has-key"] : [])])];
        talk = initialState(DEFAULT_PARAMS, EXAMPLE_GRAPH, flags);
        talking = true;
        cursor = 0;
        since = 0;
        facing = 1;
        fresh = true;
      }
      // through the gate and away: the demo starts over
      if (x >= W + 20) return { ...begin(), tick: w.tick + 1, fresh: true };
    }
    return { talk, talking, cursor, x, facing, walk, tick: w.tick + 1, hasKey, gateOpen, since, fresh };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 60);
    // behind the fence: the meadow with the hives the gate keeps
    draw(s, sprite("tree"), 222, GROUND - 18);
    draw(s, sprite("hive"), 192, GROUND - 10);
    draw(s, sprite("hive"), 208, GROUND - 10);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("bush"), BUSH - 6, GROUND - 5);
    if (!w.hasKey && Math.floor(w.tick / 20) % 3 === 0) rect(s, BUSH + 2, GROUND - 6, 1, 1, "w");
    // the fence and the gate
    for (let x = GATE - 2; x < W; x += 6) if (x < GATE || x > GATE + 20) rect(s, x, GROUND - 22, 3, 22, "t");
    rect(s, GATE - 4, GROUND - 17, W, 2, "t");
    rect(s, GATE, GROUND - 26, 3, 26, "h");
    rect(s, GATE + 21, GROUND - 26, 3, 26, "h");
    if (w.gateOpen) {
      rect(s, GATE + 3, GROUND - 22, 4, 22, "t");
    } else {
      rect(s, GATE + 3, GROUND - 22, 18, 22, "t");
      for (let y = GROUND - 20; y < GROUND; y += 5) rect(s, GATE + 3, y, 18, 1, "h");
      draw(s, sprite("lock"), GATE + 9, GROUND - 14);
    }

    keeper(s, KEEPER, GROUND, { pose: "stand", facing: w.x < KEEPER ? -1 : 1, colors: { c: "m", y: "n", o: "k", b: "n", u: "n", d: "m" } });
    keeper(s, w.x, GROUND, { phase: w.walk, facing: w.talking ? 1 : w.facing, pose: w.talking ? "stand" : "walk" });

    if (w.talking && w.talk.node !== null) {
      const node = w.talk.graph.nodes[w.talk.node];
      bubble(s, KEEPER - 13, 58, 26, 20, KEEPER - 2);
      linePicture(s, node.text, KEEPER, 68);
      const offered = visibleChoices(w.talk);
      if (offered.length === 0 && Math.floor(w.tick / 15) % 2 === 0) {
        // a line without answers: the small triangle that says "go on"
        rect(s, KEEPER + 7, 73, 3, 1, "b");
        rect(s, KEEPER + 8, 74, 1, 1, "b");
      }
      // over the beekeeper, and never over the gatekeeper's bubble
      const wide = offered.length * 22 - 2;
      const left = Math.min(w.x - Math.floor(wide / 2), KEEPER - 18 - wide);
      offered.forEach((c, i) => {
        const bx = left + i * 22;
        bubble(s, bx, 52, 20, 18, w.x);
        answerPicture(s, c.id, bx + 10, 61);
        if (i === w.cursor) {
          frame(s, bx - 2, 50, 24, 22, "b");
          frame(s, bx - 1, 51, 22, 20, "b");
        }
      });
    }

    if (!w.talking && !w.gateOpen) {
      // she can be talked to again: three dots in her bubble, and a blue frame around it, like the one
      // around a chosen answer, as soon as a press would start the conversation
      const near = inReach(w.x);
      bubble(s, KEEPER - 10, 62, 20, 14, KEEPER - 2);
      for (let i = 0; i < 3; i++) rect(s, KEEPER - 6 + i * 5, near && Math.floor(w.tick / 12) % 3 === i ? 67 : 68, 2, 2, near ? "b" : "m");
      if (near) {
        frame(s, KEEPER - 12, 60, 24, 18, "b");
        frame(s, KEEPER - 11, 61, 22, 16, "b");
      }
    }

    // the lines of this conversation so far, oldest first
    panel(s, 3, 3, 182, 18);
    w.talk.history.slice(-8).forEach((text, i) => {
      slot(s, 6 + i * 22, 5, 21);
      linePicture(s, text, 16 + i * 22, 15);
    });
    // what the game remembers: the key, and that you asked
    panel(s, 190, 3, 47, 18);
    slot(s, 193, 5, 14);
    if (w.hasKey) draw(s, sprite("key"), 196, 10);
    slot(s, 210, 5, 14);
    if (w.talk.flags.includes("asked")) digits(s, "?", 216, 10, "b");
  },

  state: (w) => stateOf(w.talk),
  restarted: (w) => w.fresh,

  autoplay(_tick, w) {
    const offered = visibleChoices(w.talk);
    const read = w.since >= 44; // give every line and every set of answers time to be seen
    if (w.talking) {
      if (offered.length === 0) return read && w.since === 44 ? ["a"] : [];
      // with the key, show it; without, ask once and then leave
      const want = Math.max(0, offered.findIndex((c) => c.id === (w.hasKey ? "key" : offered.some((o) => o.id === "ask") ? "ask" : "leave")));
      if (w.cursor !== want) return w.since === 16 ? ["right"] : [];
      return w.since === 44 ? ["a"] : [];
    }
    if (!w.hasKey) return ["left"];
    if (!w.gateOpen) {
      if (w.x !== START_X) return [w.x < START_X ? "right" : "left"];
      return w.tick % 2 === 0 ? ["a"] : [];
    }
    return ["right"];
  },
};
