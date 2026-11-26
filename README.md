# Spielerando examples: playable game mechanics

Little games in pixel art, one for each game mechanic on [spielerando.com](https://spielerando.com).
Each one is played by the tested code of its blueprint: the game reads your buttons, hands them to
that code and draws what comes back. Press Play, then open the code and change something.

Kleine Spiele in Pixel Art, eins für jede Spielmechanik auf [spielerando.com](https://spielerando.com/de).
Jedes wird vom getesteten Code seines Blueprints gespielt. Drück auf Play, öffne danach den Code und
ändere etwas.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```sh
npm install
npm start        # then open http://localhost:5173
npm test         # the blueprints' own tests, the recipes' tests, and every demo against its contract
```

Arrows or WASD move, Space or Z is the first button, X the second. On a phone, use the buttons
under the game.

## What is where

```
demos/<mechanic>/
  demo.ts            the little game: buttons in, the blueprint's code, a picture out
  reference.ts       the blueprint's code, the same file spielerando.com tests and shows
  reference.test.ts  its tests
  mechanic.json      the blueprint in words: what it is for, good starting values, the usual
                     mistakes, and its states and moves as a diagram
  README.md          what to try in this demo
kit/                 what every demo draws with: a stage of 240 by 135 pixels, a palette of 25
                     colours, sprites written as text, a beekeeper whose legs are placed by code
recipes/             the three code recipes the kit uses (pixel art from text, walk cycle, arm and
                     leg reach), each with its tests
play/page.ts         the page that lists the demos and runs the one you pick
test/demos.test.ts   holds every demo to its contract
```

## How a demo is built

A demo is one object with a handful of functions (`kit/demo.ts` is the whole contract):

- `start()` makes the world, plain data.
- `step(world, input)` is one sixtieth of a second: it reads the six buttons, calls the
  blueprint's `step` or `reduce` and keeps what it returns. The rule itself is never written a
  second time in the demo.
- `draw(world, stage)` paints all 240 by 135 pixels with the kit, in palette colours, without words.
- `state(world)` names the state of the blueprint's diagram the game is in. The test plays every
  demo with random presses and fails if it ever makes a move that the diagram does not have.
- `autoplay(tick, world)` is what the demo does while nobody plays.

Nothing here uses a game engine, an image file or a random number of its own. Every sprite is text
in `kit/sprites.ts`, turned into pixels by the recipe in `recipes/pixel-art-from-text`.

## Use one in your own game, with your AI

Paste this to your AI, with the name of the mechanic you want:

```text
I want [mechanic] in my game. In this folder is a working example: demos/[mechanic].

1. Read mechanic.json first and tell me in plain words which states it has and what moves
   it from one to the next. Draw them as a Mermaid state diagram.
2. Read reference.ts and reference.test.ts. Run the tests and show me that they pass.
3. Then fit reference.ts into my game. Keep its tests. Do not rewrite the rule in my game's
   own code: call it, as demos/[mechanic]/demo.ts does.
4. Add a test for every way my game uses it, run all tests and show me the output as printed.
   Only then tell me it is done.
```

## Where this comes from

This repository is written by a script from the files of spielerando.com: the code of the
mechanics and of the recipes is copied byte for byte, the demos and the kit with only their import
paths changed. If something here is wrong, it is wrong on the site too:
[open an issue](https://github.com/LegoFighter/spielerando.com-examples/issues) or write to
support@spielerando.com.

Licence: [LICENSE.md](LICENSE.md). In short: use all of it in your own games, free or paid; do not
republish the collection as a collection of your own.
