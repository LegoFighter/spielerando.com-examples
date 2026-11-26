/* A tree rigged in code. The bare tree is a skeleton grown from a seed: a trunk, and branches that
   fork from it, each hung on its parent at a point along it with an angle of its own, thinner and
   shorter the further out (`growTree`). Leaves are set on the outer branches by code (`leafTree`).

   The wind bends every branch about its base, the thinner and the further out the more. A child's
   base and direction come from its parent's posed line, so a bend at the trunk carries the whole
   crown and a bend at a twig carries only its leaves (`pose`). Branches are stored parents first,
   so one pass over the list poses the tree.

   Wind strength scales how far things move, never how fast: it does not appear inside the time term
   of any wave. If it did, a change of strength would slide every phase at once and the tree would
   whip. All of this is pure and draws nothing; give `pose` and `leafPositions` to any renderer. */

export interface Params {
  seed: number;
  /** The trunk's length, units. */
  trunkLength: number;
  /** The trunk's width at its base, units. */
  trunkWidth: number;
  /** Forks from the trunk to the outermost twigs. */
  maxDepth: number;
  /** Branches shorter than this do not fork again, units. */
  minLength: number;
  /** How much of its parent's length a branch keeps. */
  lengthScale: number;
  /** How much of its parent's width a branch keeps. */
  widthScale: number;
  /** How far the arms of a fork spread, radians. */
  spread: number;
  /** Roots at the foot. */
  roots: number;
  /** Leaves per unit of branch length. */
  leafDensity: number;
  /** The first depth that carries leaves. */
  leafDepth: number;
  /** Radians of bend per unit of pull on a branch of flex 1. */
  stiffness: number;
  /** Sway left at wind 0, so a calm tree still breathes. */
  breath: number;
  /** Radians per second of the slow sway. */
  swayRate: number;
  /** Radians per second of the gust's travel. */
  gustRate: number;
}

export const DEFAULT_PARAMS: Params = {
  seed: 7,
  trunkLength: 70,
  trunkWidth: 11,
  maxDepth: 6,
  minLength: 5,
  lengthScale: 0.7,
  widthScale: 0.64,
  spread: 0.6,
  roots: 4,
  leafDensity: 0.6,
  leafDepth: 2,
  stiffness: 0.0035,
  breath: 0.35,
  swayRate: 0.45,
  gustRate: 0.38,
};

export interface Branch {
  /** The index of the branch this one hangs on; -1 for the trunk. Always lower than its own. */
  parent: number;
  /** Where on the parent it hangs: 0 the parent's base, 1 its tip. */
  at: number;
  /** The rest angle relative to the parent's direction, radians; positive leans right. */
  angle: number;
  length: number;
  width: number;
  /** 0 for the trunk, one more for each fork out. */
  depth: number;
  /** How far the wind bends it. */
  flex: number;
  /** Its own phase in a gust's trembling, radians. */
  phase: number;
  /** A root: at the foot, in the ground. It never moves and never carries a leaf. */
  root: boolean;
}

export interface Leaf {
  branch: number;
  /** Where along the branch, 0 to a little over 1. */
  at: number;
  /** Sideways from the branch, units, positive to its right. */
  side: number;
  /** Its own phase in a gust's flutter, radians. */
  phase: number;
}

export interface Tree {
  branches: Branch[];
  leaves: Leaf[];
  /** From the foot to the highest tip at rest, units. */
  height: number;
}

/** A posed branch: where it stands this moment. y grows downwards, as on a screen. */
export interface Posed {
  x: number;
  y: number;
  /** The absolute direction, radians; 0 is straight up, positive leans right. */
  dir: number;
  tipX: number;
  tipY: number;
}

export interface Wind {
  /** The slow sway, -1 to 1 scaled by strength. */
  sway: number;
  /** The gust, 0 up, scaled by strength. */
  gust: number;
}

/** A small deterministic generator: the same seed, the same tree. */
export function random(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Grows the bare tree: the trunk, its roots, and its forks, no leaves. */
export function growTree(seed: number, params: Params = DEFAULT_PARAMS): Tree {
  const rnd = random(seed);
  const branches: Branch[] = [];
  branches.push({ parent: -1, at: 0, angle: (rnd() - 0.5) * 0.08, length: params.trunkLength, width: params.trunkWidth, depth: 0, flex: 0.86, phase: rnd() * Math.PI * 2, root: false });
  for (let i = 0; i < params.roots; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    branches.push({ parent: 0, at: 0, angle: side * (1.45 + rnd() * 0.45), length: params.trunkLength * (0.2 + rnd() * 0.2), width: Math.max(1, params.trunkWidth * (0.5 + rnd() * 0.25)), depth: 1, flex: 0, phase: 0, root: true });
  }

  const grow = (parent: number) => {
    const p = branches[parent];
    if (p.depth >= params.maxDepth || p.length < params.minLength) return;
    const arms = p.depth === 0 ? 3 + Math.floor(rnd() * 2) : rnd() < 0.35 ? 3 : 2;
    const spread = params.spread * (0.8 + rnd() * 0.5);
    const forks: { at: number; angle: number; scale: number }[] = [];
    for (let i = 0; i < arms; i++) {
      const centre = (i - (arms - 1) / 2) * (arms === 2 ? 2 : arms === 3 ? 1 : 0.8);
      forks.push({ at: 1, angle: centre * spread * (0.8 + rnd() * 0.4) + (rnd() - 0.5) * 0.2, scale: params.lengthScale * (0.92 + rnd() * 0.2) - Math.abs(centre) * 0.05 });
    }
    if (p.depth <= 2) {
      const sides = p.depth === 0 ? 2 + Math.floor(rnd() * 2) : rnd() < 0.7 ? 1 : 0;
      for (let i = 0; i < sides; i++) {
        const side = p.depth === 0 ? (i % 2 === 0 ? -1 : 1) : rnd() < 0.5 ? -1 : 1;
        forks.push({ at: 0.5 + rnd() * 0.4, angle: side * (0.65 + rnd() * 0.45), scale: 0.5 + rnd() * 0.15 });
      }
    }
    for (const fork of forks) {
      const depth = p.depth + 1;
      const length = p.length * Math.min(fork.scale, 0.95);
      if (length < 1) continue;
      const width = Math.max(0.5, p.width * params.widthScale);
      // The outer branches reach for the light: a pull towards straight up.
      const upright = -(p.angle + fork.angle) * 0.18;
      branches.push({ parent, at: fork.at, angle: fork.angle + upright, length, width, depth, flex: (1 + depth) ** 1.6 / Math.max(1, width * 0.5), phase: rnd() * Math.PI * 2, root: false });
      grow(branches.length - 1);
    }
  };
  grow(0);

  const rest = pose(branches, 0, 0, { sway: 0, gust: 0 }, 0, params);
  return { branches, leaves: [], height: -Math.min(...rest.map((b) => b.tipY)) };
}

/** Sets leaves along every branch from `leafDepth` out, more the further out. */
export function leafTree(tree: Tree, seed: number, params: Params = DEFAULT_PARAMS): Tree {
  const rnd = random(seed * 31 + 5);
  const leaves: Leaf[] = [];
  tree.branches.forEach((b, branch) => {
    if (b.root || b.depth < params.leafDepth) return;
    const count = Math.round(b.length * params.leafDensity + b.depth * 2);
    for (let k = 0; k < count; k++) {
      leaves.push({ branch, at: 0.2 + rnd() * 0.9, side: (rnd() - 0.5) * (3 + b.depth), phase: rnd() * Math.PI * 2 });
    }
  });
  return { ...tree, leaves };
}

/** The wind at a place and a moment. `strength` scales both waves and is in no time term. */
export function windAt(x: number, t: number, strength: number, params: Params = DEFAULT_PARAMS): Wind {
  const place = x * 0.0052;
  const wave = 0.5 + 0.5 * Math.sin(place - t * params.gustRate);
  const swell = 0.6 + 0.8 * (0.5 + 0.5 * Math.sin(t * params.gustRate * 0.8 + 1));
  return { sway: Math.sin(t * params.swayRate - place) * (params.breath + params.breath * strength), gust: wave ** 3 * swell * strength };
}

/** Poses every branch with the foot at (x, y). Parents come first, so each child reads its parent's
    posed line: a bend anywhere carries everything further out along. */
export function pose(branches: Branch[], x: number, y: number, wind: Wind, t: number, params: Params = DEFAULT_PARAMS): Posed[] {
  const out: Posed[] = new Array(branches.length);
  for (let i = 0; i < branches.length; i++) {
    const b = branches[i];
    let baseX = x;
    let baseY = y;
    let parentDir = 0;
    if (b.parent >= 0 && !b.root) {
      const p = out[b.parent];
      baseX = p.x + (p.tipX - p.x) * b.at;
      baseY = p.y + (p.tipY - p.y) * b.at;
      parentDir = p.dir;
    } else if (b.root) {
      parentDir = branches[b.parent].angle;
    }
    // The gust trembles the twigs, quicker the thinner they are; the slow sway bends everything.
    const tremble = wind.gust > 0.2 ? Math.sin(t * (2.6 + b.depth * 0.9) + b.phase) * 0.4 * wind.gust : 0;
    const bend = (wind.sway * 0.8 + wind.gust * 1.4 + tremble) * b.flex * params.stiffness;
    const dir = parentDir + b.angle + bend;
    out[i] = { x: baseX, y: baseY, dir, tipX: baseX + Math.sin(dir) * b.length, tipY: baseY - Math.cos(dir) * b.length };
  }
  return out;
}

/** Where each leaf stands on the posed branches. In a gust it flutters a little about that place. */
export function leafPositions(leaves: Leaf[], posed: Posed[], wind: Wind, t: number): { x: number; y: number }[] {
  return leaves.map((leaf) => {
    const p = posed[leaf.branch];
    const flutter = wind.gust > 0.2 ? Math.sin(t * 7 + leaf.phase) * wind.gust * 1.2 : 0;
    return {
      x: p.x + (p.tipX - p.x) * leaf.at + leaf.side * Math.cos(p.dir) + flutter,
      y: p.y + (p.tipY - p.y) * leaf.at + leaf.side * Math.sin(p.dir),
    };
  });
}

export interface State {
  tree: Tree;
  /** Time since the start, s. */
  t: number;
  posed: Posed[];
}

export interface Input {
  /** Wind strength, 0 calm to 1 strong. */
  wind: number;
  /** The foot's place. */
  x: number;
  y: number;
}

export function initialState(params: Params = DEFAULT_PARAMS): State {
  const tree = leafTree(growTree(params.seed, params), params.seed, params);
  return { tree, t: 0, posed: pose(tree.branches, 0, 0, { sway: 0, gust: 0 }, 0, params) };
}

export function step(state: State, input: Input, params: Params, dt: number): State {
  const t = state.t + dt;
  return { tree: state.tree, t, posed: pose(state.tree.branches, input.x, input.y, windAt(input.x, t, input.wind, params), t, params) };
}
