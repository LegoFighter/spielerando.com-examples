/* Crafting: a recipe takes items out of a stock and puts others in, or does nothing at all. There is
   no partial craft, so what the stock gains and loses is exactly what the recipe says.

   The check adds a recipe's lines up per item before comparing: a recipe may name an item twice,
   and two lines that are each covered may not be covered together. A craft whose output would not
   fit is refused before anything is taken, so a full stock cannot eat the result. */

export interface Params {
  /** The most of one item the stock holds. */
  maxStock: number;
}

export const DEFAULT_PARAMS: Params = { maxStock: 99 };

export interface Line {
  item: string;
  count: number;
}

export interface Recipe {
  id: string;
  inputs: Line[];
  outputs: Line[];
}

export const EXAMPLE_RECIPES: Recipe[] = [
  { id: "plank", inputs: [{ item: "log", count: 1 }], outputs: [{ item: "plank", count: 4 }] },
  { id: "handle", inputs: [{ item: "plank", count: 2 }], outputs: [{ item: "handle", count: 1 }] },
  { id: "pick", inputs: [{ item: "handle", count: 1 }, { item: "stone", count: 3 }], outputs: [{ item: "pick", count: 1 }] },
];

export type Stock = Record<string, number>;

export type Outcome = "crafted" | "short" | "full";

export interface State {
  stock: Stock;
  /** What the last craft came to. */
  outcome: Outcome | null;
}

export type Action = { type: "gain"; item: string; count: number } | { type: "craft"; recipe: Recipe };

export function initialState(_params: Params = DEFAULT_PARAMS, stock: Stock = {}): State {
  return { stock, outcome: null };
}

/** How much of an item a list of lines names in all. */
export function amount(item: string, lines: Line[]): number {
  return lines.reduce((sum, l) => sum + (l.item === item ? l.count : 0), 0);
}

const have = (stock: Stock, item: string) => stock[item] ?? 0;

export function canAfford(stock: Stock, recipe: Recipe): boolean {
  return recipe.inputs.every((l) => amount(l.item, recipe.inputs) <= have(stock, l.item));
}

export function fits(stock: Stock, recipe: Recipe, params: Params): boolean {
  return recipe.outputs.every((l) => have(stock, l.item) - amount(l.item, recipe.inputs) + amount(l.item, recipe.outputs) <= params.maxStock);
}

export function reduce(state: State, action: Action, params: Params): State {
  if (action.type === "gain") {
    if (!(action.count > 0)) return state;
    return { ...state, stock: { ...state.stock, [action.item]: Math.min(params.maxStock, have(state.stock, action.item) + action.count) } };
  }
  const { recipe } = action;
  if (!canAfford(state.stock, recipe)) return { ...state, outcome: "short" };
  if (!fits(state.stock, recipe, params)) return { ...state, outcome: "full" };
  const stock = { ...state.stock };
  for (const l of recipe.inputs) stock[l.item] = have(stock, l.item) - l.count;
  for (const l of recipe.outputs) stock[l.item] = have(stock, l.item) + l.count;
  return { stock, outcome: "crafted" };
}
