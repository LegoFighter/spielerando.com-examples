/* A relationship meter: how much one character likes the player, from -100 to 100. Kind deeds raise
   it, unkind ones lower it, and it sorts into three levels (unfriendly, neutral, friendly) that the
   rest of the game reads. Three rules keep it honest.

   1. Gains are capped per day, so one gift handed over a hundred times does not buy a friend. Losses
      are not capped: a cruel deed counts in full.
   2. A level is entered at one line and left at another, a little closer to the middle, so a value
      hovering at a line does not flip the character's mood on every deed.
   3. A relationship the player ignores drifts back toward neutral, one step per day, and never past
      it. A day with any contact, even a gift that was refused, pauses the drift for that day.

   Time passes only when the caller says so ("a day has gone by"); nothing here reads a clock. */

export interface Params {
  /** The value at which a level is entered, units. Friendly from +enterAt, unfriendly from -enterAt. */
  enterAt: number;
  /** How far inside that line the value may fall before the level is left, units. */
  tierGap: number;
  /** The most the meter can gain in one day, units. Losses are not limited. */
  dailyGainLimit: number;
  /** How far an ignored relationship drifts toward neutral each day, units. */
  decayPerDay: number;
}

export const DEFAULT_PARAMS: Params = { enterAt: 30, tierGap: 10, dailyGainLimit: 15, decayPerDay: 2 };

/** The meter runs from -LIMIT to +LIMIT. */
export const LIMIT = 100;

export type Tier = "unfriendly" | "neutral" | "friendly";

export interface State {
  value: number;
  /** What has been gained today, units. Never above dailyGainLimit. */
  gainedToday: number;
  /** The player did something with this character today, even if it changed nothing. */
  contactToday: boolean;
  tier: Tier;
  /** What the last input changed the meter by, units. Negative for a loss. */
  applied: number;
}

export type Input = { kind: "deed"; amount: number } | { kind: "days"; count: number };

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { value: 0, gainedToday: 0, contactToday: false, tier: "neutral", applied: 0 };
}

/** The level after a value change. Leaving a level needs the value to pass the inner line, entering
    one needs the outer line, and a value past the far outer line skips the middle level. */
export function tierFor(previous: Tier, value: number, params: Params): Tier {
  const leaveAt = params.enterAt - params.tierGap;
  if (value >= params.enterAt) return "friendly";
  if (value <= -params.enterAt) return "unfriendly";
  if (previous === "friendly" && value >= leaveAt) return "friendly";
  if (previous === "unfriendly" && value <= -leaveAt) return "unfriendly";
  return "neutral";
}

export function phase(state: State): Tier {
  return state.tier;
}

export function step(state: State, input: Input, params: Params = DEFAULT_PARAMS): State {
  if (input.kind === "days") {
    if (!Number.isInteger(input.count) || input.count < 1) return { ...state, applied: 0 };
    // The day of contact is already spent, so it pauses the drift for one day only.
    const driftDays = state.contactToday ? input.count - 1 : input.count;
    const drift = Math.max(0, driftDays) * params.decayPerDay;
    const value = state.value > 0 ? Math.max(0, state.value - drift) : Math.min(0, state.value + drift);
    return { value, gainedToday: 0, contactToday: false, tier: tierFor(state.tier, value, params), applied: value - state.value };
  }

  if (!Number.isFinite(input.amount) || input.amount === 0) return { ...state, applied: 0 };
  const applied =
    input.amount > 0
      ? Math.max(0, Math.min(input.amount, params.dailyGainLimit - state.gainedToday, LIMIT - state.value))
      : Math.max(input.amount, -LIMIT - state.value);
  const value = state.value + applied;
  return {
    value,
    gainedToday: state.gainedToday + Math.max(0, applied),
    contactToday: true,
    tier: tierFor(state.tier, value, params),
    applied,
  };
}
