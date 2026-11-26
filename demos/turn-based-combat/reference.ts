/* Turn-based combat: units act one at a time in a fixed order, each once per round, until one side
   has nobody left standing or the round limit is reached.

   The rules that go wrong are about death and order. A unit that dies before its turn must lose
   that turn without stopping the round, the turn pointer must move past it, and nothing may happen
   after the end. Damage has a floor above zero and the rounds have a limit, so a battle always
   finishes, even between two walls that only guard. */

export interface Params {
  /** The least a hit does, however high the defence. */
  minDamage: number;
  /** A guarding unit takes this share of a hit, in percent. */
  guardPercent: number;
  /** After this many rounds the battle ends in a draw. */
  maxRounds: number;
}

export const DEFAULT_PARAMS: Params = { minDamage: 1, guardPercent: 50, maxRounds: 30 };

export interface Unit {
  id: string;
  side: 0 | 1;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  guarding: boolean;
}

const unit = (id: string, side: 0 | 1, hp: number, attack: number, defense: number, speed: number): Unit => ({ id, side, hp, maxHp: hp, attack, defense, speed, guarding: false });

export const EXAMPLE_UNITS: Unit[] = [unit("knight", 0, 30, 9, 4, 3), unit("archer", 0, 18, 11, 1, 6), unit("brute", 1, 34, 8, 2, 2), unit("wisp", 1, 14, 7, 1, 7)];

export type Winner = 0 | 1 | "draw" | null;

export interface State {
  units: Unit[];
  /** The ids in acting order: fastest first, ties by position, fixed for the battle. */
  order: string[];
  round: number;
  /** Ids that have acted this round. */
  acted: string[];
  /** Whose turn it is; null once the battle is over. */
  current: string | null;
  winner: Winner;
}

export type Action = { type: "attack"; target: string } | { type: "guard" } | { type: "wait" };

const find = (units: Unit[], id: string) => units.find((u) => u.id === id);
const standing = (units: Unit[], side: 0 | 1) => units.some((u) => u.side === side && u.hp > 0);

/** The battle's result for these units, or null while both sides stand. */
function outcome(units: Unit[], round: number, params: Params): Winner {
  const left = standing(units, 0);
  const right = standing(units, 1);
  if (left && right) return round > params.maxRounds ? "draw" : null;
  if (left) return 0;
  return right ? 1 : "draw";
}

/** The next living unit in the order that has not acted this round. */
function nextUp(order: string[], acted: string[], units: Unit[]): string | null {
  return order.find((id) => !acted.includes(id) && (find(units, id)?.hp ?? 0) > 0) ?? null;
}

/** Starts a unit's turn: its guard lasts until then. */
function beginTurn(units: Unit[], id: string | null): Unit[] {
  return units.map((u) => (u.id === id && u.guarding ? { ...u, guarding: false } : u));
}

export function initialState(params: Params = DEFAULT_PARAMS, units: Unit[] = EXAMPLE_UNITS): State {
  const order = units
    .map((u, i) => ({ u, i }))
    .sort((a, b) => b.u.speed - a.u.speed || a.i - b.i)
    .map(({ u }) => u.id);
  const winner = outcome(units, 1, params);
  return { units, order, round: 1, acted: [], current: winner === null ? nextUp(order, [], units) : null, winner };
}

export function damageOf(attacker: Unit, target: Unit, params: Params): number {
  const raw = Math.max(params.minDamage, attacker.attack - target.defense);
  return target.guarding ? Math.max(params.minDamage, Math.floor((raw * params.guardPercent) / 100)) : raw;
}

export function reduce(state: State, action: Action, params: Params): State {
  if (state.winner !== null || state.current === null) return state;
  const actor = find(state.units, state.current)!;
  let units = state.units;

  if (action.type === "attack") {
    const target = find(units, action.target);
    if (!target || target.side === actor.side || target.hp <= 0) return state;
    const hp = Math.max(0, target.hp - damageOf(actor, target, params));
    units = units.map((u) => (u.id === target.id ? { ...u, hp } : u));
  } else if (action.type === "guard") {
    units = units.map((u) => (u.id === actor.id ? { ...u, guarding: true } : u));
  }

  const acted = [...state.acted, actor.id];
  let next = nextUp(state.order, acted, units);
  const roundOver = next === null;
  const round = roundOver ? state.round + 1 : state.round;
  const winner = outcome(units, round, params);
  if (winner !== null) return { ...state, units, acted, round, current: null, winner };
  if (roundOver) next = nextUp(state.order, [], units);
  return { ...state, units: beginTurn(units, next), acted: roundOver ? [] : acted, round, current: next };
}
