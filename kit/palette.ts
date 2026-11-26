/* The palette of every picture and every playable demo on the site: one letter for one colour.
   The colours are the site's own (design "Spielplatz 2"), plus straw, wood and a night sky. A demo
   draws with these and nothing else; test/demos.test.ts holds every frame to it. */

export const PALETTE = {
  k: "#1f2142", // ink: outlines, boots, the dark of a window
  n: "#4b4e70", // slate: what is further away, stone in shade
  m: "#787b98", // grey violet: stone, metal
  e: "#c6c7e3", // light slate: metal in light, mist
  w: "#ffffff", // white
  c: "#f6f1e9", // cream
  d: "#d6cdbd", // sand: cream in shade
  y: "#f2c14e", // honey, straw, coins
  o: "#e08a2e", // amber
  r: "#c2412d", // coral: danger, hearts
  p: "#f4a3a0", // pink: coral in light
  b: "#2f62f0", // the site's blue
  u: "#2353d6", // deep blue
  s: "#9db8ff", // light blue
  a: "#eaf0ff", // the palest blue: mist, a lit window
  i: "#cfe0ff", // sky
  g: "#0f8a4c", // green
  l: "#7ccf9a", // light green
  f: "#e2f4ea", // meadow: the lightest green
  t: "#8a5a3c", // wood, earth
  h: "#5c3b28", // dark wood, deep earth
  v: "#6d4ce6", // violet: magic
  q: "#c9bbff", // light violet
  x: "#12142b", // night
  z: "#272b52", // night, a shade lighter
} as const;

export type Ink = keyof typeof PALETTE;

const cache = new Map<string, [number, number, number]>();

/** A palette letter as three numbers from 0 to 255. */
export function rgb(ink: Ink): [number, number, number] {
  let hit = cache.get(ink);
  if (!hit) {
    const hex = PALETTE[ink];
    if (!hex) throw new Error(`"${ink}" is not a letter of the palette.`);
    hit = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    cache.set(ink, hit);
  }
  return hit;
}
