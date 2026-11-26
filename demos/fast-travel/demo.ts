/* Fast travel, playable: a map of the valley with five places, seen from above. Which places are
   known, what a journey costs, when it is refused, the fade and the wait after arriving are this
   blueprint's reference code (its `reduce` and `cost`). The map, the walking, the wasps that make a
   fight and the honey sold at the market are the demo's own.

   One thing the reference does not cover: it has no action for walking. `discover` makes a place
   known but leaves `here` where the last journey ended, so a player who walked on would be priced
   from the wrong place, and a trip back to where the last journey ended would be ignored as a trip
   to where she stands. The demo therefore moves `here` itself when she stands at a known place. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { recolor, sprite } from "../../kit/sprites.ts";
import { H, W, bar, digits, digitsWidth, disc, dither, dot, draw, fill, panel, rect, ring, scatter } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type Spot, type State, cost, initialState, phase, reduce } from "./reference.ts";

/** The places, a pixel of the map for a unit of distance. */
const SPOTS: Spot[] = [
  { id: "home", x: 24, y: 104 },
  { id: "meadow", x: 78, y: 62 },
  { id: "orchard", x: 146, y: 106 },
  { id: "lake", x: 200, y: 50 },
  { id: "market", x: 210, y: 116 },
];
const ICON: Record<string, string> = { home: "hive", meadow: "flower", orchard: "apple", lake: "drop", market: "jar" };
const ROADS: [string, string][] = [["home", "meadow"], ["meadow", "lake"], ["meadow", "orchard"], ["home", "orchard"], ["orchard", "market"], ["lake", "market"]];
const AT = 6; // she stands at a place within this many pixels of it
const SPEED = 1.5; // pixels a tick along each way: the demo's own
const SWARM = { x: 96, y: 100, reach: 18 }; // wasps: inside their reach is a fight
const SALE = 20; // coins for the honey she sells at the market
const FADE_IN = 24; // ticks the picture takes to come back after arriving: the demo's own

interface World {
  trip: State;
  tick: number;
  x: number;
  y: number;
  facing: number;
  walk: number;
  /** The place the next journey goes to, by its index. */
  pick: number;
  /** Ticks since she arrived by a journey, for the picture to come back. */
  since: number;
  /** Ticks left to show that a press was refused. */
  refused: number;
  /** Where the running journey started, for the line on the map. */
  from: { x: number; y: number };
  atMarket: boolean;
}

const spot = (id: string) => SPOTS.find((p) => p.id === id) ?? SPOTS[0];
const standingAt = (x: number, y: number) => SPOTS.find((p) => Math.hypot(p.x - x, p.y - y) <= AT);

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art map of a valley seen from above, with five places joined by paths: the hives, a meadow, an orchard, a lake and a market. The beekeeper walks the long way to the lake, which lights up as she arrives, then travels home behind a dark fade for the full price. Back home, a bar runs down before the next trip, and in a swarm of wasps a trip is refused.",
      de: "Eine Pixel-Art-Karte eines Tals von oben, mit fünf Orten, die Wege verbinden: die Bienenstöcke, eine Wiese, ein Obstgarten, ein See und ein Markt. Die Imkerin geht den langen Weg zum See, der aufleuchtet, als sie ankommt, und reist dann hinter einer dunklen Blende zum vollen Preis nach Hause. Zu Hause läuft ein Balken herunter, bevor die nächste Reise geht, und in einem Wespenschwarm wird eine Reise abgelehnt.",
    },
    caption: {
      en: "Only places she has stood at can be picked. A trip costs 5 coins plus 0.2 for every unit of distance, never more than 40, and is paid when the 1.2 second fade starts. For 8 seconds after arriving, and in a fight, the next trip is refused.",
      de: "Wählen lassen sich nur Orte, an denen sie schon stand. Eine Reise kostet 5 Münzen plus 0,2 je Einheit Entfernung, nie mehr als 40, und wird bezahlt, wenn die Blende von 1,2 Sekunden beginnt. 8 Sekunden nach der Ankunft und in einem Kampf wird die nächste Reise abgelehnt.",
    },
    try: {
      en: "Pick a grey place you have not been to: the trip is refused and the coins stay. Walk to the lake and travel home: the price is the ceiling of 40, however far. Press travel again during the fade or while the bar runs down: refused, paid only once. Stand among the wasps: refused until you walk out.",
      de: "Wähl einen grauen Ort, an dem du noch nicht warst: Die Reise wird abgelehnt, die Münzen bleiben. Geh zum See und reise nach Hause: Der Preis ist die Obergrenze von 40, egal wie weit. Drück während der Blende oder während der Balken läuft noch mal Reisen: abgelehnt, nur einmal bezahlt. Stell dich zu den Wespen: abgelehnt, bis du hinausgehst.",
    },
  },
  controls: [
    { buttons: ["left", "right", "up", "down"], en: "walk", de: "gehen" },
    { buttons: ["b"], en: "pick a place", de: "Ort wählen" },
    { buttons: ["a"], en: "travel there", de: "dorthin reisen" },
  ],
  posterTicks: 720,

  start: () => {
    const home = SPOTS[0];
    return { trip: initialState(DEFAULT_PARAMS, SPOTS, 100), tick: 0, x: home.x, y: home.y, facing: 1, walk: 0, pick: 0, since: 99, refused: 0, from: { x: home.x, y: home.y }, atMarket: false };
  },

  step(w, input) {
    const tick = w.tick + 1;
    let trip = w.trip;
    let { x, y, facing, walk, pick, from, atMarket } = w;
    let refused = Math.max(0, w.refused - 1);
    const carried = trip.to !== null;

    // walking, except while she is being carried
    if (!carried) {
      const dx = (input.held.right ? SPEED : 0) - (input.held.left ? SPEED : 0);
      const dy = (input.held.down ? SPEED : 0) - (input.held.up ? SPEED : 0);
      x = Math.max(8, Math.min(W - 8, x + dx));
      y = Math.max(30, Math.min(H - 4, y + dy));
      if (dx !== 0) facing = Math.sign(dx);
      walk = stepPhase(walk, Math.hypot(dx, dy));
    }
    if (input.pressed.b) pick = (pick + 1) % SPOTS.length;
    if (input.pressed.a) {
      const before = trip;
      trip = reduce(trip, { type: "travel", to: SPOTS[pick].id }, DEFAULT_PARAMS);
      if (trip.outcome === "refused") refused = 30;
      if (trip.to !== null && before.to === null) from = { x, y };
    }

    // standing at a place makes it known, and makes it where she is
    const at = carried ? undefined : standingAt(x, y);
    if (at) {
      trip = reduce(trip, { type: "discover", id: at.id }, DEFAULT_PARAMS);
      if (trip.known.includes(at.id) && trip.here !== at.id && trip.to === null) trip = { ...trip, here: at.id };
    }
    // the honey sells when she comes to the market
    const nowAtMarket = at?.id === "market";
    if (nowAtMarket && !atMarket) trip = reduce(trip, { type: "earn", coins: SALE }, DEFAULT_PARAMS);
    atMarket = nowAtMarket;
    // among the wasps it is a fight
    trip = reduce(trip, { type: "danger", on: Math.hypot(x - SWARM.x, y - SWARM.y) < SWARM.reach }, DEFAULT_PARAMS);

    const wasCarried = trip.to !== null;
    trip = reduce(trip, { type: "tick", dt: TICK }, DEFAULT_PARAMS);
    let since = Math.min(99, w.since + 1);
    if (wasCarried && trip.to === null) {
      // arrived: she is where the reference says
      const there = spot(trip.here);
      x = there.x;
      y = there.y;
      since = 0;
    }
    return { trip, tick, x, y, facing, walk, pick, since, refused, from, atMarket };
  },

  draw(w, s) {
    const t = w.trip;
    // the valley from above
    fill(s, "f");
    for (let i = 0; i < 140; i++) dot(s, Math.floor(scatter(i + 900) * W), Math.floor(scatter(i + 1300) * H), i % 3 === 0 ? "g" : "l");
    disc(s, 222, 34, 22, "s");
    disc(s, 222, 34, 19, "b");
    for (let i = 0; i < 4; i++) rect(s, 210 + i * 6, 28 + (i % 2) * 8, 3, 1, "s");
    for (const [tx, ty] of [[46, 40], [120, 58], [176, 82], [30, 70], [156, 40]]) draw(s, sprite("tree"), tx - 8, ty - 18);
    for (const [a, b] of ROADS) {
      const p = spot(a);
      const q = spot(b);
      const n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 4);
      for (let i = 0; i <= n; i++) rect(s, p.x + ((q.x - p.x) * i) / n, p.y + ((q.y - p.y) * i) / n, 2, 2, "d");
    }
    // the places: grey until she has stood there, with the picked one ringed
    for (const p of SPOTS) {
      const known = t.known.includes(p.id);
      disc(s, p.x, p.y, 7, known ? "c" : "e");
      ring(s, p.x, p.y, 7, known ? "t" : "m");
      const icon = sprite(ICON[p.id]);
      draw(s, known ? icon : recolor(icon, { y: "m", o: "n", r: "m", p: "e", g: "m", l: "e", t: "n", k: "n", s: "m", b: "n", w: "e", c: "m", d: "m" }), p.x - Math.floor(icon.width / 2), p.y - Math.floor(icon.height / 2));
    }
    const target = SPOTS[w.pick];
    ring(s, target.x, target.y, 10 + (Math.floor(w.tick / 10) % 2), "v", true);
    // the wasps and the reach of their fight
    ring(s, SWARM.x, SWARM.y, SWARM.reach, "r", true);
    for (let i = 0; i < 3; i++) draw(s, sprite("wasp", Math.floor(w.tick / 4) + i), SWARM.x - 5 + Math.cos(w.tick / 14 + i * 2.1) * 8, SWARM.y - 4 + Math.sin(w.tick / 9 + i * 2.1) * 5, { flip: Math.cos(w.tick / 14 + i * 2.1) > 0 });

    keeper(s, w.x, w.y + 4, { phase: w.walk, facing: w.facing, pose: "walk" });
    if (w.refused > 0) digits(s, "x", Math.round(w.x) - 1, w.y - 26, "r");

    // the fade: darker as the journey runs, then the picture comes back at the new place
    const now = phase(t);
    if (now === "fading") {
      const p = 1 - t.fadeLeft / DEFAULT_PARAMS.fadeTime;
      if (p > 0.66) fill(s, "x");
      else dither(s, 0, 0, W, H, "x", p < 0.33);
      const to = spot(t.to ?? t.here);
      for (let i = 0; i <= 30; i++) {
        if (i / 30 > p + 0.05) break;
        dot(s, w.from.x + (to.x - w.from.x) * (i / 30), w.from.y + (to.y - w.from.y) * (i / 30) - Math.sin((Math.PI * i) / 30) * 20, "y");
      }
      ring(s, to.x, to.y, 8, "y");
    } else if (w.since < FADE_IN) dither(s, 0, 0, W, H, "x", w.since > FADE_IN / 2);

    // coins, the picked place and its price from here, and what holds the next trip back
    panel(s, 3, 3, 120, 15);
    draw(s, sprite("coin", 0), 6, 6);
    digits(s, t.coins, 16, 8, "k");
    const pic = sprite(ICON[target.id]);
    draw(s, t.known.includes(target.id) ? pic : recolor(pic, { y: "m", o: "n", r: "m", p: "e", g: "m", l: "e", t: "n", k: "n", s: "m", b: "n", w: "e" }), 38, 4 + Math.max(0, 6 - Math.floor(pic.height / 2)) - 2);
    if (target.id !== t.here) {
      const price = cost(t.spots, t.here, target.id, DEFAULT_PARAMS);
      const text = `${price}`;
      digits(s, text, 50, 8, price > t.coins || !t.known.includes(target.id) ? "r" : "k");
      if (price >= DEFAULT_PARAMS.maxCost) digits(s, "!", 50 + digitsWidth(text) + 2, 8, "o");
    }
    if (now === "cooling") {
      bar(s, 66, 7, 40, 6, t.waitLeft / DEFAULT_PARAMS.cooldown, "s");
      digits(s, Math.ceil(t.waitLeft - 1e-9), 109, 8, "k");
    } else if (now === "blocked") {
      draw(s, sprite("wasp", 0), 70, 7);
      digits(s, "x", 84, 8, "r");
    } else if (now === "ready") draw(s, sprite("star"), 70, 6);
  },

  state: (w) => phase(w.trip),

  autoplay(tick, w) {
    const t = w.trip;
    const toward = (p: { x: number; y: number }) => {
      const out: ("left" | "right" | "up" | "down")[] = [];
      if (p.x - w.x > 0.8) out.push("right");
      if (w.x - p.x > 0.8) out.push("left");
      if (p.y - w.y > 0.8) out.push("down");
      if (w.y - p.y > 0.8) out.push("up");
      return out;
    };
    const tap = (at: number, button: "a" | "b") => tick >= at && tick < at + 4;
    // the long way to the lake, past the meadow
    if (!t.known.includes("lake")) return toward(t.known.includes("meadow") ? spot("lake") : spot("meadow"));
    // home in one journey; two more presses while it runs are refused
    if (t.here === "lake" && t.to === null) return ["a"];
    if (t.to !== null) return tick % 20 < 3 ? ["a"] : [];
    // at home: pick the meadow, a press during the wait is refused
    if (tap(210, "b")) return ["b"];
    if (tap(225, "a")) return ["a"];
    // into the wasps, a press that is refused there, and back home
    if (tick >= 240 && tick < 290) return toward({ x: SWARM.x - 4, y: SWARM.y });
    if (tap(300, "a")) return ["a"];
    if (tick >= 320 && tick < 400) return toward(spot("home"));
    // look at the prices: the orchard is grey and refused, the lake costs the ceiling; back to home
    for (const at of [400, 460, 520, 560]) if (tap(at, "b")) return ["b"];
    if (tap(430, "a")) return ["a"];
    return [];
  },
};
