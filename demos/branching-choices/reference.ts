/* Branching choices: a story is a set of scenes, and each scene offers choices that lead to other
   scenes. A choice can need a flag, be blocked by a flag, set flags when taken, and be used up after
   one use. The reader can go back, and going back restores the flags too.

   The story is data that comes in with each call. There is no clock and no randomness. */

export interface Params {
  /** The most choices shown at once. */
  maxChoices: number;
  /** 1: choices the reader cannot take yet are shown, greyed out, after the open ones. 0: they are hidden. */
  showLockedChoices: number;
  /** How many scenes the reader can go back through. 0 turns going back off. */
  historyLimit: number;
}

export const DEFAULT_PARAMS: Params = { maxChoices: 4, showLockedChoices: 1, historyLimit: 20 };

export interface Choice {
  id: string;
  /** The scene this leads to. */
  to: string;
  /** Flags that must all be set. */
  needs?: string[];
  /** Flags that must all be unset. */
  unless?: string[];
  /** Flags set when taken. */
  sets?: string[];
  /** Gone for good once taken in this scene. */
  once?: boolean;
}

export interface Scene {
  /** A scene the story ends in. It offers no choices. */
  ending?: boolean;
  choices: Choice[];
}

export interface Story {
  start: string;
  scenes: Record<string, Scene>;
}

export const STORY: Story = {
  start: "crossroads",
  scenes: {
    crossroads: {
      choices: [
        { id: "forest", to: "forest" },
        { id: "town", to: "town" },
        { id: "gate", to: "castle", needs: ["has-key"] },
        { id: "jump", to: "pit" },
      ],
    },
    forest: { choices: [{ id: "take-key", to: "crossroads", sets: ["has-key"], once: true }, { id: "return", to: "crossroads" }] },
    town: { choices: [{ id: "talk", to: "market" }, { id: "peek", to: "well" }] },
    market: { choices: [{ id: "sail", to: "harbor" }] },
    well: { choices: [{ id: "drop", to: "pit" }] },
    harbor: { ending: true, choices: [] },
    castle: { ending: true, choices: [] },
    // A scene that is not an ending and offers nothing: the reader is stuck here until going back.
    pit: { choices: [] },
  },
};

interface Snapshot {
  scene: string;
  flags: string[];
  taken: string[];
}

export type Phase = "choosing" | "single" | "stuck" | "ended";

export interface State {
  scene: string;
  flags: string[];
  /** "scene/choice" for every used-up choice. */
  taken: string[];
  /** The scenes behind the reader, newest last, with the flags they had. */
  trail: Snapshot[];
  /** How many choices the reader can take right now. */
  options: number;
  ended: boolean;
  outcome: "ok" | "refused" | "ignored";
}

export type Action = { type: "choose"; choice: string } | { type: "back" };

export interface Shown {
  id: string;
  locked: boolean;
}

const key = (scene: string, choice: string) => `${scene}/${choice}`;

function isOpen(c: Choice, scene: string, flags: string[], taken: string[]): boolean {
  if (c.once && taken.includes(key(scene, c.id))) return false;
  if (c.needs?.some((f) => !flags.includes(f))) return false;
  if (c.unless?.some((f) => flags.includes(f))) return false;
  return true;
}

/** What the reader sees: open choices first, then (if asked) locked ones, never more than the limit.
    A choice that is used up is gone, not locked. */
export function shown(state: Pick<State, "scene" | "flags" | "taken">, story: Story, params: Params): Shown[] {
  const scene = story.scenes[state.scene];
  if (!scene || scene.ending) return [];
  const live = scene.choices.filter((c) => !(c.once && state.taken.includes(key(state.scene, c.id))));
  const open = live.filter((c) => isOpen(c, state.scene, state.flags, state.taken)).map((c) => ({ id: c.id, locked: false }));
  const locked = params.showLockedChoices >= 1 ? live.filter((c) => !isOpen(c, state.scene, state.flags, state.taken)).map((c) => ({ id: c.id, locked: true })) : [];
  return [...open, ...locked].slice(0, Math.max(1, Math.floor(params.maxChoices)));
}

function countOpen(scene: string, flags: string[], taken: string[], story: Story, params: Params): number {
  return shown({ scene, flags, taken }, story, params).filter((s) => !s.locked).length;
}

export function initialState(params: Params = DEFAULT_PARAMS, story: Story = STORY): State {
  return { scene: story.start, flags: [], taken: [], trail: [], options: countOpen(story.start, [], [], story, params), ended: story.scenes[story.start]?.ending === true, outcome: "ok" };
}

/** Which state of the diagram the reader is in. */
export function phase(state: State): Phase {
  if (state.ended) return "ended";
  if (state.options === 0) return "stuck";
  return state.options === 1 ? "single" : "choosing";
}

/** Problems an author would want to hear about: links to scenes that do not exist, scenes nobody can
    leave, and more choices than fit on screen. An empty list means none found. */
export function checkStory(story: Story, params: Params = DEFAULT_PARAMS): string[] {
  const problems: string[] = [];
  if (!story.scenes[story.start]) problems.push(`the start scene "${story.start}" does not exist`);
  for (const [id, scene] of Object.entries(story.scenes)) {
    if (!scene.ending && scene.choices.length === 0) problems.push(`scene "${id}" is not an ending and offers no choice`);
    if (scene.ending && scene.choices.length > 0) problems.push(`scene "${id}" is an ending but has choices`);
    if (scene.choices.length > params.maxChoices) problems.push(`scene "${id}" has more choices than the limit, the last ones can never be taken`);
    for (const c of scene.choices) if (!story.scenes[c.to]) problems.push(`choice "${id}/${c.id}" leads to "${c.to}", which does not exist`);
  }
  return problems;
}

export function reduce(state: State, action: Action, params: Params, story: Story = STORY): State {
  if (state.ended) return { ...state, outcome: "refused" };

  if (action.type === "back") {
    if (state.trail.length === 0) return { ...state, outcome: "refused" };
    const last = state.trail[state.trail.length - 1];
    return { ...state, ...last, trail: state.trail.slice(0, -1), options: countOpen(last.scene, last.flags, last.taken, story, params), ended: false, outcome: "ok" };
  }

  const scene = story.scenes[state.scene];
  const choice = scene?.choices.find((c) => c.id === action.choice);
  if (!choice) return { ...state, outcome: "ignored" };
  // Only a choice the reader can see and take goes through. A locked one is refused.
  if (!shown(state, story, params).some((s) => s.id === choice.id && !s.locked)) return { ...state, outcome: "refused" };
  // A link to nowhere changes nothing, not even the flags.
  const target = story.scenes[choice.to];
  if (!target) return { ...state, outcome: "refused" };

  const flags = [...new Set([...state.flags, ...(choice.sets ?? [])])];
  const taken = choice.once ? [...state.taken, key(state.scene, choice.id)] : state.taken;
  const limit = Math.max(0, Math.floor(params.historyLimit));
  const trail = limit === 0 ? [] : [...state.trail, { scene: state.scene, flags: state.flags, taken: state.taken }].slice(-limit);
  return { scene: choice.to, flags, taken, trail, options: countOpen(choice.to, flags, taken, story, params), ended: target.ending === true, outcome: "ok" };
}
