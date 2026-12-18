# MSS-Rechner

Abi-Rechner für die Mainzer Studienstufe in Rheinland-Pfalz (G9, Abitur ab 2027).

**Zur App:** <https://beerndt-huh.github.io/mss-rechner/> (mit Beispieldaten: <https://beerndt-huh.github.io/mss-rechner/?demo>)

- Schnitt je Halbjahr der Qualifikationsphase (11/2, 12/1, 12/2, 13), über alle oder nur die eingebrachten Kurse
- Block I mit automatischer Wahl der besten 36 Kurse unter allen Pflichtregeln
- Block II mit schriftlichen und mündlichen Prüfungen, BLL und Facharbeit
- Abiturdurchschnittsnote, Schritt für Schritt
- Einzelnoten (Kursarbeiten, andere Leistungen) als Schätzung der Halbjahrespunkte
- Übernahme aus Notan: Notenübersicht als PDF wählen, Vorschau prüfen, übernehmen
- Optionaler Sync zwischen Geräten über einen Code, ohne Konto und Ende-zu-Ende-verschlüsselt

Ohne Sync bleiben die Daten auf deinem Gerät, siehe [docs/DATENSCHUTZ.md](docs/DATENSCHUTZ.md). Ohne Gewähr: Verbindlich ist, was die Schule rechnet.
Die Regeln und ihre Quellen stehen in [docs/REGELN.md](docs/REGELN.md), der Stand der Arbeit in
[docs/PLAN.md](docs/PLAN.md).

## Android-App

Unter [Releases](https://github.com/Beerndt-huh/mss-rechner/releases/latest) liegt `mss-rechner.apk`: dieselbe
Web-App, aber aus der APK geladen (offline, ohne Browser). Jeder Push auf `main` baut sie, testet sie im
Emulator und veröffentlicht eine signierte Version mit höherer Versionsnummer, die sich über die alte
installiert und die Daten behält.

Der Signierschlüssel liegt außerhalb des Repos (Sicherungskopie aufheben: ohne ihn lässt sich ein Update nur
nach dem Deinstallieren installieren, und dabei gehen die Daten verloren). CI bekommt ihn über zwei Secrets:

```
cd ~/Documents/mss-rechner-signing
base64 -w0 release.p12 | gh secret set RELEASE_KEYSTORE_BASE64 -R Beerndt-huh/mss-rechner
sed -n 's/^store\/key password: //p' password.txt | gh secret set RELEASE_KEYSTORE_PASSWORD -R Beerndt-huh/mss-rechner
```

Ohne die Secrets baut und testet CI trotzdem alles, veröffentlicht aber keine APK (mit Warnung).
Danach eine Version von Hand anstoßen: `gh workflow run Android -R Beerndt-huh/mss-rechner --ref main`.

## Sync-Server

`server/` ist ein Cloudflare Worker mit einem Durable Object je Sync-Code. Er speichert nur verschlüsselte
Daten; wie das funktioniert, steht in [docs/SYNC.md](docs/SYNC.md). Der Workflow „Sync-Server“ testet und
veröffentlicht ihn, sobald zwei Secrets gesetzt sind (Anleitung ebenfalls in docs/SYNC.md).

## Entwickeln

Kein Build-Schritt, keine Abhängigkeiten. Tests: `node --test` (Node 22 oder neuer).
Zum Ausprobieren reicht ein beliebiger statischer Webserver im Projektordner.
Jeder Push auf `main` testet und veröffentlicht die Seite über GitHub Pages.
Die Android-Hülle liegt in `android/` (Kotlin, ein WebView); gebaut wird sie nur in GitHub Actions.
