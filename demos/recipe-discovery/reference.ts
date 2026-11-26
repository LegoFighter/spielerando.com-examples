/* Recipe discovery: the player tries ingredients together, and a mix that matches a recipe is found
   and remembered. A wrong mix counts as a miss; after enough misses in a row, the game points at one
   ingredient of a recipe that is still unfound, so a stuck player is not left guessing forever.

   A mix is a pile of ingredients, not a list: the order does not matter, the amounts do. Repeating
   a recipe that is already found changes nothing, and a mix the table cannot take is turned away
   without counting as a miss. Randomness is not needed here, and there is no clock.

   Exports phase(state), the model state of the whole recipe book, for the model test. */

export interface Recipe {
  id: string;
  /** What goes in. A repeated entry means more than one of it. */
  ingredients: string[];
}

export interface Params {
  /** Wrong mixes in a row before the game gives a hint. */
  hintAfter: number;
  /** Most ingredients the table takes in one mix. At least as many as the biggest recipe needs. */
  maxIngredients: number;
}

export const DEFAULT_PARAMS: Params = { hintAfter: 5, maxIngredients: 4 };

export const DEFAULT_RECIPES: Recipe[] = [
  { id: "tonic", ingredients: ["water", "herb"] },
  { id: "salve", ingredients: ["oil", "herb", "herb"] },
  { id: "torch", ingredients: ["stick", "oil", "cloth"] },
  { id: "antidote", ingredients: ["mushroom", "herb", "water"] },
];

export type Outcome = "none" | "discovered" | "known" | "nothing" | "rejected";

export interface State {
  recipes: Recipe[];
  /** Ids of the recipes found so far, in the order they were found. */
  known: string[];
  /** Wrong mixes in a row. A find sets it back to zero. */
  failStreak: number;
  /** One ingredient of a recipe that is not yet found, or null while no hint is showing. */
  hint: string | null;
  /** What the last mix did. */
  outcome: Outcome;
  /** The recipe the last mix found, or null. */
  found: string | null;
}

export type Action = { type: "mix"; ingredients: string[] };

export type Phase = "blank" | "hinted" | "growing" | "complete";

export function initialState(_params: Params = DEFAULT_PARAMS, recipes: Recipe[] = DEFAULT_RECIPES): State {
  return { recipes, known: [], failStreak: 0, hint: null, outcome: "none", found: null };
}

/** The same key for the same pile, whatever order it was put in. */
export function mixKey(ingredients: string[]): string {
  return JSON.stringify([...ingredients].sort());
}

/** Whether the table takes this mix at all. */
export function acceptable(ingredients: unknown, params: Params): ingredients is string[] {
  return (
    Array.isArray(ingredients) &&
    ingredients.length >= 1 &&
    ingredients.length <= params.maxIngredients &&
    ingredients.every((i) => typeof i === "string" && i !== "")
  );
}

/** The hint to show: the first ingredient of the first recipe not yet found. Null if all are found. */
export function hintFor(state: State): string | null {
  const next = state.recipes.find((r) => !state.known.includes(r.id));
  return next ? next.ingredients[0] : null;
}

export function reduce(state: State, action: Action, params: Params): State {
  if (!acceptable(action.ingredients, params)) return { ...state, outcome: "rejected", found: null };
  const key = mixKey(action.ingredients);
  const match = state.recipes.find((r) => mixKey(r.ingredients) === key);
  if (match && state.known.includes(match.id)) return { ...state, outcome: "known", found: null };
  if (match) {
    return { ...state, known: [...state.known, match.id], failStreak: 0, hint: null, outcome: "discovered", found: match.id };
  }
  const failStreak = state.failStreak + 1;
  const hint = failStreak >= params.hintAfter ? hintFor(state) : state.hint;
  return { ...state, failStreak, hint, outcome: "nothing", found: null };
}

export function phase(state: State): Phase {
  if (state.known.length === state.recipes.length) return "complete";
  if (state.hint !== null) return "hinted";
  return state.known.length > 0 ? "growing" : "blank";
}

/** Problems that make a recipe book unusable at these settings. Empty when it is fine. */
export function validateRecipes(recipes: Recipe[], params: Params): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const keys = new Map<string, string>();
  for (const r of recipes) {
    if (ids.has(r.id)) problems.push(`"${r.id}" appears twice`);
    ids.add(r.id);
    if (r.ingredients.length === 0) problems.push(`"${r.id}" has no ingredients`);
    if (r.ingredients.length > params.maxIngredients) problems.push(`"${r.id}" needs more ingredients than the table takes, so it can never be found`);
    const key = mixKey(r.ingredients);
    const other = keys.get(key);
    if (other !== undefined) problems.push(`"${r.id}" and "${other}" are the same mix, so one could never be found`);
    keys.set(key, r.id);
  }
  return problems;
}
