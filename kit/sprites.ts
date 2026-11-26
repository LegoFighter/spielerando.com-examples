/* The things of the demos' world, each written as text and turned into pixels by the recipe "Pixel
   art from text", the same code the site hands out. Nothing here is drawn in an editor or made by
   an image generator, and nothing follows a figure from a game: a beekeeper, bees, beetles, and
   what a small game needs to show a rule.

   An empty line starts the next frame of an animation. `sprite("coin", 1)` is the second frame.
   A demo that needs a thing nobody has drawn yet writes it the same way, in its own file, with
   `make`. */

import { readSprites } from "../recipes/pixel-art-from-text/code.ts";
import { type Ink, PALETTE, rgb } from "./palette.ts";
import type { Pixels } from "./stage.ts";

export type { Pixels } from "./stage.ts";

/** Pixels from rows of palette letters. It stops with the recipe's own report if the text is not a well-formed picture. */
export function make(text: string): Pixels[] {
  const result = readSprites(text, PALETTE, { maxColors: 24 });
  if (!result.ok) throw new Error(result.text);
  return result.frames;
}

const TEXTS: Record<string, string> = {
  /* the beekeeper from the side without legs and arms, facing right: the code adds the limbs */
  keeper: `
....yyyy....
...yyyyyy...
...oooooo...
.yyyyyyyyyy.
...ssssss...
...sssskk...
...sssskw...
...ssssss...
...cccccc...
..bcccccc...
..bcccccc...
..bcccccc...
...cccccc...
...cccccc...
`,
  /* a coin, turning: face on, then edge on */
  coin: `
..oooo..
.oyyyyo.
oyywyyyo
oywyyyyo
oyyyyyyo
oyyyyyyo
.oyyyyo.
..oooo..

...oo...
..oyyo..
..oywo..
..oyyo..
..oyyo..
..oyyo..
..oyyo..
...oo...
`,
  /* a heart, full and empty */
  heart: `
.rr.rr.
rprrrrr
rrrrrrr
.rrrrr.
..rrr..
...r...

.nn.nn.
n..n..n
n.....n
.n...n.
..n.n..
...n...
`,
  key: `
.oo......
o..oooooo
o..o..o.o
.oo......
`,
  /* a chest, shut and open */
  chest: `
..............
..kkkkkkkkkk..
.kttttttttttk.
kttttttttttttk
ktthhhhhhhhttk
kkkkkkyykkkkkk
kttttkyykttttk
kttttkkkkttttk
kttttttttttttk
kttttttttttttk
khhhhhhhhhhhhk
kkkkkkkkkkkkkk

..kkkkkkkkkk..
.khhhhhhhhhhk.
.khhhhhhhhhhk.
kkkkkkkkkkkkkk
kyyoyywyoyyyyk
kkkkkkkkkkkkkk
kttttkyykttttk
kttttkkkkttttk
kttttttttttttk
kttttttttttttk
khhhhhhhhhhhhk
kkkkkkkkkkkkkk
`,
  crate: `
kkkkkkkkkk
khtttttthk
kthtttthtk
ktthtthttk
kttthhtttk
kttthhtttk
ktthtthttk
kthtttthtk
khtttttthk
kkkkkkkkkk
`,
  potion: `
..kkk..
..ksk..
..ksk..
.kkskk.
krrrrrk
krprrrk
krrrrrk
.krrrk.
..kkk..
`,
  gem: `
..sss..
.sbbbs.
sbwbbbs
sbbbbbs
.sbbbs.
..sbs..
...s...
`,
  apple: `
....g..
...t...
.rr.rr.
rprrrrr
rrrrrrr
rrrrrrr
.rrrrr.
..r.r..
`,
  star: `
...y...
..yyy..
yyyyyyy
.yyyyy.
.yyyyy.
yyy.yyy
yy...yy
`,
  sword: `
..e..
.eee.
.ewe.
.ewe.
.ewe.
.ewe.
.ewe.
.ewe.
ooooo
..t..
..t..
..o..
`,
  shield: `
kkkkkkkkk
kbbbsbbbk
kbbbsbbbk
kbbbsbbbk
ksssssssk
kbbbsbbbk
kbbbsbbbk
.kbbsbbk.
..kbsbk..
...kkk...
`,
  /* a beetle that walks along the ground, facing right: two steps */
  beetle: `
...kkkkkk...
..krrrrrrk..
.krrprrrrrkk
.krrrrrkrrwk
.krrrrrkrrrk
..kkkkkkkkk.
..k..k..k...
.k..k..k....

...kkkkkk...
..krrrrrrk..
.krrprrrrrkk
.krrrrrkrrwk
.krrrrrkrrrk
..kkkkkkkkk.
...k..k..k..
....k..k..k.
`,
  /* a wasp in the air, facing right: wings up, wings down */
  wasp: `
....sss....
...sssss...
.kykykykkk.
kkykykykwkk
.kykykykkk.
...........
...........

...........
...........
.kykykykkk.
kkykykykwkk
.kykykykkk.
...sssss...
....sss....
`,
  /* a bee from the side, small, facing right: for swarms and for things that fly along */
  bee: `
..ss..
.kyky.
kykywk
.kyky.

......
.kyky.
kykywk
.ssky.
`,
  tree: `
.....gggggg.....
...gggggggggg...
..gglggggggggg..
.gggggggglggggg.
.gggggggggggggg.
gggglggggggggggg
gggggggggggglggg
.gggggggggggggg.
.ggggglgggggggg.
..gggggggggggg..
...gggggggggg...
.....gggggg.....
.......tt.......
.......tt.......
......htt.......
.......tt.......
.......tt.......
.......tt.......
`,
  bush: `
...gggggg...
.gglggggggg.
gggggggglggg
gggggggggggg
.gggggggggg.
`,
  flower: `
.p.p.
ppypp
.p.p.
..g..
.lg..
..gl.
..g..
`,
  /* a torch, its flame leaning one way and the other */
  torch: `
..o..
.oyo.
.oyo.
oyyyo
.oyo.
.kkk.
..t..
..t..
..t..
..t..

.o...
.oo..
.oyo.
oyyyo
.oyo.
.kkk.
..t..
..t..
..t..
..t..
`,
  /* a door, shut and open */
  door: `
kkkkkkkkkkkk
khhhhhhhhhhk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
khttttttyyhk
khttttttyyhk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
khtttttttthk
kkkkkkkkkkkk

kkkkkkkkkkkk
khhhhhhhhhhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khxxxxxxxxhk
khzzzzzzzzhk
kkkkkkkkkkkk
`,
  jar: `
.kkkkkk.
.kddddk.
kkkkkkkk
kyyyyyyk
kywyyyyk
kyyyyyyk
kyyyyyyk
kyyyyyyk
.kkkkkk.
`,
  hive: `
.....yyyy.....
...yyyyyyyy...
..oooooooooo..
.yyyyyyyyyyyy.
.oooooooooooo.
yyyyyyyyyyyyyy
oooooooooooooo
yyyyyykkyyyyyy
ooooookkoooooo
yyyyyykkyyyyyy
`,
  mushroom: `
..rrr..
.rwrrr.
rrrrwrr
rrrrrrr
..ccc..
..ccc..
..ccc..
`,
  rock: `
...mmmm...
.mmmemmmm.
mmemmmmmmm
mmmmmmnmmm
mmnmmmmmmn
nnnnnnnnnn
`,
  spikes: `
..e...e.
.eme.eme
.eme.eme
emmmemmm
`,
  /* a flag on a pole: recolour the cloth to show that a checkpoint was taken */
  flag: `
k.......
krrrrr..
krrrrrr.
krrrrr..
k.......
k.......
k.......
k.......
k.......
k.......
k.......
k.......
`,
  /* an arrow pointing up: turn it for the other directions */
  arrow: `
..k..
.kkk.
kkkkk
..k..
..k..
`,
  bolt: `
...yy
..yy.
.yyy.
yyyyy
..yy.
.yy..
yy...
`,
  drop: `
..s..
..s..
.sbs.
sbwbs
sbbbs
.sss.
`,
  lock: `
.kkkkk.
.k...k.
.k...k.
kkkkkkk
kyyyyyk
kyykyyk
kyykyyk
kkkkkkk
`,
  bomb: `
.....o..
....t...
..kkkk..
.kkkkkk.
kkwkkkkk
kkkkkkkk
kkkkkkkk
.kkkkkk.
..kkkk..
`,
  /* a small cloud of dust or smoke: thin, then thinner */
  puff: `
..ee..
.eeee.
eeeeee
.eeee.

......
.e..e.
..ee..
.e..e.
`,
};

const built = new Map<string, Pixels[]>();

/** Every name `sprite` knows. */
export const SPRITE_NAMES = Object.keys(TEXTS);

/** A thing of the world by its name, and for an animation the frame, which wraps around. */
export function sprite(name: string, frameIndex = 0): Pixels {
  let frames = built.get(name);
  if (!frames) {
    if (!(name in TEXTS)) throw new Error(`There is no sprite "${name}". The names are: ${SPRITE_NAMES.join(", ")}.`);
    frames = make(TEXTS[name]);
    built.set(name, frames);
  }
  return frames[((Math.floor(frameIndex) % frames.length) + frames.length) % frames.length];
}

/** The same picture with some colours swapped, by palette letter: a red flag turned green, a second beekeeper in a pink jacket. */
export function recolor(picture: Pixels, swaps: Partial<Record<Ink, Ink>>): Pixels {
  const pairs = Object.entries(swaps).map(([from, to]) => [rgb(from as Ink), rgb(to as Ink)] as const);
  const data = picture.data.slice();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    for (const [from, to] of pairs) {
      if (data[i] === from[0] && data[i + 1] === from[1] && data[i + 2] === from[2]) {
        data[i] = to[0];
        data[i + 1] = to[1];
        data[i + 2] = to[2];
        break;
      }
    }
  }
  return { width: picture.width, height: picture.height, data };
}

/** The same picture turned by quarter turns, clockwise: an arrow that points up made to point right. */
export function turned(picture: Pixels, quarters: number): Pixels {
  const n = ((quarters % 4) + 4) % 4;
  const out: Pixels = n % 2 === 1 ? { width: picture.height, height: picture.width, data: new Uint8ClampedArray(picture.data.length) } : { width: picture.width, height: picture.height, data: new Uint8ClampedArray(picture.data.length) };
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      const tx = n === 0 ? x : n === 1 ? picture.height - 1 - y : n === 2 ? picture.width - 1 - x : y;
      const ty = n === 0 ? y : n === 1 ? x : n === 2 ? picture.height - 1 - y : picture.width - 1 - x;
      const from = (y * picture.width + x) * 4;
      const to = (ty * out.width + tx) * 4;
      out.data[to] = picture.data[from];
      out.data[to + 1] = picture.data[from + 1];
      out.data[to + 2] = picture.data[from + 2];
      out.data[to + 3] = picture.data[from + 3];
    }
  }
  return out;
}
