/* Health regeneration, playable: a wild nest in an old tree has honeycomb, and its bees sting. The
   beekeeper cuts comb, gets stung, and walks back to her bench to recover. How much health a sting
   takes, how long she must go without one before healing starts, how the healing eases in and that
   it never brings her back from zero are this blueprint's reference code (step, phase). The tree,
   the bees, the one that follows her and the start over after she is down are the demo's own. */

import { type Demo, TICK } from "../../kit/demo.ts";
import { keeper, stepPhase } from "../../kit/figure.ts";
import { sprite } from "../../kit/sprites.ts";
import { H, W, bar, block, digits, disc, dot, draw, line, panel, rect, sky } from "../../kit/stage.ts";
import { DEFAULT_PARAMS, type State, initialState, phase, step } from "./reference.ts";

const P = DEFAULT_PARAMS;
const GROUND = 108;
const BENCH = 70;
const TREE = 170;
const ZONE = 26; // this close to the nest, its bees sting
const STING = 15;
const STING_EVERY = 45;
const COMB_TICKS = 60; // holding the knife this long cuts a piece of comb
const SPEED = 2;
const DOWN_TICKS = 150; // how long she lies before the round starts over

interface World {
  body: State;
  x: number;
  facing: number;
  walk: number;
  moving: boolean;
  tick: number;
  /** Ticks she has been in the nest's reach, for the rhythm of the stings. */
  near: number;
  cutting: number;
  combs: number;
  /** The bee that follows her out: where it is, or null. */
  chaser: { x: number; y: number; home: boolean } | null;
  pop: { value: number; left: number };
  downFor: number;
  fresh: boolean;
}

function begin(): World {
  return { body: initialState(P), x: BENCH, facing: 1, walk: 0, moving: false, tick: 0, near: 0, cutting: 0, combs: 0, chaser: null, pop: { value: 0, left: 0 }, downFor: 0, fresh: false };
}

export const demo: Demo<World> = {
  about: {
    alt: {
      en: "A pixel art beekeeper walks from her bench to an old hollow tree with a wild bees' nest, cuts honeycomb and is stung, so her health bar drops. She walks back, a bee follows her and stings once more, and a small clock next to the heart starts again from full. Only when the clock has run out do green sparks rise over her and the bar climbs, slowly at first.",
      de: "Eine Imkerin als Pixel Art geht von ihrer Bank zu einem alten hohlen Baum mit einem wilden Bienennest, schneidet Wabe heraus und wird gestochen, ihr Lebensbalken sinkt. Sie geht zurück, eine Biene folgt ihr und sticht noch einmal, und eine kleine Uhr neben dem Herz beginnt wieder von vorn. Erst wenn die Uhr abgelaufen ist, steigen grüne Funken über ihr auf, und der Balken klettert, erst langsam.",
    },
    caption: {
      en: "Healing starts only after 4 seconds without a sting, and every sting starts those 4 seconds again. Then it eases in over 1.5 seconds up to 12 a second until the bar is full. At zero nothing heals her: the round starts over.",
      de: "Die Heilung beginnt erst nach 4 Sekunden ohne Stich, und jeder Stich startet diese 4 Sekunden neu. Dann läuft sie über 1,5 Sekunden an bis auf 12 pro Sekunde, bis der Balken voll ist. Bei null heilt sie nichts mehr: Die Runde beginnt von vorn.",
    },
    try: {
      en: "Cut one comb, walk back and watch the clock by the heart: let the bee that follows you catch you and the clock jumps back to full. Stand still for 4 seconds and the bar starts to climb, slowly at first. Stay at the nest until zero: waiting does not bring you back.",
      de: "Schneid eine Wabe, geh zurück und schau auf die Uhr neben dem Herz: Lass dich von der Biene, die dir folgt, erwischen, und die Uhr springt wieder auf voll. Bleib 4 Sekunden stehen, und der Balken beginnt zu steigen, erst langsam. Bleib am Nest bis null: Warten bringt dich nicht zurück.",
    },
  },
  controls: [
    { buttons: ["left", "right"], en: "walk", de: "gehen" },
    { buttons: ["a"], en: "cut comb, hold", de: "Wabe schneiden, halten" },
  ],
  posterTicks: 720,

  start: begin,

  step(w, input) {
    const tick = w.tick + 1;
    if (phase(w.body, P) === "down") {
      // down: the reference keeps her at zero whatever happens; after a while the demo starts the round over
      const body = step(w.body, { damage: 0, heal: 0 }, P, TICK);
      if (w.downFor + 1 >= DOWN_TICKS) return { ...begin(), tick, fresh: true };
      return { ...w, body, tick, downFor: w.downFor + 1, chaser: null, moving: false, fresh: false, pop: { ...w.pop, left: Math.max(0, w.pop.left - 1) } };
    }
    const cuttingNow = input.held.a && Math.abs(w.x - TREE) < ZONE;
    const move = cuttingNow ? 0 : (input.held.right ? 1 : 0) - (input.held.left ? 1 : 0);
    const x = Math.max(20, Math.min(TREE + 30, w.x + move * SPEED));
    const inReach = Math.abs(x - TREE) < ZONE;
    const near = inReach ? w.near + 1 : 0;
    let damage = inReach && near % STING_EVERY === 10 ? STING : 0;

    // when she leaves the nest's reach, one bee follows her for a while and stings if it catches her
    let chaser = w.chaser ? { ...w.chaser } : null;
    if (!chaser && w.near > 0 && !inReach) chaser = { x: TREE - 6, y: GROUND - 30, home: false };
    if (chaser) {
      const tx = chaser.home ? TREE : x;
      const ty = chaser.home ? GROUND - 30 : GROUND - 20;
      const dx = tx - chaser.x;
      const dy = ty - chaser.y;
      const far = Math.hypot(dx, dy);
      if (!chaser.home && far < 3) {
        damage += STING;
        chaser.home = true;
      } else if (chaser.home && far < 3) chaser = null;
      if (chaser) {
        const speed = chaser.home ? 2 : 1.8;
        chaser.x += (dx / Math.max(1, far)) * speed;
        chaser.y += (dy / Math.max(1, far)) * speed;
        if (!chaser.home && Math.abs(chaser.x - TREE) > 120) chaser.home = true;
      }
    }

    const body = step(w.body, { damage, heal: 0 }, P, TICK);
    let cutting = cuttingNow ? w.cutting + 1 : 0;
    let combs = w.combs;
    if (cutting >= COMB_TICKS) {
      combs++;
      cutting = 0;
    }
    const pop = body.hurt > 0 ? { value: -Math.round(body.hurt), left: 40 } : { ...w.pop, left: Math.max(0, w.pop.left - 1) };
    return { body, x, facing: move !== 0 ? move : w.facing, walk: stepPhase(w.walk, move * SPEED), moving: move !== 0, tick, near, cutting, combs, chaser, pop, downFor: 0, fresh: false };
  },

  draw(w, s) {
    sky(s, "meadow", w.tick / 50);
    // the old tree with the nest in its hollow, at the height of her hands
    for (const [dx, dy, r] of [[-16, -66, 14], [0, -76, 15], [16, -64, 14], [-4, -58, 12], [26, -54, 9], [-26, -52, 9]]) disc(s, TREE + dx, GROUND + dy, r, "g");
    for (let i = 0; i < 14; i++) dot(s, TREE - 30 + Math.floor((i * 53) % 60), GROUND - 84 + ((i * 11) % 34), "l");
    rect(s, TREE - 8, GROUND - 52, 18, 52, "t");
    rect(s, TREE - 8, GROUND - 52, 3, 52, "h");
    rect(s, TREE + 6, GROUND - 46, 2, 36, "h");
    rect(s, TREE - 5, GROUND - 34, 12, 14, "h");
    draw(s, sprite("hive"), TREE - 6, GROUND - 32);
    // the bench with a smoker, where she rests
    rect(s, BENCH - 14, GROUND - 7, 28, 2, "t");
    rect(s, BENCH - 12, GROUND - 5, 2, 5, "h");
    rect(s, BENCH + 10, GROUND - 5, 2, 5, "h");
    block(s, 0, GROUND, W, H - GROUND, "grass");
    draw(s, sprite("flower"), 110, GROUND - 7);
    draw(s, sprite("flower"), 20, GROUND - 7);

    // the nest's bees, buzzing round it, more of them while she is close
    const swarm = w.near > 0 ? 7 : 3;
    for (let i = 0; i < swarm; i++) {
      const a = w.tick / (14 + i) + i * 2.1;
      const r = w.near > 0 ? 14 + (i % 3) * 5 : 9;
      draw(s, sprite("bee", Math.floor(w.tick / 3) + i), TREE - 2 + Math.cos(a) * r, GROUND - 30 + Math.sin(a * 1.3) * (r * 0.7), { flip: Math.sin(a) > 0 });
    }
    if (w.chaser) draw(s, sprite("bee", Math.floor(w.tick / 3)), w.chaser.x - 3, w.chaser.y - 2, { flip: w.chaser.home ? false : w.chaser.x > w.x });

    const now = phase(w.body, P);
    if (now === "down") keeper(s, w.x, GROUND, { pose: "crouch", facing: w.facing, colors: { c: "d", y: "m", o: "n", s: "e", b: "n", u: "n" } });
    else keeper(s, w.x, GROUND, { phase: w.walk, facing: w.facing, pose: w.moving ? "walk" : "stand", arm: w.cutting > 0 ? 2.4 + Math.sin(w.tick / 3) * 0.4 : undefined });
    if (w.cutting > 0) bar(s, Math.round(w.x) - 7, GROUND - 32, 14, 4, w.cutting / COMB_TICKS, "y");

    // healing: green sparks over her, as many as the reference gave back this tick allows
    if (w.body.regained > 0) {
      const strength = w.body.regained / (P.regenRate * TICK);
      for (let i = 0; i < 4; i++) {
        if (i / 4 >= strength) break;
        const age = (w.tick * 1 + i * 11) % 30;
        const sx = Math.round(w.x) - 6 + ((i * 5) % 13);
        rect(s, sx, GROUND - 26 - age, 1, 3, "g");
        rect(s, sx - 1, GROUND - 25 - age, 3, 1, "g");
      }
    }
    if (w.pop.left > 0) digits(s, String(w.pop.value), Math.round(w.x) - 5, GROUND - 38 - Math.floor((40 - w.pop.left) / 6), "r");

    // health, and the clock of the wait before healing starts
    panel(s, 3, 3, 116, 16);
    draw(s, sprite("heart", now === "down" ? 1 : 0), 6, 8);
    bar(s, 16, 7, 62, 8, w.body.health / P.maxHealth, now === "heal" ? "g" : "r");
    digits(s, Math.ceil(w.body.health), 82, 9, "k");
    // the wait: a dial that is full right after a sting and runs out before healing may start
    const cx = 108;
    const cy = 11;
    disc(s, cx, cy, 6, "k");
    disc(s, cx, cy, 5, "w");
    const left = w.body.delayLeft / P.regenDelay;
    for (let r = 1; r <= 4; r++) for (let i = 0; i < 32; i++) {
      if (i / 32 >= left) break;
      const a = -Math.PI / 2 + (i / 32) * Math.PI * 2;
      dot(s, cx + Math.cos(a) * r, cy + Math.sin(a) * r, "o");
    }
    line(s, cx, cy, cx, cy - 5, "k");
    // combs cut
    panel(s, W - 36, 3, 33, 14);
    draw(s, sprite("jar"), W - 32, 5);
    digits(s, w.combs, W - 20, 8, "k");
  },

  state: (w) => phase(w.body, P),
  restarted: (w) => w.fresh,

  autoplay(tick, w) {
    // to the nest, cut one comb, back to the bench, and rest until the bar is full
    if (tick < 10) return [];
    if (w.combs === 0 && Math.abs(w.x - TREE) >= 2) return ["right"];
    if (w.combs === 0) return ["a"];
    if (w.x > BENCH) return ["left"];
    return [];
  },
};
