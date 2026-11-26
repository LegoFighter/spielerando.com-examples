# Minimap and Fog of War

Fog of war hides the map until the player sees it. Every cell is never seen, in sight or remembered. Sight reaches a set distance and stops at walls. A remembered cell shows what it looked like when last seen, even if it has changed. The minimap is a window around the player that draws each cell by its fog.

**Try it:** Walk through the door to the jar and come back: the map still shows the door open, and it turns shut only when it is in sight again, with a mark where the map was wrong. Start a new run and the cellar is black again; read the scroll and the jar appears dim through the walls.

**Probier es:** Geh durch die Tür zum Glas und komm zurück: Die Karte zeigt die Tür noch offen, zu wird sie erst, wenn du sie wieder siehst, mit einem Zeichen dort, wo die Karte falsch lag. Starte einen neuen Lauf, und der Keller ist wieder schwarz; lies die Schriftrolle, und das Glas erscheint matt durch die Wände.

Keys: `←` `→` `↑` `↓` walk, `Space` read the map scroll, `X` new run.

The blueprint with everything around it, good starting values, the usual mistakes and its checks: [https://spielerando.com/en/mechanics/minimap-and-fog-of-war](https://spielerando.com/en/mechanics/minimap-and-fog-of-war) ([Deutsch](https://spielerando.com/de/mechanics/minimap-and-fog-of-war)).
