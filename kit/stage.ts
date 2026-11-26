/* The stage every playable demo and every poster is drawn on: 240 by 135 pixels, the shape a canvas
   uses (four numbers a pixel). Everything here only ever writes palette colours, fully opaque, so a
   frame is the same picture in Node, where the posters are made, and in the browser, where the demo
   is played. No text is drawn anywhere: numbers, bars and pictures only, so a demo needs no
   translation. The words are on the page around it. */

import { type Ink, rgb } from "./palette.ts";

export const W = 240;
export const H = 135;

/** A picture as a canvas holds it: four numbers a pixel (red, green, blue, opacity), row by row. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type Stage = Pixels;

export function newStage(width = W, height = H): Stage {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** One pixel. Places off the stage are ignored, so nothing has to be clipped by hand. */
export function dot(s: Stage, x: number, y: number, ink: Ink): void {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= s.width || y >= s.height) return;
  const c = rgb(ink);
  const i = (y * s.width + x) * 4;
  s.data[i] = c[0];
  s.data[i + 1] = c[1];
  s.data[i + 2] = c[2];
  s.data[i + 3] = 255;
}

/** A filled box. */
export function rect(s: Stage, x: number, y: number, w: number, h: number, ink: Ink): void {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  const c = rgb(ink);
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(s.width, x + w);
  const y1 = Math.min(s.height, y + h);
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const i = (py * s.width + px) * 4;
      s.data[i] = c[0];
      s.data[i + 1] = c[1];
      s.data[i + 2] = c[2];
      s.data[i + 3] = 255;
    }
  }
}

/** The whole stage in one colour. */
export function fill(s: Stage, ink: Ink): void {
  rect(s, 0, 0, s.width, s.height, ink);
}

/** The outline of a box, one pixel thick. */
export function frame(s: Stage, x: number, y: number, w: number, h: number, ink: Ink): void {
  rect(s, x, y, w, 1, ink);
  rect(s, x, y + h - 1, w, 1, ink);
  rect(s, x, y, 1, h, ink);
  rect(s, x + w - 1, y, 1, h, ink);
}

/** A line of whole pixels from one point to another. */
export function line(s: Stage, x0: number, y0: number, x1: number, y1: number, ink: Ink): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const ex = Math.round(x1);
  const ey = Math.round(y1);
  const dx = Math.abs(ex - x);
  const dy = -Math.abs(ey - y);
  const sx = x < ex ? 1 : -1;
  const sy = y < ey ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 2000; guard++) {
    dot(s, x, y, ink);
    if (x === ex && y === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** A filled circle, for suns, bubbles and blasts. */
export function disc(s: Stage, cx: number, cy: number, radius: number, ink: Ink): void {
  const r = Math.max(0, radius);
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r + r * 0.5) dot(s, x, y, ink);
    }
  }
}

/** The outline of a circle: the reach of a blast, of a lamp, of an enemy's eyes. */
export function ring(s: Stage, cx: number, cy: number, radius: number, ink: Ink, dashed = false): void {
  const steps = Math.max(8, Math.round(radius * 6.3));
  for (let i = 0; i < steps; i++) {
    if (dashed && Math.floor((i / steps) * Math.max(6, Math.round(radius * 0.9))) % 2 === 1) continue;
    const a = (i / steps) * Math.PI * 2;
    dot(s, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, ink);
  }
}

/** Draws a sprite with its top left corner at x, y. See-through pixels leave what is there. */
export function draw(s: Stage, sprite: Pixels, x: number, y: number, options: { flip?: boolean } = {}): void {
  x = Math.round(x);
  y = Math.round(y);
  for (let py = 0; py < sprite.height; py++) {
    const ty = y + py;
    if (ty < 0 || ty >= s.height) continue;
    for (let px = 0; px < sprite.width; px++) {
      const from = (py * sprite.width + (options.flip ? sprite.width - 1 - px : px)) * 4;
      if (sprite.data[from + 3] === 0) continue;
      const tx = x + px;
      if (tx < 0 || tx >= s.width) continue;
      const to = (ty * s.width + tx) * 4;
      s.data[to] = sprite.data[from];
      s.data[to + 1] = sprite.data[from + 1];
      s.data[to + 2] = sprite.data[from + 2];
      s.data[to + 3] = 255;
    }
  }
}

/** Every second pixel of a box in one colour: shade, darkness, water, a thing that is not there yet. */
export function dither(s: Stage, x: number, y: number, w: number, h: number, ink: Ink, sparse = false): void {
  x = Math.round(x);
  y = Math.round(y);
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (sparse ? px % 2 === 0 && py % 2 === 0 : (px + py) % 2 === 0) dot(s, px, py, ink);
    }
  }
}

/* ---- numbers: a font of 3 by 5 pixels, digits and a few signs, never words ---- */

const GLYPHS: Record<string, string> = {
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "111001111100111",
  "3": "111001111001111",
  "4": "101101111001001",
  "5": "111100111001111",
  "6": "111100111101111",
  "7": "111001010010010",
  "8": "111101111101111",
  "9": "111101111001111",
  "+": "000010111010000",
  "-": "000000111000000",
  "x": "000101010101000",
  "/": "001001010100100",
  ":": "000010000010000",
  ".": "000000000000010",
  "%": "101001010100101",
  "!": "010010010000010",
  "?": "111001011000010",
  " ": "000000000000000",
};

/** A number, or a few signs, in the 3 by 5 font. Returns how many pixels wide it came out. */
export function digits(s: Stage, value: number | string, x: number, y: number, ink: Ink): number {
  const text = String(value);
  let at = Math.round(x);
  for (const letter of text) {
    const glyph = GLYPHS[letter] ?? GLYPHS["?"];
    for (let i = 0; i < 15; i++) if (glyph[i] === "1") dot(s, at + (i % 3), Math.round(y) + Math.floor(i / 3), ink);
    at += 4;
  }
  return text.length * 4 - 1;
}

/** How wide a number is in the font, to put it at the right or in the middle. */
export const digitsWidth = (value: number | string) => String(value).length * 4 - 1;

/* ---- what a game shows about itself: bars, pips, boxes ---- */

/** A bar that is full by `share`, from 0 to 1, with a dark border. */
export function bar(s: Stage, x: number, y: number, w: number, h: number, share: number, ink: Ink, back: Ink = "n"): void {
  rect(s, x, y, w, h, "k");
  rect(s, x + 1, y + 1, w - 2, h - 2, back);
  const full = Math.round((w - 2) * Math.max(0, Math.min(1, share)));
  rect(s, x + 1, y + 1, full, h - 2, ink);
}

/** A row of small squares, the first `filled` of them lit: charges, ammunition, steps of a combo. */
export function pips(s: Stage, x: number, y: number, count: number, filled: number, on: Ink, off: Ink = "n", size = 3): void {
  for (let i = 0; i < count; i++) {
    rect(s, x + i * (size + 2) - 1, y - 1, size + 2, size + 2, "k");
    rect(s, x + i * (size + 2), y, size, size, i < filled ? on : off);
  }
}

/** A box with a border and cut corners: a window of an inventory, a shop, a menu. */
export function panel(s: Stage, x: number, y: number, w: number, h: number, ink: Ink = "c", border: Ink = "k"): void {
  rect(s, x + 1, y, w - 2, h, border);
  rect(s, x, y + 1, w, h - 2, border);
  rect(s, x + 1, y + 1, w - 2, h - 2, ink);
}

/** One square of a grid: a slot for an item. `lit` marks the one that is picked. */
export function slot(s: Stage, x: number, y: number, size = 14, lit = false): void {
  rect(s, x, y, size, size, lit ? "b" : "n");
  rect(s, x + 1, y + 1, size - 2, size - 2, lit ? "a" : "d");
}

/** A speech bubble with its tail pointing down at `tailX`. Put pictures into it, not words. */
export function bubble(s: Stage, x: number, y: number, w: number, h: number, tailX: number): void {
  panel(s, x, y, w, h, "w", "k");
  const t = Math.max(x + 3, Math.min(x + w - 6, Math.round(tailX) - 1));
  rect(s, t, y + h - 1, 3, 1, "w");
  line(s, t - 1, y + h - 1, t + 1, y + h + 2, "k");
  line(s, t + 3, y + h - 1, t + 1, y + h + 2, "k");
  dot(s, t + 1, y + h, "w");
  dot(s, t, y + h, "w");
  dot(s, t + 2, y + h, "w");
  dot(s, t + 1, y + h + 1, "w");
}

/** A key on a keyboard or a button on a pad, lit while it is held: shows the player's own input in the picture. */
export function keycap(s: Stage, x: number, y: number, held: boolean, w = 9): void {
  rect(s, x + 1, y, w - 2, 1, "k");
  rect(s, x, y + 1, w, 6, "k");
  rect(s, x + 1, y + 7, w - 2, 1, "k");
  rect(s, x + 1, y + 1, w - 2, 6, held ? "b" : "n");
  if (held) rect(s, x + 2, y + 2, w - 4, 2, "s");
  else rect(s, x + 2, y + 2, w - 4, 1, "m");
}

/* ---- the world: skies and ground ---- */

/** A number that is the same on every run for the same input: for stars, grass and clouds that must not jump about. */
export function scatter(n: number): number {
  let t = (Math.imul(n | 0, 0x9e3779b1) + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export type Sky = "day" | "meadow" | "dusk" | "night" | "cave" | "room";

/** The background of a scene. `drift` moves the clouds, a pixel for each whole number. */
export function sky(s: Stage, kind: Sky = "day", drift = 0): void {
  if (kind === "day" || kind === "meadow") {
    fill(s, kind === "day" ? "i" : "f");
    // far hills, lighter than the sky's clouds are white, so that the ground in front stands out
    for (let x = 0; x < s.width; x++) {
      const top = Math.round(s.height * 0.58 + Math.sin(x / 31 + 1) * 9 + Math.sin(x / 13) * 4);
      rect(s, x, top, 1, s.height - top, kind === "day" ? "a" : "c");
    }
    for (let i = 0; i < 4; i++) {
      const x = ((Math.floor(scatter(i + 11) * (s.width + 60)) - Math.floor(drift) * (1 + (i % 2))) % (s.width + 60) + s.width + 60) % (s.width + 60) - 30;
      const y = 8 + Math.floor(scatter(i + 40) * 34);
      const w = 14 + Math.floor(scatter(i + 70) * 14);
      rect(s, x + 3, y, w - 6, 2, "w");
      rect(s, x, y + 2, w, 3, "w");
      rect(s, x + 5, y - 2, Math.floor(w / 3), 2, "w");
    }
    return;
  }
  if (kind === "dusk") {
    fill(s, "q");
    rect(s, 0, Math.floor(s.height * 0.45), s.width, Math.ceil(s.height * 0.55), "p");
    dither(s, 0, Math.floor(s.height * 0.45) - 6, s.width, 6, "p");
    return;
  }
  if (kind === "night") {
    fill(s, "x");
    for (let i = 0; i < 40; i++) dot(s, Math.floor(scatter(i + 200) * s.width), Math.floor(scatter(i + 300) * s.height * 0.7), i % 5 === 0 ? "w" : "m");
    return;
  }
  if (kind === "cave") {
    fill(s, "z");
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(scatter(i + 500) * s.width);
      const y = Math.floor(scatter(i + 600) * s.height);
      rect(s, x, y, 3 + Math.floor(scatter(i + 700) * 5), 2, "x");
    }
    return;
  }
  // a room: a wall with planks at the bottom
  fill(s, "d");
  for (let x = 0; x < s.width; x += 24) rect(s, x, 0, 1, s.height, "c");
}

export type Ground = "grass" | "stone" | "wood" | "sand" | "snow";

const GROUNDS: Record<Ground, { top: Ink; body: Ink; mark: Ink; tuft: Ink | null }> = {
  grass: { top: "g", body: "t", mark: "h", tuft: "l" },
  stone: { top: "m", body: "n", mark: "k", tuft: null },
  wood: { top: "t", body: "h", mark: "k", tuft: null },
  sand: { top: "y", body: "d", mark: "o", tuft: null },
  snow: { top: "w", body: "e", mark: "m", tuft: null },
};

/** A block of ground or a platform: its top row is at `y`, and things stand on that row's upper edge.
    With a camera that scrolls, draw at `worldX - cameraX` and give `worldX` as the last value, so that
    the marks in the earth stay where they are in the world and do not swim. */
export function block(s: Stage, x: number, y: number, w: number, h: number, kind: Ground = "grass", worldX: number = x): void {
  const g = GROUNDS[kind];
  x = Math.round(x);
  y = Math.round(y);
  const ax = Math.round(worldX);
  rect(s, x, y, w, h, g.body);
  rect(s, x, y, w, Math.min(2, h), g.top);
  // a few marks in the body and tufts on top, always in the same places for the same block
  for (let i = 0; i < Math.floor((w * Math.max(0, h - 3)) / 60); i++) {
    const mx = x + 1 + Math.floor(scatter(ax * 7 + i * 13 + y) * Math.max(1, w - 3));
    const my = y + 3 + Math.floor(scatter(ax * 3 + i * 17 + y * 5) * Math.max(1, h - 4));
    rect(s, mx, my, 2, 1, g.mark);
  }
  if (g.tuft) for (let tx = 2 + Math.floor(scatter(ax + y) * 3); tx < w - 1; tx += 5 + Math.floor(scatter(ax + tx) * 3)) dot(s, x + tx, y - 1, g.tuft);
}

/** Water from `y` down, with a moving glint. `time` is in ticks. */
export function water(s: Stage, x: number, y: number, w: number, h: number, time = 0): void {
  rect(s, x, y, w, h, "b");
  rect(s, x, y, w, 1, "s");
  for (let i = 0; i < Math.floor(w / 12); i++) {
    const gx = x + ((i * 12 + Math.floor(time / 8) + Math.floor(scatter(i) * 6)) % Math.max(1, w - 3));
    rect(s, gx, y + 3 + (i % 3) * 4, 3, 1, "s");
  }
}

/** A ladder, a pixel art classic that no sprite can stretch to every height. */
export function ladder(s: Stage, x: number, y: number, h: number): void {
  rect(s, x, y, 1, h, "t");
  rect(s, x + 7, y, 1, h, "t");
  for (let ry = y + 2; ry < y + h; ry += 4) rect(s, x + 1, ry, 6, 1, "h");
}
