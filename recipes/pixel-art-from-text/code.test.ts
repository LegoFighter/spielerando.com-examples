import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULTS, type Pixels, colorAt, paletteFrom, parseColor, readSprite, readSprites, scaleUp, spriteToSvg, spriteToText, svgShapes } from "./code.ts";

const PALETTE = { k: "#1f2142", y: "#f2c14e", w: "#ffffff" };
const BEE = `
  ..kkkk..
  .kyyyyk.
  kywyywyk
  kyyyyyyk
  .kyyyyk.
  ..kkkk..
`;

const pixelAt = (p: Pixels, x: number, y: number) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];
const countOf = (p: Pixels, color: string) => {
  let n = 0;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3] !== 0 && colorAt(p, x, y) === color) n++;
  return n;
};

test("each letter becomes one pixel of its colour, and a dot stays see-through", () => {
  const result = readSprites(BEE, PALETTE);
  assert.equal(result.ok, true, result.text);
  assert.equal(result.text, "1 sprite of 8 by 6 pixels. No problems.");
  const [sprite] = result.frames;
  assert.equal(sprite.width, 8);
  assert.equal(sprite.height, 6);
  assert.equal(sprite.data.length, 8 * 6 * 4);
  assert.deepEqual(pixelAt(sprite, 0, 0), [0, 0, 0, 0]);
  assert.deepEqual(pixelAt(sprite, 2, 0), [0x1f, 0x21, 0x42, 255]);
  assert.deepEqual(pixelAt(sprite, 2, 2), [255, 255, 255, 255]);
  assert.deepEqual(pixelAt(sprite, 3, 3), [0xf2, 0xc1, 0x4e, 255]);
  assert.equal(countOf(sprite, "#ffffff"), 2);
  assert.equal(countOf(sprite, "#1f2142"), 16);
  assert.equal(countOf(sprite, "#f2c14e"), 18);
});

test("indent, empty lines around the picture and Windows line ends do not change it", () => {
  const plain = "..kkkk..\n.kyyyyk.\nkywyywyk\nkyyyyyyk\n.kyyyyk.\n..kkkk..";
  const windows = plain.replace(/\n/g, "\r\n");
  const a = readSprite(BEE, PALETTE);
  for (const text of [plain, windows, `\n\n\t${plain.replace(/\n/g, "\n\t")}  \n\n`]) assert.deepEqual(readSprite(text, PALETTE), a);
});

test("a row that is too short or too long is named, with its number and its letters", () => {
  const short = readSprites(BEE.replace("kywyywyk", "kywyywy"), PALETTE);
  assert.equal(short.ok, false);
  assert.deepEqual(short.problems.map((p) => [p.kind, p.frame, p.row]), [["ragged-row", 1, 3]]);
  assert.match(short.text, /row 3 has 7 letters, the other rows have 8: "kywyywy"/);
  const long = readSprites(BEE.replace(".kyyyyk.\n  ..kkkk..", ".kyyyyk..\n  ..kkkk.."), PALETTE);
  assert.deepEqual(long.problems.map((p) => [p.kind, p.row]), [["ragged-row", 5]]);
  // the picture is still there, as wide as most rows are
  assert.equal(short.frames[0].width, 8);
  assert.equal(long.frames[0].width, 8);
});

test("a letter the palette does not know is named once, where it first stands", () => {
  const result = readSprites(BEE.replace("kywyywyk", "kyxyyxyk"), PALETTE);
  assert.deepEqual(result.problems.map((p) => [p.kind, p.frame, p.row, p.column]), [["unknown-letter", 1, 3, 3]]);
  assert.match(result.text, /row 3, column 3: the letter "x" is not in the palette/);
  // its pixels stay see-through instead of getting a made-up colour
  assert.deepEqual(pixelAt(result.frames[0], 2, 2), [0, 0, 0, 0]);
  // a space inside a row is a letter the palette does not know, never a pixel
  assert.deepEqual(readSprites("kk\nk k", PALETTE).problems.map((p) => p.kind), ["ragged-row", "unknown-letter"]);
});

test("a palette that cannot be read is reported", () => {
  const colour = readSprites("kq", { k: "#1f2142", q: "dark blue" });
  assert.deepEqual(colour.problems.map((p) => p.kind), ["bad-color"]);
  assert.match(colour.text, /gives "q" the colour "dark blue"/);
  for (const letter of ["kk", " ", "."]) {
    assert.deepEqual(readSprites("k", { k: "#000", [letter]: "#fff" }).problems.map((p) => p.kind), ["bad-letter"], `"${letter}"`);
  }
});

test("colours can be written short, long or with opacity", () => {
  assert.deepEqual(parseColor("#fa0"), [255, 170, 0, 255]);
  assert.deepEqual(parseColor("#FFAA00"), [255, 170, 0, 255]);
  assert.deepEqual(parseColor("#ffaa0080"), [255, 170, 0, 128]);
  for (const bad of ["ffaa00", "#ffaa0", "red", "rgb(1,2,3)", ""]) assert.equal(parseColor(bad), null, bad);
  const glass = readSprite("g", { g: "#ffaa0080" });
  assert.deepEqual(pixelAt(glass, 0, 0), [255, 170, 0, 128]);
  assert.equal(colorAt(glass, 0, 0), "#ffaa0080");
});

test("an empty line starts the next frame, and a frame of another size is reported", () => {
  const two = readSprites("kk\nyy\n\nyy\nkk", PALETTE);
  assert.equal(two.ok, true);
  assert.equal(two.text, "2 frames of 2 by 2 pixels. No problems.");
  assert.equal(two.frames.length, 2);
  assert.equal(colorAt(two.frames[0], 0, 0), "#1f2142");
  assert.equal(colorAt(two.frames[1], 0, 0), "#f2c14e");
  const uneven = readSprites("kk\nyy\n\nyyy\nkkk\n\n\nkk\nyy\nww", PALETTE);
  assert.deepEqual(uneven.problems.map((p) => [p.kind, p.frame]), [["frame-size", 2], ["frame-size", 3]]);
  assert.match(uneven.text, /Frame 2 is 3 by 2 pixels, frame 1 is 2 by 2/);
});

test("too many colours and too big a picture are reported against the limits", () => {
  assert.equal(DEFAULTS.maxColors, 16);
  const many = Object.fromEntries([..."abcdefghijklmnopq"].map((letter, i) => [letter, "#0000" + (16 + i).toString(16)]));
  assert.deepEqual(readSprites("abcdefghijklmnopq", many).problems.map((p) => p.kind), ["too-many-colors"]);
  assert.equal(readSprites("abcdefghijklmnop", many).ok, true, "16 colours are allowed");
  assert.deepEqual(readSprites("kyw", PALETTE, { maxColors: 2 }).problems.map((p) => p.kind), ["too-many-colors"]);
  // a colour the palette lists and the picture does not use is not counted
  assert.equal(readSprites("kk", PALETTE, { maxColors: 1 }).ok, true);
  assert.deepEqual(readSprites("k".repeat(65), PALETTE).problems.map((p) => p.kind), ["too-big"]);
  assert.equal(readSprites("k".repeat(64), PALETTE).ok, true);
  assert.deepEqual(readSprites("k\nk\nk", PALETTE, { maxSize: 2 }).problems.map((p) => p.kind), ["too-big"]);
});

test("nothing to read is a problem, not an empty picture", () => {
  for (const text of ["", "\n \n\t\n"]) {
    const result = readSprites(text, PALETTE);
    assert.deepEqual(result.problems.map((p) => p.kind), ["empty"]);
    assert.equal(result.frames.length, 0);
  }
});

test("readSprite stops with every problem in its message, so a broken picture never reaches the game", () => {
  assert.throws(() => readSprite(BEE.replace("kywyywyk", "kyxyywy"), PALETTE), /ragged-row[\s\S]*unknown-letter/);
  assert.throws(() => readSprite("kk\n\nyy", PALETTE), /found 2 frames/);
});

test("the dot can be another letter", () => {
  const sprite = readSprite("_k_", PALETTE, { transparent: "_" });
  assert.deepEqual(pixelAt(sprite, 0, 0), [0, 0, 0, 0]);
  assert.deepEqual(readSprites(".k.", PALETTE, { transparent: "_" }).problems.map((p) => p.kind), ["unknown-letter"]);
});

test("a picture goes to text and back without losing a pixel", () => {
  const sprite = readSprite(BEE, PALETTE);
  const text = spriteToText(sprite, PALETTE);
  assert.equal(text, "..kkkk..\n.kyyyyk.\nkywyywyk\nkyyyyyyk\n.kyyyyk.\n..kkkk..");
  assert.deepEqual(readSprite(text, PALETTE), sprite);
});

test("a picture you already have gets a palette, the most used colour first", () => {
  const sprite = readSprite(BEE, PALETTE);
  const palette = paletteFrom(sprite);
  assert.deepEqual(palette, { a: "#f2c14e", b: "#1f2142", c: "#ffffff" });
  assert.deepEqual(readSprite(spriteToText(sprite, palette), palette), sprite);
  // a colour that is not in the palette stops the writing, with its place
  assert.throws(() => spriteToText(sprite, { k: "#1f2142", y: "#f2c14e" }), /Row 3, column 3 has the colour #ffffff/);
  // a photo is not pixel art: more colours than letters
  const noisy: Pixels = { width: 70, height: 1, data: new Uint8ClampedArray(70 * 4).map((_, i) => (i % 4 === 3 ? 255 : i)) };
  assert.throws(() => paletteFrom(noisy), /more than the 62 letters/);
});

test("scaling up by a whole number turns every pixel into a square block", () => {
  const sprite = readSprite(BEE, PALETTE);
  for (const factor of [1, 2, 3, 8]) {
    const big = scaleUp(sprite, factor);
    assert.equal(big.width, 8 * factor);
    assert.equal(big.height, 6 * factor);
    for (let y = 0; y < big.height; y++) {
      for (let x = 0; x < big.width; x++) assert.deepEqual(pixelAt(big, x, y), pixelAt(sprite, Math.floor(x / factor), Math.floor(y / factor)));
    }
    for (const color of Object.values(PALETTE)) assert.equal(countOf(big, color), countOf(sprite, color) * factor * factor);
  }
  for (const bad of [2.5, 0, -1, Number.NaN]) assert.throws(() => scaleUp(sprite, bad), /whole number/, String(bad));
});

test("the SVG paints exactly the picture's pixels, with sharp edges", () => {
  const sprite = readSprite(BEE, { ...PALETTE, w: "#ffffff80" });
  const svg = spriteToSvg(sprite, 10);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="80" height="60" viewBox="0 0 8 6" shape-rendering="crispEdges"><path /);
  assert.ok(svg.includes(svgShapes(sprite)), "the file holds the same shapes svgShapes gives");
  // paint the shapes back onto a picture and compare
  const back: Pixels = { width: sprite.width, height: sprite.height, data: new Uint8ClampedArray(sprite.data.length) };
  const shapes = [...svg.matchAll(/<path fill="(#[0-9a-f]{6})"(?: fill-opacity="([\d.]+)")? d="([^"]+)"\/>/g)];
  assert.equal(shapes.length, 3, "one shape for each colour");
  assert.equal(shapes.length, svg.split("<path").length - 1, "every shape is read");
  for (const [, fill, opacity, d] of shapes) {
    const color = parseColor(fill) as number[];
    const boxes = [...d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
    assert.equal(boxes.map((b) => b[0]).join(""), d, "the shape is made of boxes one pixel high and nothing else");
    for (const [, x, y, width, back2] of boxes) {
      assert.equal(width, back2);
      for (let i = 0; i < Number(width); i++) {
        const at = (Number(y) * back.width + Number(x) + i) * 4;
        assert.equal(back.data[at + 3], 0, "no pixel is painted twice");
        back.data.set([color[0], color[1], color[2], opacity ? Math.round(Number(opacity) * 255) : 255], at);
      }
    }
  }
  assert.deepEqual(back, sprite);
  // a run of one colour is one box, so the file stays small: the top row of the bee is one box
  assert.equal([...svg.matchAll(/M\d+ 0h/g)].length, 1);
});
