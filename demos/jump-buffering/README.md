# Jump Buffering

Jump buffering remembers a jump press for a moment, so a press just before landing still gives a jump as soon as the character touches down. Start near 0.12 seconds. Start the jump first, then check if the button is still down, or a quick buffered press can give a full jump.

**Try it:** Run right and press jump just before each landing, holding it: she hops on without a stop. Press while she is still high up: the blue bar runs out, the red cross shows the press was dropped, and she runs off the stump. Tap instead of holding: the kept jump is only a small hop.

**Probier es:** Renn nach rechts und drück Springen kurz vor jeder Landung und halt es: Sie hüpft ohne Halt weiter. Drück, solange sie noch hoch oben ist: Der blaue Balken läuft ab, das rote Kreuz zeigt, dass der Druck verworfen wurde, und sie rennt über den Stumpf hinaus. Tipp statt zu halten: Der gemerkte Sprung ist nur ein kleiner Hüpfer.

Keys: `←` `→` run, `Space` jump.

The blueprint with everything around it, good starting values, the usual mistakes and its checks: [https://spielerando.com/en/mechanics/jump-buffering](https://spielerando.com/en/mechanics/jump-buffering) ([Deutsch](https://spielerando.com/de/mechanics/jump-buffering)).
