/* Room camera, playable: three rooms side by side, a meadow with the hive, an orchard and a rocky
   hollow, each one screen wide, with a flower to pick in each. A door in the hollow and a door by
   the hive lead to each other. Which room the camera shows, when it slides, how long a slide takes
   and when it fades instead are this blueprint's reference code. The walk, the doors and the
   flowers are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, type Stage, block, dither, dot, draw, fill, panel, pips, rect } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const UNIT = 15; // pixels for one of the blueprint's units: a room of 16 by 9 is exactly the stage
const ROOMS = 3;
const GROUND = 112; // the row the ground's top is on, in every room
const FEET_Y = 1.5; // the height her position is told to the camera at: inside the one row of rooms
const WALK = 6; // units/s, the demo's own
const DOORS = [2, 2 * P.roomWidth + 13]; // the door by the hive and the door in the hollow, in units: each leads to the other
const FLOWERS = [9, P.roomWidth + 8, 2 * P.roomWidth + 6];
const LOOP = 495; // the autoplay's round: three rooms, the door, the fade, back by the hive

interface World {
  cam: State;
  /** Where she is, in units along the rooms. */
  x: number;
  facing: number;
  phase: number;
  tick: number;
  picked: boolean[];
  /** Ticks she has stood in a doorway since pressing up, to show her stepping through. */
  through: number;
  /** The autoplay's own count of steps over the first border and back. */
  hovers: number;
}

const roomOf = (x: number) => Math.floor(x / P.roomWidth);

/** The background of one room, drawn only where that room is on the stage. */
function room(s: Stage, index: number, left: number, tick: number): void {
  const from = Math.max(0, Math.round(left));
  const to = Math.min(W, Math.round(left + P.roomWidth * UNIT));
  if (to <= from) return;
  const sky = index === 0 ? "i" : index === 1 ? "f" : "q";
  const hill = index === 0 ? "a" : index === 1 ? "c" : "p";
  rect(s, from, 0, to - from, GROUND, sky);
  for (let x = from; x < to; x++) {
    const world = x - left + index * P.roomWidth * UNIT;
    const top = Math.round(74 + Math.sin(world / (index === 2 ? 17 : 29)) * (index === 2 ? 10 : 7) + Math.sin(world / 11) * 3);
    rect(s, x, top, 1, GROUND - top, hill);
  }
  if (index === 0) {
    for (let i = 0; i < 3; i++) {
      const cx = left + 30 + i * 80 + ((Math.floor(tick / 40) + i * 13) % 20);
      rect(s, cx, 14 + i * 9, 18, 3, "w");
      rect(s, cx + 3, 12 + i * 9, 10, 2, "w");
    }
  }
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks right through three rooms, each the size of the screen: a meadow with a hive, an orchard and a rocky hollow. Inside a room the picture stands still while she walks; at each border it slides over to the next room. In the hollow she steps through a door and the screen fades to dark and back up on the meadow.",
      de: "Eine Imkerin als Pixel Art geht nach rechts durch drei Räume, jeder so groß wie der Bildschirm: eine Wiese mit Bienenstock, ein Obstgarten und eine felsige Senke. Innerhalb eines Raums steht das Bild still, während sie geht; an jeder Grenze gleitet es zum nächsten Raum hinüber. In der Senke geht sie durch eine Tür, und das Bild wird dunkel und auf der Wiese wieder hell.",
    },
    caption: {
      en: "The camera only ever shows a whole room. She has to be 0.4 units into the next room before it moves, and then it slides over in 0.5 seconds. A door two rooms away is too far to slide: the screen fades out and in over 0.4 seconds instead.",
      de: "Die Kamera zeigt immer nur einen ganzen Raum. Sie muss 0,4 Einheiten im nächsten Raum sein, bevor die Kamera sich bewegt, und dann gleitet sie in 0,5 Sekunden hinüber. Eine Tür zwei Räume weiter ist zu weit zum Gleiten: Das Bild blendet stattdessen in 0,4 Sekunden aus und ein.",
    },
    try: {
      en: "Walk around inside a room: the picture does not move. Stop right on a border and step a little back and forth: the camera stays put, and the map at the top shows you in the next room before it goes. Go through a door: no slide across the middle room, just a fade.",
      de: "Lauf innerhalb eines Raums herum: Das Bild bewegt sich nicht. Bleib genau auf einer Grenze stehen und tritt ein wenig vor und zurück: Die Kamera bleibt, und die Karte oben zeigt dich schon im nächsten Raum, bevor sie geht. Geh durch eine Tür: Kein Gleiten durch den mittleren Raum, nur ein Ausblenden.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["up"], en: "go through a door", de: "durch eine Tür gehen" },
  ],
  posterTicks: LOOP,

  start: () => ({ cam: initialState(P, DOORS[0], FEET_Y), x: DOORS[0], facing: 1, phase: 0, tick: 0, picked: [false, false, false], through: 0, hovers: 0 }),

  step(w, input) {
    const dir = w.through > 0 ? 0 : (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    let x = Math.max(0.5, Math.min(ROOMS * P.roomWidth - 0.5, w.x + dir * WALK * TICK));
    let through = Math.max(0, w.through - 1);
    // a door: press up in it and she comes out of the other one
    const door = DOORS.findIndex((d) => Math.abs(x - d) < 0.5);
    if (door >= 0 && input.pressed.up && w.through === 0) through = 12;
    if (w.through === 1) x = DOORS[1 - DOORS.findIndex((d) => Math.abs(w.x - d) < 0.5)];
    const cam = step(w.cam, { targetX: x, targetY: FEET_Y }, P, TICK);
    const picked = w.picked.map((p, i) => p || Math.abs(x - FLOWERS[i]) < 0.4);
    // all three picked and back by the hive: they grow again
    const fresh = picked.every(Boolean) && roomOf(x) === 0 && phase(cam) === "settled" ? [false, false, false] : picked;
    // the autoplay's own count of small steps over the first border: out to 0.3 past it, back to 0.3 before it
    let hovers = w.hovers;
    if (hovers < 4 && (hovers % 2 === 0 ? x >= P.roomWidth + 0.3 : x <= P.roomWidth - 0.3) && Math.abs(x - P.roomWidth) < 1) hovers++;
    if (roomOf(x) === 2) hovers = 0;
    return { cam, x, facing: dir !== 0 ? dir : w.facing, phase: stepPhase(w.phase, dir * WALK * TICK * UNIT), tick: w.tick + 1, picked: fresh, through, hovers };
  },

  draw(w, s) {
    const camLeft = w.cam.x * UNIT - W / 2;
    fill(s, "i");
    for (let r = 0; r < ROOMS; r++) room(s, r, r * P.roomWidth * UNIT - camLeft, w.tick);
    for (let r = 0; r < ROOMS; r++) {
      const left = r * P.roomWidth * UNIT - camLeft;
      if (left > W || left + P.roomWidth * UNIT < 0) continue;
      block(s, left, GROUND, P.roomWidth * UNIT, H - GROUND, r === 2 ? "stone" : "grass", r * P.roomWidth * UNIT);
    }
    const at = (units: number) => Math.round(units * UNIT - camLeft);
    // what stands in the rooms
    draw(s, sprite("hive"), at(6), GROUND - 10);
    draw(s, sprite("tree"), at(12), GROUND - 18);
    for (const t of [19, 25, 29]) draw(s, sprite("tree"), at(t), GROUND - 18);
    for (const t of [25, 29]) draw(s, sprite("apple"), at(t) + 5, GROUND - 15);
    draw(s, sprite("rock"), at(36), GROUND - 6);
    draw(s, sprite("rock"), at(41), GROUND - 6);
    draw(s, sprite("mushroom"), at(39), GROUND - 7);
    DOORS.forEach((d) => draw(s, sprite("door", w.through > 0 && Math.abs(w.x - d) < 0.5 ? 1 : 0), at(d) - 6, GROUND - 18));
    FLOWERS.forEach((f, i) => {
      if (!w.picked[i]) draw(s, sprite("flower"), at(f) - 2, GROUND - 7);
    });
    // the borders between rooms: a post, with the margin either side marked on the ground
    for (let r = 1; r < ROOMS; r++) {
      const b = at(r * P.roomWidth);
      rect(s, b, GROUND - 10, 1, 10, "h");
      dot(s, b - Math.round(P.margin * UNIT), GROUND + 1, "y");
      dot(s, b + Math.round(P.margin * UNIT), GROUND + 1, "y");
    }
    if (w.through === 0 || w.through > 6) keeper(s, at(w.x), GROUND, { phase: w.phase, facing: w.facing, pose: w.through > 0 ? "stand" : "walk" });

    // a cut: the screen goes dark and comes back, in palette steps
    const c = w.cam.cover;
    if (c > 0.85) fill(s, "x");
    else if (c > 0.5) dither(s, 0, 0, W, H, "x");
    else if (c > 0.15) dither(s, 0, 0, W, H, "x", true);

    // the map: the three rooms, the one the camera shows in blue, and a dot for the room she is in
    panel(s, 3, 3, 62, 15);
    for (let r = 0; r < ROOMS; r++) {
      rect(s, 6 + r * 13, 6, 12, 9, r === w.cam.col ? "b" : "n");
      if (r === roomOf(w.x)) rect(s, 6 + r * 13 + 4, 8, 4, 5, "y");
    }
    pips(s, 48, 9, 3, w.picked.filter(Boolean).length, "p", "n", 2);
  },

  state: (w) => phase(w.cam),

  autoplay(_tick, w) {
    if (w.through > 0 || phase(w.cam) === "cutting") return [];
    const border = P.roomWidth;
    // at the first border: a few small steps over it and back, less than the margin
    if (w.hovers < 4 && w.x > border - 1.2 && w.x < border + 1) return w.hovers % 2 === 0 ? ["right"] : ["left"];
    // in the hollow, at the door: through it
    if (Math.abs(w.x - DOORS[1]) < 0.1) return ["up"];
    return ["right"];
  },
};
