# Working in this project

These are small playable demos of game mechanics from https://spielerando.com. The person you work
with may have no programming background. Talk to them in plain words and in their language; keep
code and comments in English.

Each demo in `demos/<mechanic>/` is driven by `reference.ts`, the tested code of that mechanic.
`mechanic.json` describes it in words and holds its states and moves (`model`).

## The loop, for every change

1. **Model first.** Read `mechanic.json` before you touch code. If a change touches how the
   mechanic behaves, say in plain words which states and moves it changes, and change the `model`
   there first.
2. **Then the code.** The rule lives in `reference.ts`. A demo calls it and never works the rule
   out a second time. If the rule has to change, change `reference.ts` and its tests, not the demo.
3. **Run the tests.** Run `npm test` and paste the summary it prints. It runs the mechanics' own
   tests, and `test/demos.test.ts` plays every demo with random presses: a change of state that is
   not a move of the model fails.
4. **Only then say it is done,** with the output of `npm test` in the same message. Never write
   "done", "works" or "tested" without it.

## Rules

- Never edit or delete a test to make it pass. If you believe a test is wrong, say why and ask.
- A demo is the same on every run: no `Math.random`, no clock. Use `scatter` from `kit/stage.ts`.
- A demo draws no words. Numbers, bars and pictures only.
- New things to draw are written as text with `make` from `kit/sprites.ts`, in the palette's letters.
- If a command fails to start or you cannot run it, say so. Never describe output you did not get.
- Say "I don't know" when you do not know.
