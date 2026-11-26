# Skill Tree

A skill tree lets players spend points on skills, and each skill can need others first. Every choice opens up later ones. What usually goes wrong is taking points back: only allow it if every skill that stays still has what it needs. Have your AI check the tree for loops and missing skills.

**Try it:** Buy smoke twice and calming, then try to give smoke back: it is refused, and the line to calming flashes red. Buy a third rank of smoke and that one can go back. Give calming back first and smoke can follow. The reset in the corner returns every point.

**Probier es:** Kauf Rauch zweimal und dann Beruhigen, und versuch, Rauch zurückzugeben: Es wird abgelehnt, und die Linie zum Beruhigen blinkt rot. Kauf einen dritten Rang Rauch, und der kann zurück. Gib zuerst Beruhigen zurück, dann kann Rauch folgen. Der Neuanfang in der Ecke gibt alle Punkte zurück.

Keys: `←` `→` `↑` `↓` move the frame, `Space` buy a rank, reset, `X` give a rank back.

The blueprint with everything around it, good starting values, the usual mistakes and its checks: [https://spielerando.com/en/mechanics/skill-tree](https://spielerando.com/en/mechanics/skill-tree) ([Deutsch](https://spielerando.com/de/mechanics/skill-tree)).
