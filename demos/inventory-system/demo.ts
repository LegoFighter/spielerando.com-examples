/* The inventory, playable: move a frame over twelve slots, pick a stack up, put it down on another
   slot, split one in half. Every move, merge, split and delivery is this blueprint's reference
   code; the demo only says which slots are meant. The totals under the backpack are counted from
   the slots every frame, which is how you see that nothing is made or lost by shuffling. */

import { type Button, type Demo } from "../../kit/demo.ts";
import { keeper } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, block, digits, digitsWidth, draw, frame, panel, sky, slot } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, reduce, total } from "./reference.ts";

const GROUND = 112;
const COLUMNS = 6;
const SIZE = 19; // a slot and the gap after it
const LEFT = 74;
const TOP = 30;
const ITEMS = ["apple", "coin", "gem"] as const;
/** What the bees bring, in turn: an item and how many. */
const DELIVERIES: [string, number][] = [["apple", 7], ["coin", 12], ["gem", 3], ["coin", 15], ["apple", 9]];

interface World {
  bag: State;
  cursor: number;
  /** The slot a stack was picked up from, or -1. */
  picked: number;
  tick: number;
  delivered: number;
  /** A bee on its way with the next delivery: how far it has come, 0 to 1, or -1. */
  bee: number;
  /** What did not fit at the last delivery, and for how long that still shows. */
  left: { count: number; ticks: number };
}

function filled(): State {
  let bag = initialState(DEFAULT_PARAMS);
  for (const [item, count] of [["apple", 14], ["coin", 20], ["coin", 9], ["gem", 3]] as [string, number][]) bag = reduce(bag, { type: "add", item, count }, DEFAULT_PARAMS);
  // spread them out a little, with the blueprint's own move
  bag = reduce(bag, { type: "move", from: 3, to: 8 }, DEFAULT_PARAMS);
  return reduce(bag, { type: "move", from: 2, to: 4 }, DEFAULT_PARAMS);
}

/** The buttons the poster's script taps, each for a few ticks: [tick, button]. */
const SCRIPT: [number, Button][] = [
  [30, "a"], [50, "right"], [66, "a"], // pick the apples up, put them one slot on
  [100, "right"], [116, "right"], [132, "right"], [150, "a"], [170, "left"], [186, "left"], [202, "left"], [220, "a"], // carry the 9 coins onto the 20: only what fits goes over
  [260, "b"], // split what is under the frame
  [300, "down"], [316, "right"], [332, "right"], [350, "a"], [372, "up"], [388, "right"], [406, "a"], // swap the gems with an empty slot
  [450, "left"], [466, "left"], [482, "b"],
];

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper stands next to an open backpack of twelve slots with apples, coins and gems in them. A blue frame moves from slot to slot, a stack is picked up and put down elsewhere, a stack splits in two, and a bee flies in with new coins. Under the backpack three totals stay the same while things are moved.",
      de: "Eine Imkerin als Pixel Art steht neben einem offenen Rucksack mit zwölf Fächern, darin Äpfel, Münzen und Edelsteine. Ein blauer Rahmen wandert von Fach zu Fach, ein Stapel wird aufgenommen und woanders abgelegt, ein Stapel teilt sich, und eine Biene bringt neue Münzen. Unter dem Rucksack bleiben drei Summen gleich, während umgeräumt wird.",
    },
    caption: {
      en: "Twelve slots, at most 20 of one thing in each. The three totals underneath are counted from the slots: moving, merging and splitting never change them, only a delivery does.",
      de: "Zwölf Fächer, in jedem höchstens 20 von einer Sache. Die drei Summen darunter werden aus den Fächern gezählt: Verschieben, Zusammenlegen und Teilen ändern sie nie, nur eine Lieferung.",
    },
    try: {
      en: "Pick up the 9 coins and put them on the stack of 20: nothing moves, because it is full, and nothing is lost. Split a stack and watch its total stay put. When the backpack is full, a red number shows what the bee had to take back.",
      de: "Nimm die 9 Münzen und leg sie auf den Stapel mit 20: Nichts bewegt sich, weil er voll ist, und nichts geht verloren. Teil einen Stapel und sieh zu, wie seine Summe gleich bleibt. Ist der Rucksack voll, zeigt eine rote Zahl, was die Biene wieder mitnehmen musste.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "move the frame", de: "Rahmen bewegen" },
    { buttons: ["a"], en: "pick up, put down", de: "nehmen, ablegen" },
    { buttons: ["b"], en: "split in half", de: "halbieren" },
  ],
  posterTicks: 540,

  start: () => ({ bag: filled(), cursor: 0, picked: -1, tick: 0, delivered: 0, bee: -1, left: { count: 0, ticks: 0 } }),

  step(w, input) {
    const slots = w.bag.slots.length;
    let { cursor, picked, bag, delivered, bee } = w;
    let left = { count: w.left.count, ticks: Math.max(0, w.left.ticks - 1) };
    if (input.pressed.right) cursor = (cursor + 1) % slots;
    if (input.pressed.left) cursor = (cursor + slots - 1) % slots;
    if (input.pressed.down || input.pressed.up) cursor = (cursor + COLUMNS) % slots;

    if (input.pressed.a) {
      if (picked < 0) picked = bag.slots[cursor] ? cursor : -1;
      else {
        // onto the same thing: merge, and what does not fit stays where it was; onto anything else: swap
        const from = bag.slots[picked];
        const to = bag.slots[cursor];
        bag = reduce(bag, { type: from && to && from.item === to.item ? "merge" : "move", from: picked, to: cursor }, DEFAULT_PARAMS);
        picked = -1;
      }
    }
    if (input.pressed.b) {
      const here = bag.slots[cursor];
      const free = bag.slots.findIndex((s) => s === null);
      if (here && free >= 0) bag = reduce(bag, { type: "split", from: cursor, to: free, count: Math.floor(here.count / 2) }, DEFAULT_PARAMS);
    }

    // a bee sets off every five seconds and hands its load over when it arrives
    const tick = w.tick + 1;
    if (bee < 0 && tick % 300 === 240) bee = 0;
    else if (bee >= 0) {
      bee += 1 / 50;
      if (bee >= 1) {
        const [item, count] = DELIVERIES[delivered % DELIVERIES.length];
        bag = reduce(bag, { type: "add", item, count }, DEFAULT_PARAMS);
        if (bag.rejected > 0) left = { count: bag.rejected, ticks: 90 };
        delivered++;
        bee = -1;
      }
    }
    return { bag, cursor, picked, tick, delivered, bee, left };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 40);
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("hive"), 214, GROUND - 10);
    keeper(s, 40, GROUND, { pose: "stand", arm: w.picked >= 0 ? 2.2 : undefined });

    panel(s, LEFT - 4, TOP - 4, COLUMNS * SIZE + 7, 2 * SIZE + 7);
    w.bag.slots.forEach((stack, i) => {
      const x = LEFT + (i % COLUMNS) * SIZE;
      const y = TOP + Math.floor(i / COLUMNS) * SIZE;
      slot(s, x, y, SIZE - 1, i === w.cursor);
      if (i === w.picked) frame(s, x, y, SIZE - 1, SIZE - 1, "o");
      if (!stack) return;
      const picture = sprite(stack.item);
      draw(s, picture, x + 2, y + 2);
      digits(s, stack.count, x + SIZE - 3 - digitsWidth(stack.count), y + SIZE - 8, stack.count >= DEFAULT_PARAMS.maxStack ? "r" : "k");
    });

    // the totals, counted from the slots
    ITEMS.forEach((item, i) => {
      const x = LEFT + i * 42;
      draw(s, sprite(item), x, TOP + 2 * SIZE + 8);
      digits(s, total(w.bag.slots, item), x + 11, TOP + 2 * SIZE + 10, "k");
    });

    if (w.bee >= 0) {
      const [item] = DELIVERIES[w.delivered % DELIVERIES.length];
      const x = 214 - (214 - (LEFT + COLUMNS * SIZE)) * w.bee;
      const y = GROUND - 14 - Math.sin(w.bee * Math.PI) * 40;
      draw(s, sprite(item), x - 3, y + 4);
      draw(s, sprite("bee", Math.floor(w.tick / 4)), x - 3, y, { flip: true });
    }
    if (w.left.ticks > 0) digits(s, `x${w.left.count}`, LEFT + COLUMNS * SIZE + 8, TOP + 14, "r");
  },

  autoplay(tick) {
    const hit = SCRIPT.find(([at]) => tick >= at && tick < at + 5);
    return hit ? [hit[1]] : [];
  },
};
