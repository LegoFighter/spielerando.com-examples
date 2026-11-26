/* Pixel art from text: a sprite written as rows of letters, one letter for one pixel, and a list
   that says which letter is which colour. An AI writes text well and can read it back, so it can
   count the rows, compare two frames and fix one pixel, which it cannot do with a picture it only
   described to an image tool.

   Usage:
     const palette = { k: "#1f2142", y: "#f2c14e", w: "#ffffff" };
     const result = readSprites(`
       ..kkkk..
       .kyyyyk.
       kywyywyk
       kyyyyyyk
       .kyyyyk.
       ..kkkk..
     `, palette);
     if (!result.ok) console.log(result.text);     // every problem, with its row and column
     const sprite = result.frames[0];              // { width, height, data }, four numbers a pixel

     // in a browser, on a canvas (the shape is the one a canvas uses):
     context.putImageData(new ImageData(scaleUp(sprite, 8).data, sprite.width * 8), 0, 0);
     // or as a picture that stays sharp at any size:
     const svg = spriteToSvg(sprite, 8);          // or svgShapes(sprite), to put into an SVG of your own

   A dot is a see-through pixel. An empty line starts the next frame of an animation, and every
   frame must have the size of the first. Spaces in front of and behind the rows are ignored, so the
   text can sit indented in your code; a space is never a pixel.

   What it reports, instead of drawing a broken picture: a row that is longer or shorter than the
   others, a letter the palette does not know, a colour it cannot read, a frame of another size,
   more colours than `maxColors`, a side longer than `maxSize`.

   `scaleUp` only takes whole numbers. Scaled by 2.5, some pixels come out two wide and some
   three, and the picture stops looking like pixel art.

   To go the other way, from a picture you have to text an AI can read: `paletteFrom` gives each
   colour a letter, `spriteToText` writes the rows.

   SPDX-License-Identifier: MIT
   Copyright (c) 2026 Spielerando, https://spielerando.com */

export const DEFAULTS = {
  /** The letter for a see-through pixel. */
  transparent: ".",
  /** The most colours one sprite may use. Fewer colours hold a style together. */
  maxColors: 16,
  /** The longest side of a sprite, in pixels. */
  maxSize: 64,
};

export type SpriteSettings = Partial<typeof DEFAULTS>;

/** A picture as a canvas holds it: four numbers a pixel (red, green, blue, opacity), row by row. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** One letter for one colour, written "#rgb", "#rrggbb" or, with opacity, "#rrggbbaa". */
export type Palette = Record<string, string>;

export type ProblemKind = "empty" | "ragged-row" | "unknown-letter" | "bad-color" | "bad-letter" | "frame-size" | "too-many-colors" | "too-big";

export interface Problem {
  kind: ProblemKind;
  /** Frames, rows and columns count from 1, as a person would. */
  frame?: number;
  row?: number;
  column?: number;
  message: string;
}

export interface SpriteResult {
  ok: boolean;
  /** One picture per frame. A frame with a problem is still here, with the bad pixels see-through. */
  frames: Pixels[];
  problems: Problem[];
  /** The result in words, to show as it is. */
  text: string;
}

/** A colour as four numbers from 0 to 255, or null if it is not written as a hex colour. */
export function parseColor(color: string): [number, number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim());
  if (!m) return null;
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const part = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return [part(0), part(2), part(4), hex.length === 8 ? part(6) : 255];
}

const twoDigits = (n: number) => n.toString(16).padStart(2, "0");

/** The colour of one pixel as "#rrggbb", or "#rrggbbaa" when it is partly see-through. */
export function colorAt(pixels: Pixels, x: number, y: number): string {
  const i = (y * pixels.width + x) * 4;
  const d = pixels.data;
  return "#" + twoDigits(d[i]) + twoDigits(d[i + 1]) + twoDigits(d[i + 2]) + (d[i + 3] === 255 ? "" : twoDigits(d[i + 3]));
}

/** The text as frames of rows: no empty lines around it, no indent, no spaces at the line ends. */
function framesOf(text: string): string[][] {
  const lines = text.replace(/\r/g, "").split("\n").map((line) => line.trim());
  const frames: string[][] = [];
  let frame: string[] = [];
  for (const line of lines) {
    if (line === "") {
      if (frame.length > 0) frames.push(frame);
      frame = [];
    } else frame.push(line);
  }
  if (frame.length > 0) frames.push(frame);
  return frames;
}

/** The length most rows have, so that the one row that differs is the one named. */
function usualLength(rows: string[][]): number {
  const counts = new Map<number, number>();
  for (const row of rows) counts.set(row.length, (counts.get(row.length) ?? 0) + 1);
  let best = 0;
  for (const [length, count] of counts) if (count > (counts.get(best) ?? 0)) best = length;
  return best;
}

/** Reads one sprite, or the frames of an animation, and says what is wrong with the text. */
export function readSprites(text: string, palette: Palette, settings: SpriteSettings = {}): SpriteResult {
  const { transparent = DEFAULTS.transparent, maxColors = DEFAULTS.maxColors, maxSize = DEFAULTS.maxSize } = settings;
  const problems: Problem[] = [];
  const colors = new Map<string, [number, number, number, number]>();
  for (const [letter, color] of Object.entries(palette)) {
    if ([...letter].length !== 1 || letter.trim() === "" || letter === transparent) {
      problems.push({ kind: "bad-letter", message: `The palette names "${letter}": each colour needs exactly one letter, not a space and not the "${transparent}" of a see-through pixel.` });
      continue;
    }
    const parsed = parseColor(color);
    if (parsed) colors.set(letter, parsed);
    else problems.push({ kind: "bad-color", message: `The palette gives "${letter}" the colour "${color}", which is not a colour written like #1f2142.` });
  }

  const frames: Pixels[] = [];
  const texts = framesOf(text);
  if (texts.length === 0) problems.push({ kind: "empty", message: "There are no rows to read." });
  texts.forEach((lines, f) => {
    const rows = lines.map((line) => [...line]);
    const width = usualLength(rows);
    const height = rows.length;
    const data = new Uint8ClampedArray(width * height * 4);
    const used = new Set<string>();
    const unknown = new Set<string>();
    rows.forEach((row, y) => {
      if (row.length !== width) {
        problems.push({ kind: "ragged-row", frame: f + 1, row: y + 1, message: `Frame ${f + 1}, row ${y + 1} has ${row.length} letters, the other rows have ${width}: "${row.join("")}".` });
      }
      for (let x = 0; x < width && x < row.length; x++) {
        const letter = row[x];
        if (letter === transparent) continue;
        const color = colors.get(letter);
        if (!color) {
          // a letter the palette lists with a colour that cannot be read is reported once, above
          if (!(letter in palette) && !unknown.has(letter)) {
            unknown.add(letter);
            problems.push({ kind: "unknown-letter", frame: f + 1, row: y + 1, column: x + 1, message: `Frame ${f + 1}, row ${y + 1}, column ${x + 1}: the letter "${letter}" is not in the palette.` });
          }
          continue;
        }
        used.add(letter);
        data.set(color, (y * width + x) * 4);
      }
    });
    if (used.size > maxColors) {
      problems.push({ kind: "too-many-colors", frame: f + 1, message: `Frame ${f + 1} uses ${used.size} colours, and the limit is ${maxColors}.` });
    }
    if (width > maxSize || height > maxSize) {
      problems.push({ kind: "too-big", frame: f + 1, message: `Frame ${f + 1} is ${width} by ${height} pixels, and the longest side allowed is ${maxSize}.` });
    }
    if (f > 0 && (width !== frames[0].width || height !== frames[0].height)) {
      problems.push({ kind: "frame-size", frame: f + 1, message: `Frame ${f + 1} is ${width} by ${height} pixels, frame 1 is ${frames[0].width} by ${frames[0].height}.` });
    }
    frames.push({ width, height, data });
  });

  const size = frames.length > 0 ? `${frames.length === 1 ? "1 sprite" : `${frames.length} frames`} of ${frames[0].width} by ${frames[0].height} pixels` : "Nothing";
  const summary = problems.length === 0 ? `${size}. No problems.` : `${size}. Found ${problems.length} ${problems.length === 1 ? "problem" : "problems"}.`;
  return { ok: problems.length === 0, frames, problems, text: [summary, ...problems.map((p) => `${p.kind}: ${p.message}`)].join("\n") };
}

/** One sprite from text. It stops with every problem in the message, so a broken picture never reaches the game. */
export function readSprite(text: string, palette: Palette, settings: SpriteSettings = {}): Pixels {
  const result = readSprites(text, palette, settings);
  if (!result.ok) throw new Error(result.text);
  if (result.frames.length !== 1) throw new Error(`Expected one sprite and found ${result.frames.length} frames. Use readSprites for an animation.`);
  return result.frames[0];
}

const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** A palette for a picture you already have: its colours, the most used first, each with a letter. */
export function paletteFrom(pixels: Pixels, settings: SpriteSettings = {}): Palette {
  const { transparent = DEFAULTS.transparent } = settings;
  const counts = new Map<string, number>();
  for (let y = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++) {
      if (pixels.data[(y * pixels.width + x) * 4 + 3] === 0) continue;
      const color = colorAt(pixels, x, y);
      counts.set(color, (counts.get(color) ?? 0) + 1);
    }
  }
  const letters = [...LETTERS].filter((letter) => letter !== transparent);
  if (counts.size > letters.length) throw new Error(`The picture has ${counts.size} colours, more than the ${letters.length} letters there are. Pixel art uses a few colours; this picture is not pixel art yet.`);
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return Object.fromEntries(sorted.map(([color], i) => [letters[i], color]));
}

/** The rows of letters for a picture. It stops at a pixel whose colour is not in the palette. */
export function spriteToText(pixels: Pixels, palette: Palette, settings: SpriteSettings = {}): string {
  const { transparent = DEFAULTS.transparent } = settings;
  const letterOf = new Map<string, string>();
  for (const [letter, color] of Object.entries(palette)) {
    const parsed = parseColor(color);
    if (parsed) letterOf.set(parsed.join(","), letter);
  }
  const rows: string[] = [];
  for (let y = 0; y < pixels.height; y++) {
    let row = "";
    for (let x = 0; x < pixels.width; x++) {
      const i = (y * pixels.width + x) * 4;
      const d = pixels.data;
      if (d[i + 3] === 0) {
        row += transparent;
        continue;
      }
      const letter = letterOf.get(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`);
      if (letter === undefined) throw new Error(`Row ${y + 1}, column ${x + 1} has the colour ${colorAt(pixels, x, y)}, which is not in the palette.`);
      row += letter;
    }
    rows.push(row);
  }
  return rows.join("\n");
}

/** The picture with every pixel `factor` pixels wide and high. Only whole numbers keep the pixels square. */
export function scaleUp(pixels: Pixels, factor: number): Pixels {
  if (!Number.isInteger(factor) || factor < 1) throw new Error(`Scale pixel art by a whole number such as 2, 3 or 4, not by ${factor}.`);
  const width = pixels.width * factor;
  const height = pixels.height * factor;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (Math.floor(y / factor) * pixels.width + Math.floor(x / factor)) * 4;
      const to = (y * width + x) * 4;
      data[to] = pixels.data[from];
      data[to + 1] = pixels.data[from + 1];
      data[to + 2] = pixels.data[from + 2];
      data[to + 3] = pixels.data[from + 3];
    }
  }
  return { width, height, data };
}

/** The picture's pixels as SVG shapes, one for each colour, to put inside an SVG of your own. */
export function svgShapes(pixels: Pixels): string {
  const runs = new Map<string, string[]>();
  for (let y = 0; y < pixels.height; y++) {
    let x = 0;
    while (x < pixels.width) {
      if (pixels.data[(y * pixels.width + x) * 4 + 3] === 0) {
        x++;
        continue;
      }
      const color = colorAt(pixels, x, y);
      let end = x + 1;
      while (end < pixels.width && pixels.data[(y * pixels.width + end) * 4 + 3] !== 0 && colorAt(pixels, end, y) === color) end++;
      // a run of one colour in a row is one box: start, across, one down, back
      if (!runs.has(color)) runs.set(color, []);
      runs.get(color)!.push(`M${x} ${y}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  return [...runs]
    .map(([color, boxes]) => {
      const opacity = color.length === 9 ? ` fill-opacity="${(parseInt(color.slice(7), 16) / 255).toFixed(3)}"` : "";
      return `<path fill="${color.slice(0, 7)}"${opacity} d="${boxes.join("")}"/>`;
    })
    .join("");
}

/** The picture as an SVG file. It stays sharp at any size, and `pixelSize` says how big one pixel is shown. */
export function spriteToSvg(pixels: Pixels, pixelSize = 1): string {
  const width = pixels.width * pixelSize;
  const height = pixels.height * pixelSize;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${pixels.width} ${pixels.height}" shape-rendering="crispEdges">${svgShapes(pixels)}</svg>`;
}
