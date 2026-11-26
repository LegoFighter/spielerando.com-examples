/* Turn order by initiative: before a fight, every fighter gets a score (its speed plus a roll that
   comes in as a value), and the fighters act from the highest score to the lowest. The order holds
   for the whole round. Defeated fighters are skipped, a fighter who joins late waits for the next
   round, and a fighter may wait once per round to act last.

   There is no clock and no randomness inside: a roll is one value in, and every action returns the
   new state. */

export interface Params {
  /** Highest roll that is added to speed. A roll is a whole number from 0 up to this. */
  rollRange: number;
  /** Rounds before the fight is called a draw. A fight that nobody can win would never end. */
  maxRounds: number;
  /** 1: everybody rolls again at the start of each round. 0: the first rolls hold for the whole fight. */
  rerollEachRound: number;
}

export const DEFAULT_PARAMS: Params = { rollRange: 6, maxRounds: 30, rerollEachRound: 0 };

export interface Fighter {
  id: string;
  /** Which team: 0 or 1 (any whole number works, the fight ends when one team is left). */
  side: number;
  speed: number;
  roll: number;
  initiative: number;
  alive: boolean;
  /** Joining order. The last tie-break, so two equal fighters never swap places by chance. */
  seq: number;
  /** Has waited this round. */
  waited: boolean;
}

export type Phase = "before" | "first" | "later" | "over";

export interface State {
  fighters: Fighter[];
  /** Ids in the order they act this round. */
  order: string[];
  /** Where the acting fighter stands in `order`. */
  position: number;
  /** Turns finished this round, waiting included. */
  turnsTaken: number;
  round: number;
  status: "before" | "fighting" | "over";
  result: "none" | "win" | "draw" | "limit";
  winner: number | null;
  outcome: "ok" | "refused" | "ignored";
}

export type Action =
  | { type: "join"; id: string; side: number; speed: number; roll: number }
  | { type: "begin" }
  | { type: "endTurn"; rolls?: Record<string, number> }
  | { type: "wait" }
  | { type: "defeat"; id: string };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { fighters: [], order: [], position: 0, turnsTaken: 0, round: 0, status: "before", result: "none", winner: null, outcome: "ok" };
}

/** Which state of the diagram the fight is in. */
export function phase(state: State): Phase {
  if (state.status === "before") return "before";
  if (state.status === "over") return "over";
  return state.turnsTaken === 0 ? "first" : "later";
}

/** Who acts now, or null. */
export function acting(state: State): string | null {
  return state.status === "fighting" ? (state.order[state.position] ?? null) : null;
}

/** A roll held to a whole number from 0 to the range. A missing or broken roll counts as 0. */
export function cleanRoll(roll: unknown, params: Params): number {
  if (typeof roll !== "number" || !Number.isFinite(roll)) return 0;
  return Math.min(Math.max(0, Math.floor(params.rollRange)), Math.max(0, Math.trunc(roll)));
}

/** Higher score first, then the faster one, then whoever joined earlier. */
function before(a: Fighter, b: Fighter): number {
  return b.initiative - a.initiative || b.speed - a.speed || a.seq - b.seq;
}

function byId(state: State, id: string): Fighter | undefined {
  return state.fighters.find((f) => f.id === id);
}

function aliveSides(fighters: Fighter[]): number[] {
  return [...new Set(fighters.filter((f) => f.alive).map((f) => f.side))];
}

/** Ends the fight when one team or none is left. Returns null while two teams stand. */
function verdict(fighters: Fighter[]): Pick<State, "status" | "result" | "winner"> | null {
  const sides = aliveSides(fighters);
  if (sides.length >= 2) return null;
  return sides.length === 1 ? { status: "over", result: "win", winner: sides[0] } : { status: "over", result: "draw", winner: null };
}

/** Moves to the next living fighter in this round, or starts the next round. */
function advance(state: State, params: Params, rolls: Record<string, number> | undefined): State {
  for (let i = state.position + 1; i < state.order.length; i++) {
    const f = byId(state, state.order[i]);
    if (f?.alive) return { ...state, position: i, turnsTaken: state.turnsTaken + 1, outcome: "ok" };
  }
  const round = state.round + 1;
  if (round > Math.max(1, Math.floor(params.maxRounds))) return { ...state, status: "over", result: "limit", winner: null, outcome: "ok" };
  const fighters = state.fighters.map((f) => {
    const roll = params.rerollEachRound >= 1 ? cleanRoll(rolls?.[f.id], params) : f.roll;
    return { ...f, roll, initiative: f.speed + roll, waited: false };
  });
  const order = fighters.filter((f) => f.alive).sort(before).map((f) => f.id);
  return { ...state, fighters, order, position: 0, turnsTaken: 0, round, outcome: "ok" };
}

export function reduce(state: State, action: Action, params: Params): State {
  const refuse = (): State => ({ ...state, outcome: "refused" });
  const ignore = (): State => ({ ...state, outcome: "ignored" });

  if (action.type === "join") {
    if (state.status === "over") return refuse();
    if (byId(state, action.id)) return refuse();
    if (!Number.isInteger(action.side) || !Number.isFinite(action.speed)) return ignore();
    const roll = cleanRoll(action.roll, params);
    const fighter: Fighter = { id: action.id, side: action.side, speed: action.speed, roll, initiative: action.speed + roll, alive: true, seq: state.fighters.length, waited: false };
    const fighters = [...state.fighters, fighter];
    if (state.status === "before") return { ...state, fighters, outcome: "ok" };
    // Slot the newcomer into this round by its score. A slot at or before the acting fighter has
    // already passed, so the newcomer waits for the next round and nobody acts twice.
    const slot = state.order.findIndex((id) => before(fighter, byId(state, id) as Fighter) < 0);
    const at = slot === -1 ? state.order.length : slot;
    const order = [...state.order.slice(0, at), fighter.id, ...state.order.slice(at)];
    return { ...state, fighters, order, position: at <= state.position ? state.position + 1 : state.position, outcome: "ok" };
  }

  if (action.type === "begin") {
    if (state.status !== "before") return refuse();
    const verdictNow = verdict(state.fighters);
    if (verdictNow) return { ...state, ...verdictNow, outcome: "ok" };
    const order = [...state.fighters].sort(before).map((f) => f.id);
    return { ...state, order, position: 0, turnsTaken: 0, round: 1, status: "fighting", outcome: "ok" };
  }

  if (state.status !== "fighting") return refuse();

  if (action.type === "endTurn") return advance(state, params, action.rolls);

  if (action.type === "defeat") {
    const f = byId(state, action.id);
    if (!f || !f.alive) return ignore();
    const fighters = state.fighters.map((x) => (x.id === f.id ? { ...x, alive: false } : x));
    const verdictNow = verdict(fighters);
    const next = { ...state, fighters, outcome: "ok" as const };
    if (verdictNow) return { ...next, ...verdictNow };
    return f.id === acting(state) ? advance(next, params, undefined) : next;
  }

  // wait: the acting fighter goes to the end of this round, once.
  const me = byId(state, acting(state) as string) as Fighter;
  if (me.waited) return refuse();
  const nobodyLeft = !state.order.slice(state.position + 1).some((id) => byId(state, id)?.alive);
  if (nobodyLeft) return refuse();
  const order = [...state.order.slice(0, state.position), ...state.order.slice(state.position + 1), me.id];
  let position = state.position;
  while (!byId(state, order[position])?.alive) position++;
  const fighters = state.fighters.map((x) => (x.id === me.id ? { ...x, waited: true } : x));
  return { ...state, fighters, order, position, turnsTaken: state.turnsTaken + 1, outcome: "ok" };
}
