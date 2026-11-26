# Autosave

Autosave writes the player's progress by itself. It waits until the player has stopped changing things for a moment, but never longer than a set time, and only at a calm moment. Leaving the game saves at once, and a failed save is tried again after a wait that grows.

**Try it:** Pour again while the bee is still flying: the chest gets the old number, and a second save follows, because your new honey was not in the first. Lock the chest and watch each failed try wait longer. Keep pouring without a pause: after 60 seconds it saves anyway.

**Probier es:** Füll noch mal ab, während die Biene fliegt: Die Truhe bekommt die alte Zahl, und ein zweites Speichern folgt, weil dein neuer Honig nicht im ersten war. Schließ die Truhe ab und sieh, wie jeder Fehlschlag länger wartet. Füll ohne Pause weiter: Nach 60 Sekunden wird trotzdem gespeichert.

Keys: `Space` pour honey, `X` walk out (quit), `↓` lock or unlock the chest.

The blueprint with everything around it, good starting values, the usual mistakes and its checks: [https://spielerando.com/en/mechanics/autosave](https://spielerando.com/en/mechanics/autosave) ([Deutsch](https://spielerando.com/de/mechanics/autosave)).
