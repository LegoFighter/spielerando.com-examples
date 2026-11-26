# Procedural Dungeons

A procedural dungeon is made from a seed number, so the same seed always gives the same dungeon. Rooms are placed without touching, joined left to right so all of it can be reached, then checked. A failed dungeon is made again from the same random sequence, and after enough failures a plain, safe one is used.

**Try it:** Press dig again on any floor and watch: the same rooms drop in the same order and the stairs end up in the same place. Go down to the third floor, which wants the stairs 85 steps away on a map this size: try after try fails, the counter climbs to 20, and then the plain row of rooms appears instead of the game hanging.

**Probier es:** Drück auf einem Stockwerk Neu graben und sieh zu: Dieselben Räume fallen in derselben Reihenfolge, und die Treppe landet am selben Ort. Geh ins dritte Stockwerk, das die Treppe 85 Schritte entfernt will, auf einer Karte dieser Größe: Versuch um Versuch scheitert, der Zähler steigt auf 20, und dann erscheint die schlichte Reihe von Räumen, statt dass das Spiel hängen bleibt.

Keys: `←` `→` `↑` `↓` walk to the stairs, `X` dig again, same seed, `Space` next floor down.

The blueprint with everything around it, good starting values, the usual mistakes and its checks: [https://spielerando.com/en/mechanics/procedural-dungeons](https://spielerando.com/en/mechanics/procedural-dungeons) ([Deutsch](https://spielerando.com/de/mechanics/procedural-dungeons)).
