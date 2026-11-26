/* Walk cycle: where the feet, the body and the arms of a walking figure are at each moment of a
   step, worked out by a rule instead of drawn frame by frame. The cycle is driven by how far the
   figure has moved, not by the clock, so a foot on the ground stays where it stands: at any
   speed, when the figure slows down, and when it stops in the middle of a step.

   Usage:
     // every frame, with moved = how far the figure went this frame in the direction it faces, in pixels:
     phase = advance(phase, moved);
     const pose = walkPose(phase);
     pose.left.x; pose.left.height;     // the left foot: in front of or behind the hip, and above the ground
     pose.left.onGround;                // true while it carries the figure
     pose.right;                        // the same for the right foot, half a cycle later
     pose.bob;                          // how far the body is above its resting height right now
     pose.armSwing;                     // how far the left arm is swung forward, in radians; the right arm is the opposite

     // draw the hip at (figure.x, groundY - hipHeight - pose.bob), each foot at
     // (figure.x + foot.x * facing, groundY - foot.height), and a leg between them.
     // The arm and leg reach recipe gives you the knee.

     // to check that nothing slides, record what your game really did and ask:
     const report = checkWalk(samples);  // samples: [{ x: figure.x, phase }, ...], one a frame
     report.text;                        // "No foot slides." or the frame and how far

   The phase runs from 0 to 1 and starts again: one full cycle is one step with each foot. At 0
   the left foot has just come down in front. `stride` is how far the figure travels in that
   cycle. A foot on the ground moves backward under the hip exactly as fast as the figure moves
   forward, which is why it stays put.

   `groundShare` is the part of the cycle each foot spends on the ground. Above one half there
   are moments with both feet down, which reads as walking. Below one half there are moments
   with both feet in the air, which reads as running. `supportAt` tells you which it is.

   SPDX-License-Identifier: MIT
   Copyright (c) 2026 Spielerando, https://spielerando.com */

export const DEFAULTS = {
  /** How far the figure travels in one full cycle, a step with each foot, in pixels. */
  stride: 16,
  /** The part of the cycle each foot is on the ground: above 0.5 is a walk, below it a run. */
  groundShare: 0.6,
  /** How high a foot lifts while it swings forward, in pixels. */
  stepHeight: 3,
  /** How far the body rises above and sinks below its resting height, in pixels. */
  bob: 1,
  /** How far the arms swing forward and back, in radians. */
  armSwing: 0.5,
  /** How far a foot on the ground may move between two frames before checkWalk reports it, in pixels. */
  slideTolerance: 0.01,
};

export type WalkSettings = Partial<typeof DEFAULTS>;

export interface Foot {
  /** In front of the hip (positive) or behind it (negative), in pixels. */
  x: number;
  /** Above the ground, in pixels: 0 while it stands. */
  height: number;
  onGround: boolean;
}

export interface WalkPose {
  left: Foot;
  right: Foot;
  /** How far the body is above (positive) or below its resting height. */
  bob: number;
  /** How far the left arm is swung forward, in radians. The right arm is the opposite. */
  armSwing: number;
}

export type Support = "left" | "right" | "both" | "none";

/** A phase brought back into 0 to 1; a phase that is already there is not changed by a hair. */
function wrap(phase: number): number {
  const p = phase % 1;
  const q = p < 0 ? p + 1 : p;
  return q >= 1 ? 0 : q;
}

function settingsOf(settings: WalkSettings) {
  const s = { ...DEFAULTS, ...settings };
  if (!(s.stride > 0)) throw new Error(`The stride has to be more than 0 pixels, not ${s.stride}.`);
  if (!(s.groundShare > 0 && s.groundShare < 1)) throw new Error(`The ground share has to be between 0 and 1, not ${s.groundShare}: a foot is on the ground for part of the cycle, not all or none of it.`);
  return s;
}

/** The phase after the figure moved this far. Moving backward runs the cycle backward. */
export function advance(phase: number, moved: number, settings: WalkSettings = {}): number {
  return wrap(phase + moved / settingsOf(settings).stride);
}

/** One foot at a phase. The right foot is the left foot half a cycle later. */
export function footAt(phase: number, side: "left" | "right", settings: WalkSettings = {}): Foot {
  const { stride, groundShare, stepHeight } = settingsOf(settings);
  const p = wrap(phase + (side === "right" ? 0.5 : 0));
  const reach = (groundShare * stride) / 2;
  if (p < groundShare) {
    // on the ground: from in front of the hip to behind it, as far as the figure moves forward
    return { x: reach - p * stride, height: 0, onGround: true };
  }
  // in the air: forward again, slow at both ends so that it lifts off and lands softly
  const t = (p - groundShare) / (1 - groundShare);
  const eased = t * t * (3 - 2 * t);
  return { x: -reach + eased * 2 * reach, height: stepHeight * Math.sin(Math.PI * t), onGround: false };
}

/** Which feet carry the figure at a phase. */
export function supportAt(phase: number, settings: WalkSettings = {}): Support {
  const left = footAt(phase, "left", settings).onGround;
  const right = footAt(phase, "right", settings).onGround;
  return left && right ? "both" : left ? "left" : right ? "right" : "none";
}

/** The whole figure at a phase. */
export function walkPose(phase: number, settings: WalkSettings = {}): WalkPose {
  const { groundShare, bob, armSwing } = settingsOf(settings);
  const p = wrap(phase);
  return {
    left: footAt(p, "left", settings),
    right: footAt(p, "right", settings),
    // highest when a foot is straight under the hip, in the middle of its time on the ground; twice a cycle
    bob: bob * Math.cos(4 * Math.PI * (p - groundShare / 2)),
    // an arm swings with the leg of the other side: the left arm is back when the left foot comes down in front
    armSwing: -armSwing * Math.cos(2 * Math.PI * p),
  };
}

/** The phases of evenly spaced frames, for a sprite sheet of the cycle: `frames` pictures that loop. */
export function framePhases(frames: number): number[] {
  if (!Number.isInteger(frames) || frames < 2) throw new Error(`A cycle needs a whole number of frames, at least 2, not ${frames}.`);
  return Array.from({ length: frames }, (_, i) => i / frames);
}

export interface WalkSample {
  /** Where the figure is, in pixels along the ground. */
  x: number;
  /** The phase the figure was drawn with. */
  phase: number;
  /** -1 when the figure faces and walks to the left. Left out, it faces right. */
  facing?: number;
}

export interface WalkReport {
  ok: boolean;
  /** The farthest a foot moved over the ground from one frame to the next while it stood on it, in pixels. */
  worstSlide: number;
  /** Each time a foot slid more than the tolerance: the frame it slid in, counting from 1, which foot and how far. */
  slides: { frame: number; foot: "left" | "right"; distance: number }[];
  text: string;
}

/** Checks a recorded walk: a foot that stands on the ground in two frames in a row must be in the same place in both. */
export function checkWalk(samples: WalkSample[], settings: WalkSettings = {}): WalkReport {
  const { slideTolerance, groundShare, stride } = settingsOf(settings);
  const slides: WalkReport["slides"] = [];
  let worstSlide = 0;
  for (let i = 1; i < samples.length; i++) {
    const facing = samples[i].facing ?? 1;
    // how far the cycle ran between the two frames. The phases alone cannot tell three quarters forward
    // from one quarter backward, so take the reading nearest to what the distance moved says
    const expected = ((samples[i].x - samples[i - 1].x) * facing) / stride;
    const forward = wrap(samples[i].phase - samples[i - 1].phase);
    const ran = forward + Math.round(expected - forward);
    for (const foot of ["left", "right"] as const) {
      const before = wrap(samples[i - 1].phase + (foot === "right" ? 0.5 : 0));
      // the foot stood in the first frame; if it left the ground on the way, it stands in a new place by right
      if (before >= groundShare || before + ran < 0 || before + ran >= groundShare) continue;
      const place = (sample: WalkSample) => sample.x + footAt(sample.phase, foot, settings).x * (sample.facing ?? 1);
      const distance = Math.abs(place(samples[i]) - place(samples[i - 1]));
      worstSlide = Math.max(worstSlide, distance);
      if (distance > slideTolerance) slides.push({ frame: i + 1, foot, distance: Math.round(distance * 100) / 100 });
    }
  }
  const worst = [...slides].sort((a, b) => b.distance - a.distance)[0];
  const frames = new Set(slides.map((slide) => slide.frame)).size;
  const text =
    slides.length === 0
      ? `Checked ${samples.length} frames. No foot slides.`
      : `Checked ${samples.length} frames. A foot on the ground moves in ${frames} of them. The worst is frame ${worst.frame}: the ${worst.foot} foot stands on the ground and moves ${worst.distance} pixels. The cycle is not in step with how far the figure moves: advance the phase by the distance moved, not by the time passed.`;
  return { ok: slides.length === 0, worstSlide, slides, text };
}
