/* Branching choices, playable: the blueprint's own example story (a crossroads, a forest with a key, a
   town, a well, a harbour, a gate that needs the key, and a pit with no way out), told in pictures. Each
   scene is a place, each choice a bubble with a picture of where it leads or what it does. Which choices
   are open, which are locked, what a choice sets, that the key can be taken once, and what going back
   restores are this blueprint's reference code with its STORY. The places and pictures are the demo's own. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { type Ink, PALETTE } from "../../kit/palette.ts";
import { make, recolor, sprite } from "../../kit/sprites.ts";
import { type Pixels, type Stage, H, W, block, bubble, digits, dither, draw, frame, keycap, panel, rect, sky, slot, water } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, STORY, type State, initialState, phase, reduce, shown } from "./reference.ts";

const GROUND = 112;
const ME = 56;
const ENDING_TICKS = 90; // how long an ending shows before the story starts over

const HOUSE = make(`
....k....
...kok...
..koook..
.koooook.
kkkkkkkkk
.kcccckk.
.kcskchk.
.kcccchk.
.kkkkkkk.
`)[0];
const TOWER = make(`
k.k.k.k.k
kmkmkmkmk
kmmmmmmmk
kmmmmmmmk
kmmkkkmmk
kmkxxxkmk
kmkxxxkmk
kmkxxxkmk
kkkkkkkkk
`)[0];
const SIGN = make(`
kkkkkkk..
kyyyyyyk.
kyyyyyyyk
kyyyyyyk.
kkkkkkk..
...kt....
...kt....
...kt....
..hhhh...
`)[0];
const WELL = make(`
.k.....k.
.kkkkkkk.
.k..t..k.
.k..t..k.
kkkkkkkkk
kmmnmmmnk
knmmmnmmk
kmmmnmmmk
kkkkkkkkk
`)[0];
const BOAT = make(`
....k....
....kw...
....kww..
....kwww.
....k....
kkkkkkkkk
.kttttk..
..kkkkk..
`)[0];
const DOWN = make(`
..kkk..
..kkk..
..kkk..
..kkk..
kkkkkkk
.kkkkk.
..kkk..
...k...
`)[0];
const BACK = make(`
...w.....
..ww.....
.wwwwwwww
wwwwwwwww
.wwwwwwww
..ww.....
...w.....
`)[0];
const WOOD = make(`
...ggg...
..ggggg..
.gglgggg.
ggggggglg
gglgggggg
.ggggggg.
..ggggg..
....t....
....t....
...hth...
`)[0];

/** The picture of a choice: where it leads or what it takes. */
const CHOICE: Record<string, () => Pixels> = {
  forest: () => WOOD,
  town: () => HOUSE,
  gate: () => TOWER,
  jump: () => DOWN,
  "take-key": () => sprite("key"),
  return: () => SIGN,
  talk: () => sprite("jar"),
  peek: () => WELL,
  sail: () => BOAT,
  drop: () => DOWN,
};
/** The picture of a scene, for the trail of places behind the reader. */
const PLACE: Record<string, () => Pixels> = {
  crossroads: () => SIGN,
  forest: () => WOOD,
  town: () => HOUSE,
  market: () => sprite("jar"),
  well: () => WELL,
  harbor: () => BOAT,
  castle: () => TOWER,
  pit: () => DOWN,
};

const GREY = Object.fromEntries((Object.keys(PALETTE) as Ink[]).map((ink) => [ink, ink === "k" ? "n" : ink === "w" ? "e" : "m"])) as Record<Ink, Ink>;

interface World {
  story: State;
  cursor: number;
  tick: number;
  /** Ticks since the scene changed. */
  since: number;
  /** A choice that was refused: which one, and how long the shake still shows. */
  refused: { id: string; left: number };
  /** The story started over on this tick. */
  fresh: boolean;
}

const begin = (): World => ({ story: initialState(DEFAULT_PARAMS, STORY), cursor: 0, tick: 0, since: 0, refused: { id: "", left: 0 }, fresh: false });

/** The poster's walk through the story, as [tick, button]: try the locked gate, take the key, go back to
    see it put back, take it again, find it gone from the forest, jump into the pit, climb back, open the gate. */
const SCRIPT: [number, Button][] = [
  [30, "right"], [42, "right"], [54, "right"], [74, "a"], // the gate is locked: refused, nothing changes
  [104, "right"], [126, "a"], // into the forest
  [166, "a"], // take the key: back at the crossroads, the gate is open now
  [210, "b"], // go back: in the forest again, and the key is back on the stump
  [252, "a"], // take it again
  [292, "a"], // the forest once more: only the way back is left
  [334, "a"],
  [370, "right"], [382, "right"], [394, "right"], [414, "a"], // jump into the pit: no way out
  [462, "b"], // back up
  [500, "right"], [512, "right"], [530, "a"], // through the gate: an ending
];

function drawScene(s: Stage, scene: string, w: World): void {
  const taken = w.story.taken.includes("forest/take-key");
  if (scene === "pit") {
    // deep down: the light is far above, the walls are steep
    sky(s, "cave");
    rect(s, 30, 0, 56, 30, "i");
    dither(s, 30, 30, 56, 10, "a", true);
    rect(s, 0, 0, 30, H, "x");
    rect(s, 86, 0, W - 86, H, "x");
    for (let y = 30; y < GROUND; y += 9) {
      rect(s, 26 + ((y / 9) % 2) * 2, y, 4, 2, "n");
      rect(s, 86, y + 4, 3 + ((y / 9) % 3), 2, "n");
    }
    rect(s, 0, GROUND, W, H - GROUND, "x");
    return;
  }
  if (scene === "harbor") {
    sky(s, "day", w.tick / 40);
    block(s, 0, GROUND, 90, H - GROUND, "sand");
    water(s, 90, GROUND + 4, W - 90, H - GROUND - 4, w.tick);
    draw(s, BOAT, 150 + Math.min(60, w.since / 2), GROUND - 4);
    return;
  }
  sky(s, scene === "forest" ? "meadow" : "day", w.tick / 50);
  block(s, 0, GROUND, W, H - GROUND, scene === "town" || scene === "market" || scene === "castle" ? "stone" : "grass");
  if (scene === "crossroads") {
    rect(s, 120, GROUND, 30, H - GROUND, "d");
    draw(s, SIGN, 140, GROUND - 9);
    draw(s, sprite("tree"), 196, GROUND - 18);
  } else if (scene === "forest") {
    for (let i = 0; i < 6; i++) draw(s, sprite("tree"), 92 + i * 24 - (i % 2) * 6, GROUND - 18 - (i % 2) * 4);
    rect(s, 112, GROUND - 5, 12, 5, "t");
    rect(s, 112, GROUND - 5, 12, 1, "d");
    if (!taken) draw(s, sprite("key"), 114, GROUND - 9);
  } else if (scene === "town") {
    for (let i = 0; i < 3; i++) {
      const x = 104 + i * 44;
      rect(s, x, GROUND - 30, 36, 30, i === 1 ? "d" : "c");
      for (let r = 0; r < 5; r++) rect(s, x - 3 + r * 4, GROUND - 34 - r * 3, 42 - r * 8, 3, "o");
      rect(s, x + 14, GROUND - 14, 8, 14, "h");
      rect(s, x + 4, GROUND - 24, 6, 6, "s");
    }
  } else if (scene === "market") {
    for (let i = 0; i < 10; i++) rect(s, 110 + i * 10, 70, 10, 6, i % 2 === 0 ? "b" : "c");
    rect(s, 112, 76, 2, GROUND - 76, "h");
    rect(s, 206, 76, 2, GROUND - 76, "h");
    rect(s, 140, GROUND - 16, 60, 16, "t");
    for (let i = 0; i < 5; i++) draw(s, sprite("jar"), 144 + i * 11, GROUND - 25);
  } else if (scene === "well") {
    rect(s, 140, GROUND - 22, 2, 22, "h");
    rect(s, 176, GROUND - 22, 2, 22, "h");
    rect(s, 138, GROUND - 24, 42, 3, "h");
    rect(s, 158, GROUND - 21, 1, 9, "t");
    rect(s, 136, GROUND - 12, 46, 12, "m");
    for (let i = 0; i < 4; i++) rect(s, 138 + i * 11, GROUND - 8, 8, 1, "n");
  } else if (scene === "castle") {
    rect(s, 120, 40, 100, GROUND - 40, "m");
    for (let x = 120; x < 220; x += 10) rect(s, x, 34, 6, 6, "m");
    rect(s, 156, GROUND - 40, 28, 40, "x");
    draw(s, recolor(sprite("flag"), { r: "b" }), 166, 22);
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands at a signpost under speech bubbles that show where she can go: a tree, a house, an arrow down, and a grey tower with a lock. She takes a key in the forest and the tower lights up; she steps back and the key lies on its stump again. Later she falls into a dark pit with no bubbles, climbs back, and walks through the gate.",
      de: "Eine Imkerin als Pixel Art steht an einem Wegweiser unter Sprechblasen, die zeigen, wohin sie gehen kann: ein Baum, ein Haus, ein Pfeil nach unten und ein grauer Turm mit Schloss. Im Wald nimmt sie einen Schlüssel, und der Turm leuchtet auf; sie geht zurück, und der Schlüssel liegt wieder auf dem Stumpf. Später fällt sie in eine dunkle Grube ohne Blasen, klettert zurück und geht durchs Tor.",
    },
    caption: {
      en: "The blueprint's own example story. Open choices come first, locked ones after them in grey, at most 4. A locked choice is refused and nothing changes. Taking the key sets a mark (top right) and the key is gone from the forest for good, unless you go back: going back puts the mark back too.",
      de: "Die eigene Beispielgeschichte des Blueprints. Offene Wahlen kommen zuerst, gesperrte danach in Grau, höchstens 4. Eine gesperrte Wahl wird abgelehnt, und nichts ändert sich. Den Schlüssel zu nehmen setzt eine Marke (oben rechts), und im Wald ist er für immer weg, außer du gehst zurück: Zurückgehen setzt auch die Marke zurück.",
    },
    try: {
      en: "Pick the grey tower first: it shakes, and the row of places at the top stays as it was. Take the key, then press back: the key mark empties and the key lies in the forest again. Jump into the pit: no bubble is left, and only going back gets you out.",
      de: "Wähl zuerst den grauen Turm: Er wackelt, und die Reihe der Orte oben bleibt, wie sie war. Nimm den Schlüssel und drück dann zurück: Die Schlüsselmarke wird leer, und der Schlüssel liegt wieder im Wald. Spring in die Grube: Keine Blase ist mehr da, und nur Zurückgehen bringt dich heraus.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "choose", de: "wählen" },
    { buttons: ["a"], en: "take the choice", de: "Wahl nehmen" },
    { buttons: ["b"], en: "go back", de: "zurückgehen" },
  ],
  posterTicks: 621,

  start: begin,

  step(w, input) {
    let { story, cursor } = w;
    let since = w.since + 1;
    const refused = { ...w.refused, left: Math.max(0, w.refused.left - 1) };
    if (story.ended) {
      if (since >= ENDING_TICKS) return { ...begin(), tick: w.tick + 1, fresh: true };
      return { ...w, tick: w.tick + 1, since, refused, fresh: false };
    }
    const list = shown(story, STORY, DEFAULT_PARAMS);
    if (list.length > 0) {
      if (input.pressed.right) cursor = (cursor + 1) % list.length;
      if (input.pressed.left) cursor = (cursor + list.length - 1) % list.length;
    }
    const before = story;
    if (input.pressed.a && list.length > 0) {
      const pick = list[Math.min(cursor, list.length - 1)];
      story = reduce(story, { type: "choose", choice: pick.id }, DEFAULT_PARAMS, STORY);
      if (story.outcome === "refused") Object.assign(refused, { id: pick.id, left: 30 });
    } else if (input.pressed.b) story = reduce(story, { type: "back" }, DEFAULT_PARAMS, STORY);
    if (story.scene !== before.scene) {
      cursor = 0;
      since = 0;
    }
    return { story, cursor, tick: w.tick + 1, since, refused, fresh: false };
  },

  draw(w, s) {
    const scene = w.story.scene;
    drawScene(s, scene, w);
    const inPit = scene === "pit";
    keeper(s, ME, GROUND, { pose: inPit ? "crouch" : "stand", facing: 1, colors: inPit ? { c: "d", s: "e" } : undefined });

    const list = shown(w.story, STORY, DEFAULT_PARAMS);
    const width = list.length * 26 - 4;
    const left = Math.max(4, ME - Math.floor(width / 2) + 20);
    list.forEach((c, i) => {
      const shake = w.refused.left > 0 && w.refused.id === c.id ? Math.round(Math.sin(w.refused.left) * 2) : 0;
      const x = left + i * 26 + shake;
      bubble(s, x, 52, 22, 20, ME + 4);
      const p = CHOICE[c.id]?.() ?? sprite("star");
      draw(s, c.locked ? recolor(p, GREY) : p, x + 11 - Math.floor(p.width / 2), 62 - Math.floor(p.height / 2));
      if (c.locked) draw(s, sprite("lock"), x + 15, 46);
      if (i === w.cursor) {
        frame(s, x - 2, 50, 26, 24, "b");
        frame(s, x - 1, 51, 24, 22, "b");
      }
      if (shake !== 0 || (w.refused.left > 0 && w.refused.id === c.id)) digits(s, "x", x + 9, 76, "r");
    });
    // no way on and no ending: only the way back is left
    if (inPit && list.every((c) => c.locked)) {
      keycap(s, ME - 10, 60, Math.floor(w.tick / 20) % 2 === 0);
      draw(s, BACK, ME + 2, 60);
    }
    if (w.story.ended) {
      draw(s, sprite("star"), ME - 3, 64 - Math.min(8, Math.floor(w.since / 4)));
      draw(s, sprite("star"), ME - 13, 70 - Math.min(8, Math.floor(w.since / 5)));
      draw(s, sprite("star"), ME + 7, 70 - Math.min(8, Math.floor(w.since / 5)));
    }

    // the trail: the places behind her, newest on the right, which going back walks through
    panel(s, 3, 3, 170, 20);
    w.story.trail.slice(-8).forEach((step, i) => {
      slot(s, 6 + i * 20, 6, 15);
      const p = PLACE[step.scene]();
      draw(s, p, 6 + i * 20 + 7 - Math.floor(p.width / 2), 13 - Math.floor(p.height / 2));
    });
    // the marks the story has set
    panel(s, 206, 3, 31, 20);
    slot(s, 214, 6, 15);
    if (w.story.flags.includes("has-key")) draw(s, sprite("key"), 217, 11);
  },

  state: (w) => phase(w.story),
  restarted: (w) => w.fresh,

  autoplay(tick) {
    const t = tick % 621;
    const hit = SCRIPT.find(([at]) => t >= at && t < at + 4);
    return hit ? [hit[1]] : [];
  },
};
