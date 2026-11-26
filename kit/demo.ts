/* The contract of a playable demo (content/mechanics/<slug>/demo.ts). A demo is a tiny game that
   shows one blueprint's rule and is driven by that blueprint's own tested reference code: the demo
   reads the buttons, hands them to the reference's step or reduce, and draws what comes back. It
   does not work the rule out a second time.

   The same module runs in two places. In the browser it is played. In Node its `autoplay` is run
   to make the animated poster the page shows before anyone presses Play, and the tests run it too
   (test/demos.test.ts): every frame only palette colours, the same frames on every run, and every
   change of state one of the moves in the blueprint's diagram. */

import type { Stage } from "./stage.ts";

/** A demo is stepped 60 times a second, always by this much. */
export const TICK = 1 / 60;

export const BUTTONS = ["left", "right", "up", "down", "a", "b"] as const;
export type Button = (typeof BUTTONS)[number];

export interface Input {
  /** Down right now. */
  held: Record<Button, boolean>;
  /** Went down on this tick. */
  pressed: Record<Button, boolean>;
  /** Came up on this tick. */
  released: Record<Button, boolean>;
}

export interface Words {
  en: string;
  de: string;
}

export interface Control {
  /** The buttons this line is about, as the page shows them: ["left", "right"], or ["a"]. */
  buttons: Button[];
  /** What they do, a few words, lower case: "walk", "jump". */
  en: string;
  de: string;
}

export interface Demo<World> {
  about: {
    /** What the poster shows, for people who cannot see it. Two or three sentences. */
    alt: Words;
    /** One or two sentences under the demo: what it shows about this blueprint's rule. */
    caption: Words;
    /** What to try yourself, and what you should then see: a sentence or two. */
    try: Words;
  };
  controls: Control[];
  start(): World;
  /** One tick. Hands the buttons to the blueprint's reference code and keeps what it returns. */
  step(world: World, input: Input): World;
  draw(world: World, stage: Stage): void;
  /** The state of the blueprint's diagram the demo is in right now, by its id. Left out for a blueprint without a diagram. */
  state?(world: World): string;
  /** The buttons held at this tick when nobody plays: it should walk through the diagram's states. */
  autoplay(tick: number, world: World): Button[];
  /** How many ticks of autoplay make the poster's loop: a multiple of 3, at most 720. */
  posterTicks: number;
  /** True on a tick on which the demo itself started over (a fall into a pit, a lost round). The move of
      that tick is the demo's, not the blueprint's, so the tests do not hold it to the diagram. */
  restarted?(world: World): boolean;
}

const none = (): Record<Button, boolean> => ({ left: false, right: false, up: false, down: false, a: false, b: false });

/** The input of a tick from the buttons held now and the buttons held on the tick before. */
export function inputOf(now: Iterable<Button>, before: Iterable<Button> = []): Input {
  const held = none();
  const was = none();
  for (const b of now) held[b] = true;
  for (const b of before) was[b] = true;
  const pressed = none();
  const released = none();
  for (const b of BUTTONS) {
    pressed[b] = held[b] && !was[b];
    released[b] = !held[b] && was[b];
  }
  return { held, pressed, released };
}

/** Runs a demo for some ticks with a script of held buttons, and calls `each` with the world after every tick. */
export function run<World>(demo: Demo<World>, ticks: number, script: (tick: number, world: World) => Button[], each?: (world: World, tick: number, input: Input) => void): World {
  let world = demo.start();
  let before: Button[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    const now = script(tick, world);
    const input = inputOf(now, before);
    world = demo.step(world, input);
    each?.(world, tick, input);
    before = now;
  }
  return world;
}

/** Helps to write an autoplay: `between(tick, 30, 60)` is true from tick 30 up to, not including, tick 60. */
export const between = (tick: number, from: number, to: number) => tick >= from && tick < to;
