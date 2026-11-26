# Camera Dead Zone

A dead zone is a box in the middle of the view where the character can move without the camera following. Only a character that leaves the box moves the camera, and only by the part that sticks out. Near the screen edge the camera is held so the character can never leave the view.

**Try it:** Step back and forth and hop inside the box: the meadow does not move at all. Walk on until it scrolls, then stop: she stays on the edge of the box, not in the middle. Dash: she runs ahead of the camera but never past the red line.

**Probier es:** Geh ein paar Schritte hin und her und hüpf in der Box: Die Wiese bewegt sich überhaupt nicht. Geh weiter, bis sie scrollt, und bleib stehen: Sie bleibt am Rand der Box, nicht in der Mitte. Sprinte: Sie läuft der Kamera davon, aber nie über die rote Linie.

Keys: `←` `→` walk, `Space` hop, `X` dash.

The blueprint with everything around it, good starting values, the usual mistakes and its checks: [https://spielerando.com/en/mechanics/camera-dead-zone](https://spielerando.com/en/mechanics/camera-dead-zone) ([Deutsch](https://spielerando.com/de/mechanics/camera-dead-zone)).
