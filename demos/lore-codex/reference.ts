/* A lore codex: a book of entries that fill in as the player finds their pieces. An entry has a fixed
   number of pieces (a torn page, a carving, an overheard story). Each piece found is new until the
   player reads it, and an entry is complete when every piece is found and read.

   Only what was found and what was read is saved. How many pieces an entry has comes from the game's
   catalog every time, never from the save: a later update can add a piece to an entry, and the saved
   copy must not decide that the entry is still complete.

   Time and randomness play no part. Everything here is a plain answer to "what has been found". */

export interface Params {
  /** The most entries the new-marker badge counts. Above this the badge shows "this many or more". */
  badgeCap: number;
  /** Pieces found before an entry shows its real name instead of question marks. */
  nameAfter: number;
}

export const DEFAULT_PARAMS: Params = { badgeCap: 9, nameAfter: 1 };

/** Every entry the game has, with how many pieces it holds. Each count is a whole number from 1 up. */
export type Catalog = Readonly<Record<string, number>>;

export interface EntryProgress {
  /** Piece numbers found, from 0, in order. */
  found: number[];
  /** Piece numbers read. Always a part of found. */
  read: number[];
}

export type Result = "found" | "already-found" | "read" | "nothing-to-read" | "unknown";

export interface State {
  entries: Record<string, EntryProgress>;
  /** What the last action did. */
  result: Result;
}

export type Action = { kind: "find"; entry: string; fragment: number } | { kind: "read"; entry: string };

export type Phase = "hidden" | "new" | "read" | "done";

export function initialState(_params: Params = DEFAULT_PARAMS): State {
  return { entries: {}, result: "nothing-to-read" };
}

function totalOf(catalog: Catalog, entry: string): number {
  const total = Object.hasOwn(catalog, entry) ? catalog[entry] : 0;
  return Number.isInteger(total) && total >= 1 ? total : 0;
}

/** What the player sees of one entry: pieces found, pieces still unread, pieces in all. Pieces the
    catalog no longer has do not count. */
export function progress(state: State, catalog: Catalog, entry: string): { found: number; unread: number; total: number } {
  const total = totalOf(catalog, entry);
  const own = state.entries[entry];
  if (!own || total === 0) return { found: 0, unread: 0, total };
  const found = own.found.filter((n) => n < total);
  const unread = found.filter((n) => !own.read.includes(n));
  return { found: found.length, unread: unread.length, total };
}

export function phase(state: State, catalog: Catalog, entry: string): Phase {
  const { found, unread, total } = progress(state, catalog, entry);
  if (found === 0) return "hidden";
  if (unread > 0) return "new";
  return found === total ? "done" : "read";
}

/** The name is shown once enough pieces are found, or once all of a short entry are. */
export function nameShown(state: State, catalog: Catalog, entry: string, params: Params = DEFAULT_PARAMS): boolean {
  const { found, total } = progress(state, catalog, entry);
  return found > 0 && found >= Math.min(params.nameAfter, total);
}

/** The badge on the codex button: how many entries have something unread. */
export function badge(state: State, catalog: Catalog, params: Params = DEFAULT_PARAMS): { count: number; more: boolean } {
  const waiting = Object.keys(catalog).filter((entry) => progress(state, catalog, entry).unread > 0).length;
  return { count: Math.min(waiting, params.badgeCap), more: waiting > params.badgeCap };
}

export function reduce(state: State, action: Action, catalog: Catalog, _params: Params = DEFAULT_PARAMS): State {
  const total = totalOf(catalog, action.entry);
  if (total === 0) return { ...state, result: "unknown" };
  const own = state.entries[action.entry] ?? { found: [], read: [] };

  if (action.kind === "find") {
    const n = action.fragment;
    if (!Number.isInteger(n) || n < 0 || n >= total) return { ...state, result: "unknown" };
    if (own.found.includes(n)) return { ...state, result: "already-found" };
    const found = [...own.found, n].sort((a, b) => a - b);
    return { entries: { ...state.entries, [action.entry]: { found, read: own.read } }, result: "found" };
  }

  if (progress(state, catalog, action.entry).unread === 0) return { ...state, result: "nothing-to-read" };
  const read = [...own.found.filter((n) => n < total)];
  return { entries: { ...state.entries, [action.entry]: { found: own.found, read } }, result: "read" };
}

/** Brings a saved state into line with today's catalog: entries the game dropped are removed, pieces
    past an entry's new length are removed, and nothing counts as read that was not found. */
export function restore(saved: Pick<State, "entries">, catalog: Catalog): State {
  const entries: Record<string, EntryProgress> = {};
  for (const [entry, own] of Object.entries(saved.entries)) {
    const total = totalOf(catalog, entry);
    const keep = (list: number[]) => [...new Set(list)].filter((n) => Number.isInteger(n) && n >= 0 && n < total).sort((a, b) => a - b);
    const found = keep(own.found);
    if (total === 0 || found.length === 0) continue;
    entries[entry] = { found, read: keep(own.read).filter((n) => found.includes(n)) };
  }
  return { entries, result: "nothing-to-read" };
}
