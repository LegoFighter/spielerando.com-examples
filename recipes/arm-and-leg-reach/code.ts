/* Arm and leg reach: you say where the hand or foot should go, and this works out where the elbow
   or knee goes. Feet stay on stairs, hands reach for ledges, and a robot arm follows the mouse. The
   technical name is two-bone inverse kinematics.

   Usage in 2D:
     const leg = solveReach(hip, footTarget, thighLength, shinLength, { bend: 1 });
     leg.joint;                 // where the knee is
     leg.end;                   // where the foot is, which is the target if it can be reached
     leg.reached;               // false if the target is too far or too close
     leg.upperAngle;            // for rotating a thigh sprite, in radians
     leg.lowerAngle;            // for rotating a shin sprite
     // the bones start at root and at joint, and point along their angles

   Usage in 3D:
     const arm = solveReach3D(shoulder, handTarget, pole, upperLength, lowerLength);
     // pole is any point the elbow should lean towards, such as behind the character

   Settings:
     bend       1 or -1: which side the joint bends to. Knees and elbows bend one way, so pick the
                one that looks right and keep it.
     softness   how many units before full reach the limb starts to ease out. Without it, a limb
                pops the last moment as it straightens. Try a tenth of the limb's length.

   The bones always keep their length. If the target is out of reach, the limb points straight at
   it. If it is closer than the limb can fold, the limb folds as far as it can.

   This is the law of cosines: three side lengths fix the angles of a triangle.

   SPDX-License-Identifier: MIT
   Copyright (c) 2026 Spielerando, https://spielerando.com */

export const DEFAULTS = {
  /** Which side the joint bends to: 1 or -1. */
  bend: 1,
  /** Units before full reach at which the limb starts to ease out. 0 turns this off. */
  softness: 0,
};

export interface Point {
  x: number;
  y: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export type ReachSettings = Partial<typeof DEFAULTS>;

export interface Reach {
  /** The elbow or knee. */
  joint: Point;
  /** The hand or foot. */
  end: Point;
  /** Direction of the upper bone in radians. */
  upperAngle: number;
  /** Direction of the lower bone in radians. */
  lowerAngle: number;
  /** The end is on the target. */
  reached: boolean;
}

const EPSILON = 1e-9;

function checkBones(upper: number, lower: number): void {
  if (!(upper > 0 && lower > 0)) throw new RangeError("Both bones need a length above 0.");
}

/** How far from the root the end really goes, for a target this far away. */
function reachDistance(wanted: number, upper: number, lower: number, softness: number): number {
  const longest = upper + lower;
  const shortest = Math.abs(upper - lower);
  let distance = wanted;
  const soft = Math.min(softness, longest - shortest);
  if (soft > 0 && distance > longest - soft) {
    // From here on, the limb eases towards full stretch and never quite gets there.
    const start = longest - soft;
    distance = start + soft * (1 - Math.exp(-(distance - start) / soft));
  }
  return distance < shortest ? shortest : distance > longest ? longest : distance;
}

/** Solves a two-bone limb in 2D. */
export function solveReach(root: Point, target: Point, upper: number, lower: number, settings: ReachSettings = {}): Reach {
  const { bend = DEFAULTS.bend, softness = DEFAULTS.softness } = settings;
  checkBones(upper, lower);
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const wanted = Math.hypot(dx, dy);
  const aim = wanted > EPSILON ? Math.atan2(dy, dx) : 0;
  const distance = reachDistance(wanted, upper, lower, softness);
  // The law of cosines gives the angle at the root between the aim and the upper bone.
  const cosine = distance > EPSILON ? (upper * upper + distance * distance - lower * lower) / (2 * upper * distance) : 0;
  const shoulder = Math.acos(cosine < -1 ? -1 : cosine > 1 ? 1 : cosine);
  const upperAngle = aim + Math.sign(bend || 1) * shoulder;
  const joint = { x: root.x + upper * Math.cos(upperAngle), y: root.y + upper * Math.sin(upperAngle) };
  const end = { x: root.x + distance * Math.cos(aim), y: root.y + distance * Math.sin(aim) };
  return { joint, end, upperAngle, lowerAngle: Math.atan2(end.y - joint.y, end.x - joint.x), reached: Math.abs(distance - wanted) < 1e-6 };
}

const sub = (a: Point3, b: Point3): Point3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Point3, b: Point3) => a.x * b.x + a.y * b.y + a.z * b.z;
const along = (a: Point3, by: number, b: Point3): Point3 => ({ x: a.x + by * b.x, y: a.y + by * b.y, z: a.z + by * b.z });
const unit = (a: Point3): Point3 | null => {
  const size = Math.sqrt(dot(a, a));
  return size > EPSILON ? { x: a.x / size, y: a.y / size, z: a.z / size } : null;
};

export interface Reach3D {
  joint: Point3;
  end: Point3;
  reached: boolean;
}

/** Solves a two-bone limb in 3D. The joint leans towards `pole`. */
export function solveReach3D(root: Point3, target: Point3, pole: Point3, upper: number, lower: number, settings: ReachSettings = {}): Reach3D {
  const { softness = DEFAULTS.softness } = settings;
  checkBones(upper, lower);
  const toTarget = sub(target, root);
  const wanted = Math.sqrt(dot(toTarget, toTarget));
  const aim = unit(toTarget) ?? unit(sub(pole, root)) ?? { x: 1, y: 0, z: 0 };
  const distance = reachDistance(wanted, upper, lower, softness);
  // Take the part of the pole's direction that is square to the aim, so the joint can move along it.
  const toPole = sub(pole, root);
  const side = unit(along(toPole, -dot(toPole, aim), aim)) ?? unit({ x: aim.y, y: -aim.x, z: 0 }) ?? { x: 0, y: 0, z: 1 };
  // How far along the aim the joint sits, and how far it stands off to the side.
  const forward = distance > EPSILON ? (upper * upper - lower * lower + distance * distance) / (2 * distance) : 0;
  const away = Math.sqrt(Math.max(0, upper * upper - forward * forward));
  return { joint: along(along(root, forward, aim), away, side), end: along(root, distance, aim), reached: Math.abs(distance - wanted) < 1e-6 };
}
