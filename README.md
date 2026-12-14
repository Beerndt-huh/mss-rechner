# MSS-Rechner

Abi-Rechner für die Mainzer Studienstufe in Rheinland-Pfalz (G9, Abitur ab 2027).

**Zur App:** <https://beerndt-huh.github.io/mss-rechner/> (mit Beispieldaten: <https://beerndt-huh.github.io/mss-rechner/?demo>)

- Schnitt je Halbjahr der Qualifikationsphase (11/2, 12/1, 12/2, 13), über alle oder nur die eingebrachten Kurse
- Block I mit automatischer Wahl der besten 36 Kurse unter allen Pflichtregeln
- Block II mit schriftlichen und mündlichen Prüfungen, BLL und Facharbeit
- Abiturdurchschnittsnote, Schritt für Schritt
- Einzelnoten (Kursarbeiten, andere Leistungen) als Schätzung der Halbjahrespunkte

Die Daten bleiben auf deinem Gerät. Ohne Gewähr: Verbindlich ist, was die Schule rechnet.
Die Regeln und ihre Quellen stehen in [docs/REGELN.md](docs/REGELN.md), der Stand der Arbeit in
[docs/PLAN.md](docs/PLAN.md).

## Entwickeln

Kein Build-Schritt, keine Abhängigkeiten. Tests: `node --test` (Node 22 oder neuer).
Zum Ausprobieren reicht ein beliebiger statischer Webserver im Projektordner.
Jeder Push auf `main` testet und veröffentlicht die Seite über GitHub Pages.
