/* The page of the examples: a card for every demo in demos.json, and the game itself once you
   press Play. The same six buttons as on spielerando.com: arrows or WASD, Space or Z, and X. */

import { BUTTONS, type Button, type Demo, TICK, inputOf } from "../kit/demo.ts";
import { H, W, newStage } from "../kit/stage.ts";

interface Listed {
  slug: string;
  name: string;
  summary: string;
  try: string;
  controls: { buttons: Button[]; en: string }[];
  states: Record<string, string>;
}

const KEYS: Record<string, Button> = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  Space: "a", KeyZ: "a", KeyJ: "a", Enter: "a", KeyX: "b", KeyK: "b", ShiftLeft: "b", ShiftRight: "b",
};
const SIGN: Record<Button, string> = { left: "←", right: "→", up: "↑", down: "↓", a: "A", b: "B" };
const KEY_NAME: Record<Button, string> = { left: "←", right: "→", up: "↑", down: "↓", a: "Space", b: "X" };

function play(card: HTMLElement, listed: Listed, demo: Demo<unknown>) {
  const screen = card.querySelector<HTMLElement>(".screen")!;
  screen.innerHTML = "";
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  screen.append(canvas);
  screen.tabIndex = 0;
  const context = canvas.getContext("2d")!;
  const stage = newStage();
  const image = new ImageData(stage.data as unknown as Uint8ClampedArray<ArrayBuffer>, W, H);
  const keys = new Set<Button>();
  const touch = new Set<Button>();
  const state = card.querySelector<HTMLElement>(".state")!;
  let world = demo.start();
  let before: Button[] = [];
  let tick = 0;
  let idle = 0;

  const pads = card.querySelector<HTMLElement>(".pads")!;
  for (const button of BUTTONS.filter((b) => listed.controls.some((c) => c.buttons.includes(b)))) {
    const pad = document.createElement("button");
    pad.textContent = SIGN[button];
    const hold = (down: boolean) => (event: Event) => {
      event.preventDefault();
      if (down) touch.add(button);
      else touch.delete(button);
      pad.classList.toggle("held", down);
    };
    pad.addEventListener("pointerdown", hold(true));
    for (const up of ["pointerup", "pointerleave", "pointercancel"]) pad.addEventListener(up, hold(false));
    pads.append(pad);
  }
  const again = document.createElement("button");
  again.textContent = "Start again";
  again.addEventListener("click", () => {
    world = demo.start();
    before = [];
    tick = 0;
    idle = 0;
    screen.focus();
  });
  pads.append(again);

  const key = (down: boolean) => (event: KeyboardEvent) => {
    const button = KEYS[event.code];
    if (!button || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (down) keys.add(button);
    else keys.delete(button);
  };
  screen.addEventListener("keydown", key(true));
  screen.addEventListener("keyup", key(false));
  screen.addEventListener("blur", () => keys.clear());

  let last = 0;
  let owed = 0;
  const frame = (time: number) => {
    requestAnimationFrame(frame);
    owed = Math.min(owed + (time - (last || time)) / 1000, 0.1);
    last = time;
    let stepped = false;
    while (owed >= TICK) {
      const held = [...new Set([...keys, ...touch])];
      idle = held.length > 0 ? 0 : idle + 1;
      // after twelve seconds without a press the demo plays itself again
      const now = idle > 720 ? demo.autoplay(tick, world) : held;
      world = demo.step(world, inputOf(now, before));
      before = now;
      tick++;
      owed -= TICK;
      stepped = true;
    }
    if (!stepped) return;
    demo.draw(world, stage);
    context.putImageData(image, 0, 0);
    const id = demo.state ? demo.state(world) : "";
    state.textContent = listed.states[id] ?? id;
    state.hidden = !id;
  };
  screen.focus();
  requestAnimationFrame(frame);
}

async function main() {
  const list: Listed[] = await (await fetch("/demos.json")).json();
  const grid = document.getElementById("demos")!;
  for (const listed of list) {
    const card = document.createElement("section");
    card.className = "demo";
    card.dataset.find = `${listed.slug} ${listed.name} ${listed.summary}`.toLowerCase();
    const keys = listed.controls.map((c) => `${c.buttons.map((b) => `<kbd>${KEY_NAME[b]}</kbd>`).join(" ")} ${c.en}`).join(" · ");
    card.innerHTML = `<div class="screen"><button type="button">▶ Play</button></div><div class="pads"></div><span class="state" hidden></span><h2></h2><p class="summary"></p><p><small class="try"></small></p><p><small>${keys}</small></p><p><small><a href="https://spielerando.com/en/mechanics/${listed.slug}">The blueprint</a> · <code>demos/${listed.slug}/</code></small></p>`;
    card.querySelector("h2")!.textContent = listed.name;
    card.querySelector(".summary")!.textContent = listed.summary;
    card.querySelector(".try")!.textContent = listed.try;
    card.querySelector(".screen button")!.addEventListener("click", async () => play(card, listed, (await import(`/dist/demo-${listed.slug}.js`)).demo));
    grid.append(card);
  }
  const find = document.getElementById("find") as HTMLInputElement;
  find.addEventListener("input", () => {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const card of grid.children as HTMLCollectionOf<HTMLElement>) card.hidden = !words.every((word) => card.dataset.find!.includes(word));
  });
}

main();
