/* The beekeeper as a figure that walks, jumps, crouches and climbs. Only her body from the hip up
   is a drawing (sprites.ts). Legs, boots and arms are placed for every frame by the site's own
   recipes: "Walk cycle" says where the feet are, "Arm and leg reach" where the knees go. Driven by
   the distance she has moved, her feet do not slide. */

import { solveReach } from "../recipes/arm-and-leg-reach/code.ts";
import { advance, walkPose } from "../recipes/walk-cycle/code.ts";
import type { Ink } from "./palette.ts";
import { recolor, sprite } from "./sprites.ts";
import { type Pixels, type Stage, dot, draw, line, newStage, rect } from "./stage.ts";

export const WALK = { stride: 16, groundShare: 0.6, stepHeight: 3, bob: 1, armSwing: 0.6 };

export type Pose = "walk" | "stand" | "air" | "crouch" | "climb";

export interface Figure {
  /** The moment of the walk cycle, 0 to 1. Move it on with `stepPhase`. */
  phase?: number;
  /** 1 looks right, -1 looks left. */
  facing?: number;
  pose?: Pose;
  /** Colours swapped by palette letter, for a second figure: { c: "p" } gives a pink jacket. */
  colors?: Partial<Record<Ink, Ink>>;
  /** Raises the near arm, in radians from hanging down: a wave, a throw, a block. */
  arm?: number;
}

/** The walk cycle's moment after the figure moved `pixels` over the ground. */
export const stepPhase = (phase: number, pixels: number) => advance(phase, Math.abs(pixels), WALK);

const FRAME_W = 28;
const FRAME_H = 28;
const FEET = 25; // the row of the frame the boots stand in
const frames = new Map<string, Pixels>();

function build(pose: Pose, phase: number, colors: Partial<Record<Ink, Ink>>, armOverride: number | undefined): Pixels {
  const f = newStage(FRAME_W, FRAME_H);
  const ink = (letter: Ink): Ink => colors[letter] ?? letter;
  const hipX = FRAME_W / 2;
  const walk = walkPose(phase, WALK);
  let hipHeight = 7;
  let bob = 0;
  let left = { x: 1.5, height: 0 };
  let right = { x: -1.5, height: 0 };
  let swing = 0;
  if (pose === "stand") hipHeight = 8;
  if (pose === "walk") {
    left = walk.left;
    right = walk.right;
    bob = Math.round(walk.bob);
    swing = walk.armSwing;
  } else if (pose === "air") {
    left = { x: 2.5, height: 2.5 };
    right = { x: -2, height: 1 };
    swing = -0.9;
  } else if (pose === "crouch") {
    hipHeight = 3;
    left = { x: 3, height: 0 };
    right = { x: -3, height: 0 };
    swing = 0.3;
  } else if (pose === "climb") {
    const up = Math.sin(phase * Math.PI * 2);
    left = { x: 1.5, height: 2 + up * 2 };
    right = { x: -1.5, height: 2 - up * 2 };
    swing = Math.PI - 0.5 + up * 0.3;
  }
  const hipY = FEET - hipHeight - bob;
  const limb = (foot: { x: number; height: number }, color: Ink, boot: Ink) => {
    const target = { x: hipX + foot.x, y: FEET - foot.height };
    // a knee points the way the figure looks: of the two ways the leg can fold, take that one
    const folds = [1, -1].map((bend) => solveReach({ x: hipX, y: hipY }, target, 4.1, 4.1, { bend }));
    const leg = folds[0].joint.x >= folds[1].joint.x ? folds[0] : folds[1];
    for (const dx of [0, 1]) {
      line(f, hipX - 1 + dx, hipY, leg.joint.x - 1 + dx, leg.joint.y, color);
      line(f, leg.joint.x - 1 + dx, leg.joint.y, leg.end.x - 1 + dx, leg.end.y - 1, color);
    }
    rect(f, Math.round(leg.end.x) - 1, Math.round(leg.end.y), 3, 1, boot);
  };
  const arm = (angle: number, color: Ink, glove: Ink) => {
    const sx = hipX - 0.5;
    const sy = hipY - 5;
    const ex = sx + Math.sin(angle) * 4;
    const ey = sy + Math.cos(angle) * 4;
    line(f, sx, sy, ex, ey, color);
    dot(f, ex, ey, glove);
  };
  const body = Object.keys(colors).length > 0 ? recolor(sprite("keeper"), colors) : sprite("keeper");
  // what is further from the viewer first: the far arm and leg, then the body, then the near ones
  arm(-swing, ink("d"), ink("o"));
  limb(right, ink("u"), "n");
  draw(f, body, Math.round(hipX) - 6, hipY - body.height + 1);
  limb(left, ink("b"), "k");
  arm(armOverride ?? swing, ink("c"), ink("y"));
  return f;
}

/** Draws the beekeeper with the middle of her body at column `x`, standing on the ground whose top row is `groundY`. */
export function keeper(s: Stage, x: number, groundY: number, figure: Figure = {}): void {
  const pose = figure.pose ?? "walk";
  const steps = pose === "walk" || pose === "climb" ? 32 : 1;
  const phase = Math.round((((figure.phase ?? 0) % 1) + 1) % 1 * steps) % steps;
  const colors = figure.colors ?? {};
  const arm = figure.arm === undefined ? "" : String(Math.round(figure.arm * 8));
  const key = `${pose} ${phase} ${arm} ${Object.entries(colors).map(([a, b]) => a + b).join("")}`;
  let frame = frames.get(key);
  if (!frame) {
    frame = build(pose, phase / steps, colors, figure.arm);
    frames.set(key, frame);
  }
  draw(s, frame, Math.round(x) - FRAME_W / 2, Math.round(groundY) - 1 - FEET, { flip: (figure.facing ?? 1) < 0 });
}

/** How tall the standing beekeeper is, hat to boots, and how wide: for hit boxes and for room above her head. */
export const KEEPER = { height: 22, width: 10 };
