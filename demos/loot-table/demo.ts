/* Loot table, playable: an old chest in the cellar that the beekeeper opens again and again. What
   drops, from the blueprint's own seeded roll, and the exact chance of each thing are this
   blueprint's reference code (reduce, probability). The cellar, the pictures for the
   four kinds of drop, the board that counts them and the lever that changes the star's weight are
   the demo's own. */

import { type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, DEFAULT_TABLE, type Entry, type State, initialState, probability, reduce } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 112;
const CHEST_X = 62;
const LID_TICKS = 14; // the lid stays open this long, and the chest cannot be opened again before
const FLIGHT = 22;
const PICTURES: Record<string, string> = { nothing: "puff", common: "coin", rare: "gem", epic: "star" };
/** Nothing: a grey puff of dust, so that it shows on the board. */
const DUST = recolor(sprite("puff"), { e: "m" });
const picture = (id: string) => (id === "nothing" ? DUST : sprite(PICTURES[id] ?? "puff"));
const STAR_HIGH = 25; // the star's weight while the lever is down
const BOARD_X = 112;
const ROW = (i: number) => 26 + i * 20;

interface World {
  chest: State;
  tick: number;
  /** Drops of each kind since the table last changed, in the table's order. */
  counts: number[];
  lid: number;
  /** The last drop on its way to the board: which row, and how far it has flown. */
  flying: { row: number; t: number } | null;
  lever: boolean;
}

function table(lever: boolean): Entry[] {
  return DEFAULT_TABLE.map((entry) => (entry.id === "epic" ? { ...entry, weight: lever ? STAR_HIGH : entry.weight } : entry));
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper in a stone cellar opens an old chest again and again. Each time one thing jumps out and flies to a board on the right: a puff of dust, a coin, a gem or a star. The board lists each with its weight and its exact chance as a fraction, counts what came, and fills a bar that creeps towards a mark at that chance.",
      de: "Eine Imkerin als Pixel Art öffnet in einem Steinkeller immer wieder eine alte Truhe. Jedes Mal springt eine Sache heraus und fliegt zu einer Tafel rechts: ein Staubwölkchen, eine Münze, ein Edelstein oder ein Stern. Die Tafel zeigt zu jeder ihr Gewicht und ihre genaue Chance als Bruch, zählt, was kam, und füllt einen Balken, der sich einer Marke bei dieser Chance nähert.",
    },
    caption: {
      en: "The weights are 40, 40, 15 and 5, so the chances are exactly 2/5, 2/5, 3/20 and 1/20: each weight divided by all of them. The roll comes from a seeded generator, so the same chest gives the same drops on every run.",
      de: "Die Gewichte sind 40, 40, 15 und 5, also sind die Chancen genau 2/5, 2/5, 3/20 und 1/20: jedes Gewicht geteilt durch alle zusammen. Der Wurf kommt aus einem Generator mit festem Startwert, darum gibt dieselbe Truhe bei jedem Lauf dieselben Funde.",
    },
    try: {
      en: "Open the chest twenty times and watch the bars find their marks, the star rarely. Pull the lever: the star's weight goes from 5 to 25, and every other chance on the board shrinks too, because each one is a share of the new total of 120.",
      de: "Öffne die Truhe zwanzigmal und sieh, wie die Balken ihre Marken finden, der Stern nur selten. Zieh den Hebel: Das Gewicht des Sterns steigt von 5 auf 25, und jede andere Chance auf der Tafel schrumpft mit, weil jede ein Anteil an der neuen Summe von 120 ist.",
    },
  },
  controls: [
    { buttons: ["a"], en: "open the chest", de: "Truhe öffnen" },
    { buttons: ["b"], en: "pull the lever", de: "Hebel ziehen" },
  ],
  posterTicks: 600,

  start: () => ({ chest: initialState(P, table(false)), tick: 0, counts: DEFAULT_TABLE.map(() => 0), lid: 0, flying: null, lever: false }),

  step(w, input) {
    const tick = w.tick + 1;
    let { chest, counts, lid, flying, lever } = w;
    lid = Math.max(0, lid - 1);
    if (flying) flying = flying.t + 1 >= FLIGHT ? null : { ...flying, t: flying.t + 1 };
    if (input.pressed.b) {
      // the lever changes one weight; the reference is handed the new table and every chance follows
      lever = !lever;
      chest = reduce(chest, { type: "setTable", table: table(lever) }, P);
      counts = counts.map(() => 0);
    } else if (input.pressed.a && lid === 0) {
      chest = reduce(chest, { type: "open" }, P);
      const row = chest.table.findIndex((entry) => entry.id === chest.drops[0]);
      if (row >= 0) {
        counts = counts.map((count, i) => (i === row ? count + 1 : count));
        flying = { row, t: 0 };
      }
      lid = LID_TICKS;
    }
    return { chest, tick, counts, lid, flying, lever };
  },

  draw(w, s) {
    sky(s, "cave");
    // the cellar: stone walls, a floor of flags, a little window of daylight
    for (let y = 0; y < GROUND; y += 8) for (let x = (y / 8) % 2 === 0 ? 0 : -8; x < W; x += 16) rect(s, x + 1, y + 1, 14, 6, "n");
    rect(s, 20, 18, 22, 14, "k");
    rect(s, 21, 19, 20, 12, "a");
    rect(s, 31, 19, 1, 12, "k");
    block(s, 0, GROUND, W, H - GROUND, "stone");

    // the lever on the wall
    rect(s, 92, GROUND - 30, 6, 10, "m");
    line(s, 95, GROUND - 25, w.lever ? 101 : 89, GROUND - (w.lever ? 19 : 33), "t");
    rect(s, (w.lever ? 101 : 89) - 1, GROUND - (w.lever ? 20 : 34), 3, 3, "r");

    keeper(s, CHEST_X - 20, GROUND, { pose: "stand", facing: 1, arm: w.lid > 0 ? 1.8 : undefined });
    draw(s, sprite("chest", w.lid > 0 ? 1 : 0), CHEST_X - 7, GROUND - 12);

    // the board: each kind with its weight, its exact chance, what came, and the share that came against that chance
    const entries = w.chest.table;
    const opened = w.counts.reduce((sum, c) => sum + c, 0);
    panel(s, BOARD_X, 4, W - BOARD_X - 3, 102, "c");
    // how often the chest was opened since the table last changed
    draw(s, sprite("chest"), BOARD_X + 5, 7);
    digits(s, opened, BOARD_X + 22, 11, "k");
    entries.forEach((entry, i) => {
      const y = ROW(i);
      const pic = picture(entry.id);
      draw(s, pic, BOARD_X + 5, y + 4 - Math.floor(pic.height / 2));
      digits(s, entry.weight, BOARD_X + 16, y + 2, entry.id === "epic" && w.lever ? "r" : "k");
      const chance = probability(entries, i);
      const text = `${chance.num}/${chance.den}`;
      digits(s, text, W - 8 - digitsWidth(text), y + 2, "n");
      // the bar: the share of openings that gave this, and a mark at the exact chance
      const bx = BOARD_X + 6;
      const bw = W - BOARD_X - 16;
      rect(s, bx, y + 10, bw, 5, "k");
      rect(s, bx + 1, y + 11, bw - 2, 3, "d");
      if (opened > 0) rect(s, bx + 1, y + 11, Math.round(((bw - 2) * w.counts[i]) / opened), 3, entry.id === "epic" ? "y" : "b");
      const mark = bx + 1 + Math.round(((bw - 2) * chance.num) / chance.den);
      rect(s, mark, y + 9, 1, 7, "r");
      digits(s, w.counts[i], BOARD_X + 34, y + 2, "k");
    });

    // the last drop, flying from the chest to its row
    if (w.flying) {
      const k = w.flying.t / FLIGHT;
      const id = entries[w.flying.row]?.id ?? "nothing";
      const fx = CHEST_X + (BOARD_X + 5 - CHEST_X) * k;
      const fy = GROUND - 14 + (ROW(w.flying.row) - (GROUND - 14)) * k - Math.sin(k * Math.PI) * 30;
      draw(s, picture(id), fx - 3, fy);
    }
  },

  autoplay(tick) {
    // open the chest every 24 ticks; pull the lever at 300 and push it back at 564
    if (tick === 300 || tick === 564) return ["b"];
    return tick % 24 < 3 && tick > 6 ? ["a"] : [];
  },
};
