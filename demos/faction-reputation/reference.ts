/* Faction reputation: how much each group in the world likes the player, as a number from -100 to
   100 that deeds move. The number is turned into a tier (hostile, wary, neutral, friendly, allied)
   that the rest of the game reads. Three rules carry it:

   - A tier is kept, not recomputed. It is promoted at its threshold but only demoted a little below
     it (`margin`), so a player standing on a border does not flicker between two tiers.
   - A deed also moves the factions that are tied to the one it was for, once, never in a chain.
   - A single deed is capped, so no one act can jump over a whole tier.

   Time comes in as a value: `dt` is in days. */

export interface Params {
  /** The most one deed can move a standing. At most the width of the narrowest tier, so a deed never skips a tier. */
  maxStep: number;
  /** How much of a deed reaches the factions tied to the one it was for, in percent. */
  spillover: number;
  /** How far below its threshold a standing may sink before the tier drops, in points. */
  margin: number;
  /** How fast standings drift back toward zero, points per day. */
  decayPerDay: number;
}

export const DEFAULT_PARAMS: Params = { maxStep: 30, spillover: 50, margin: 5, decayPerDay: 1 };

/** Standings stay between minus this and this. */
export const RANGE = 100;

export interface Tier {
  id: string;
  /** The standing from which this tier holds. The first one starts at -RANGE. */
  from: number;
}

export interface Tie {
  a: string;
  b: string;
  /** From -1 (sworn enemies) to 1 (sworn friends). A deed for one is passed on to the other by this much. */
  value: number;
}

export interface Defs {
  factions: Record<string, { start: number }>;
  /** In rising order. */
  tiers: Tier[];
  ties: Tie[];
}

export const EXAMPLE_DEFS: Defs = {
  factions: { guild: { start: 0 }, smugglers: { start: 0 }, crown: { start: 0 } },
  tiers: [
    { id: "hostile", from: -100 },
    { id: "wary", from: -40 },
    { id: "neutral", from: -10 },
    { id: "friendly", from: 25 },
    { id: "allied", from: 70 },
  ],
  ties: [
    { a: "guild", b: "smugglers", value: -1 },
    { a: "guild", b: "crown", value: 0.5 },
    { a: "crown", b: "smugglers", value: -1 },
  ],
};

export type Outcome = "ok" | "ignored";

export interface State {
  defs: Defs;
  standing: Record<string, number>;
  /** The tier each faction is in now, kept between actions. */
  tier: Record<string, string>;
  /** The faction the diagram follows. */
  focus: string;
  outcome: Outcome;
}

export type Action = { type: "deed"; faction: string; amount: number } | { type: "tick"; dt: number };

const clampRange = (x: number) => Math.min(RANGE, Math.max(-RANGE, x));

/** The tier a standing lands in, starting from the tier it was in. Up at the threshold, down only
    once it has sunk `margin` below its own threshold. */
export function settle(tiers: Tier[], from: number, x: number, margin: number): number {
  let at = from;
  while (at < tiers.length - 1 && x >= tiers[at + 1].from) at++;
  while (at > 0 && x < tiers[at].from - Math.max(0, margin)) at--;
  return at;
}

const indexOf = (tiers: Tier[], x: number) => settle(tiers, 0, x, 0);

export function initialState(params: Params = DEFAULT_PARAMS, defs: Defs = EXAMPLE_DEFS): State {
  const standing: Record<string, number> = {};
  const tier: Record<string, string> = {};
  for (const [id, f] of Object.entries(defs.factions)) {
    standing[id] = clampRange(f.start);
    tier[id] = defs.tiers[indexOf(defs.tiers, standing[id])].id;
  }
  void params;
  return { defs, standing, tier, focus: Object.keys(defs.factions)[0], outcome: "ok" };
}

/** Which tier of the diagram the followed faction is in. */
export const phase = (state: State): string => state.tier[state.focus];

/** How strongly a deed for `a` reaches `b`. */
export function tieBetween(defs: Defs, a: string, b: string): number {
  const tie = defs.ties.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
  return tie ? Math.min(1, Math.max(-1, tie.value)) : 0;
}

function withStandings(state: State, standing: Record<string, number>, margin: number): State {
  const tier: Record<string, string> = {};
  for (const id of Object.keys(standing)) {
    const now = state.defs.tiers.findIndex((t) => t.id === state.tier[id]);
    tier[id] = state.defs.tiers[settle(state.defs.tiers, now, standing[id], margin)].id;
  }
  return { ...state, standing, tier, outcome: "ok" };
}

export function reduce(state: State, action: Action, params: Params): State {
  if (action.type === "deed") {
    if (!(action.faction in state.standing) || !Number.isFinite(action.amount) || action.amount === 0) return { ...state, outcome: "ignored" };
    const cap = Math.max(0, params.maxStep);
    const deed = Math.min(cap, Math.max(-cap, action.amount));
    const share = Math.min(100, Math.max(0, params.spillover)) / 100;
    const standing = { ...state.standing };
    for (const id of Object.keys(standing)) {
      // The deed counts in full for its faction, and once, by the tie, for the others. Never again from them.
      const change = id === action.faction ? deed : deed * tieBetween(state.defs, action.faction, id) * share;
      standing[id] = clampRange(standing[id] + change);
    }
    return withStandings(state, standing, params.margin);
  }
  const days = Number.isFinite(action.dt) ? Math.max(0, action.dt) : 0;
  const pull = Math.max(0, params.decayPerDay) * days;
  if (pull === 0) return { ...state, outcome: "ignored" };
  const standing: Record<string, number> = {};
  for (const [id, x] of Object.entries(state.standing)) standing[id] = x > 0 ? Math.max(0, x - pull) : Math.min(0, x + pull);
  return withStandings(state, standing, params.margin);
}
