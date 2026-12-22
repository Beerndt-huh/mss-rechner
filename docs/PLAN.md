# Plan: MSS-Rechner

Web-App (läuft auf iPhone und Android im Browser und lässt sich auf den Homescreen legen) plus eine
Android-APK mit derselben Seite. Rechnet Halbjahresschnitte, Block I, Block II und den Abischnitt für die
Mainzer Studienstufe (Rheinland-Pfalz, G9, Abitur ab 2027). Daten bleiben auf dem Gerät, kein Konto;
Sync nur auf Wunsch.

Technik: HTML, CSS und JavaScript-Module ohne Build-Schritt und ohne Abhängigkeiten. Tests mit `node --test`.
Hosting: GitHub Pages. APK: dünne Android-WebView-Hülle, gebaut in GitHub Actions.

## Phasen

| Phase | Inhalt | Stand |
|---|---|---|
| 0 | Regeln festzurren, Quellen und Annahmen in [REGELN.md](REGELN.md) | erledigt |
| 1 | Rechenkern `src/core`: Block I mit automatischer Kurswahl, Block II, Abinote, Halbjahresschnitte, Einzelnoten; Tests mit den Beispielen der Broschüre | erledigt |
| 2 | Web-App-Gerüst: Einrichtung (Fächer, LF/GF, Prüfungsfächer 1–5, Facharbeit, BLL), Halbjahrespunkte eintragen, Speichern auf dem Gerät, offline (Service Worker), Homescreen-Symbol, GitHub Pages. Dazu schon: Ergebnis-Ansicht mit Halbjahresschnitten und Block I, Schätzung fehlender Punkte mit dem Fachschnitt, Beispieldaten unter `?demo` | erledigt |
| 3 | Einzelnoten je Fach und Halbjahr (Kursarbeiten, andere Leistungen); daraus geschätzte Halbjahrespunkte, durch die echten Zeugnispunkte ersetzbar. Tipp auf ein Fach in „Noten“; neuestes Halbjahr zuerst. Reihenfolge der Schätzung: Zeugnispunkte > Einzelnoten > Fachschnitt > Schnitt aller Kurse | erledigt |
| 4 | Auswertung: Halbjahresschnitte (Umschalter alle / nur eingebrachte Kurse), Block-I-Tabelle mit Pflicht / gewählt / nicht eingebracht, Block II, Abischnitt Schritt für Schritt erklärt, Warnungen. Prüfungsergebnisse unter „Noten“; fehlende werden mit dem Kursschnitt des Fachs geschätzt und als Prognose markiert | erledigt |
| 5 | Prognose: fehlende Noten schätzen, Zielrechner („Was brauche ich in den Prüfungen für 2,0?“). Der Zielrechner sucht den kleinsten gleichen Punktwert für alle offenen Prüfungen, mit dem Block II reicht und bestanden ist (`src/app/target.js`) | erledigt |
| 6 | Android-APK: WebView-Hülle, Signierschlüssel außerhalb des Repos (`~/Documents/mss-rechner-signing`), Release bei jedem Push auf main. Emulator-Test in CI prüft Laden, Rechnen und Brücke und legt Screenshots ab | erledigt |
| 7 | Datensicherung (Export/Import als Datei), Bereich „Mehr“ (Installieren, Über, Version), Version 1.0. Test auf echten Geräten steht noch aus | erledigt bis auf den Gerätetest |
| 8 | Optionaler Sync zwischen Geräten: Code statt Konto, Ende-zu-Ende-verschlüsselt, Server auf Cloudflare ([SYNC.md](SYNC.md)), Datenschutztext | erledigt; Server seit 18.12.2026 unter `https://mss-sync.beerndt08.workers.dev` |
| 9 | Andere Leistungen in Teile gliedern (mündlich, HÜ, Test, Referat, Sonstiges, eigene) mit selbst eingetragenen Gewichten | erledigt |
| 10 | Übernahme aus Notan: Notenübersicht (PDF) wird auf dem Gerät gelesen (`src/app/pdf.js`, `src/app/notan.js`); Notan-Halbjahre 2–5 → 11/2–13, Zeugnispunkte, Einzelnoten je Spalte (selbst zuordenbar), Leistungs- und Prüfungsfächer aus Block 2; ersetzen oder in gleichnamige Fächer übernehmen | erledigt |
| 11 | Gewicht je Einzelnote (z. B. 0,5×), in der Bearbeiten-Leiste wählbar und aus Notan übernommen; Sync-Format 3 | erledigt |
| 12 | „Was brauche ich?“ je Halbjahr ohne Zeugnispunkte: Ziel (1–15 P., Vorgabe Schätzung + 1, nur im Speicher) wählen; die App zeigt die nötige Punktzahl der nächsten Kursarbeit und der nächsten anderen Leistung (bei Gewichten je Teil), „schon sicher“ oder „nicht erreichbar“ (`src/core/needed.js`) | erledigt |
| 13 | „Wo lohnt sich Lernen?“ im Ergebnis: offene Kurse und Prüfungen nach ihrer Wirkung (+1/+3 Punkte → Abipunkte, mit echter Neuberechnung) sortiert, Ausprobieren ohne Speichern (`src/app/leverage.js`) | erledigt |
| 14 | Prüfungstermine: Datum (Uhrzeit und Raum freiwillig) je Prüfung (schriftlich PF 1–3, mündlich PF 1–5) und eigene Termine unter „Noten“; Countdown zur nächsten Prüfung oben in „Noten“ und im „Ergebnis“ unter dem Abischnitt; Export als .ics-Kalenderdatei (`src/app/dates.js`, `src/app/views/datesCard.js`); Sync-Format 4 | erledigt |
| 15 | „Mündliche Prüfung – lohnt sie sich?“ im Ergebnis: je schriftlichem Prüfungsfach ohne mündliches Ergebnis rechnet die App mündlich 0–15 mit dem echten Rechenweg durch und zeigt, ab wann es besser wird (mit Notenstufen), ab wann schlechter, ob es das Bestehen rettet oder kostet; Punkteleiste zum Antippen, Hinweis unter „Abiturprüfungen“; nichts gespeichert, kein neues Feld (`src/app/oral.js`, `src/app/views/oralCard.js`) | erledigt |
| 16 | Lernplan unter „Noten“: Themen je Prüfungsfach selbst eintragen (Enter fügt hinzu, Antippen benennt um oder entfernt), Status offen → angefangen → sitzt per Antippen, Fortschritt je Fach („7 von 12 Themen sitzen“, Balken, nächste Prüfung); Countdown zeigt „7/12 Themen“; je Fach höchstens 60 Themen à 80 Zeichen, gespeichert im Fach (`subject.topics`), daher vom Sync je Fach mit abgeglichen (`src/app/topics.js`, `src/app/views/topicsCard.js`); Sync-Format 5 | erledigt |
| 17 | Rückgängig: Nach Entfernen (Note, Fach, Teil, eigener Termin, Facharbeit/BLL), Sicherung laden, Notan-Übernahme und „Alle Daten löschen“ erscheint unten eine Meldung mit „Rückgängig“ (7 s, bleibt unter Zeiger/Fokus; auch Strg+Z). Verlauf nur im Speicher (`src/app/undo.js`, `src/app/toast.js`, `update`/`replace` mit `{ undo }` in `store.js`); gilt nur, solange seitdem nichts anderes geändert wurde, ein Stand vom Sync beendet ihn; das Rückgängig wird gespeichert und abgeglichen wie eine Änderung. Nachfragen beim Entfernen einer Note oder eines Teils entfallen | erledigt |
| 18 | Notenverlauf: Liniendiagramm (selbst gezeichnetes SVG) des Schnitts je Halbjahr im Ergebnis, mit „alle Kurse / nur eingebrachte“, Punkte- und Notenachse und Unterkurs-Band; Verlauf je Fach in den Einzelnoten und als kleine Linie in der Punktetabelle (nur auf breiten Bildschirmen). Schätzungen hohl und gestrichelt, Werte als Text für Screenreader (`src/app/chart.js`, `src/app/views/trendChart.js`) | erledigt |
| 19 | Termine aus einem Schulplan übernehmen: veröffentlichte Termine der schriftlichen Abiturprüfungen (ohne Schulnamen; die Auswahl zeigt die Termine) für die schriftlichen Prüfungsfächer eintragen; vorhandene Termine bleiben (`src/app/schools.js`) | erledigt |

Die Phasen 2–4 hatten Vorrang (schriftliche Prüfungen Anfang 2027); Phase 4 kam vor Phase 3.

## Entscheidungen

- Für andere nutzbar, ohne App Store: deshalb Web-App plus APK statt nativer iOS-App.
- Nur G9 und nur die Regeln ab Abitur 2027.
- Kurswahl automatisch; das 4. und 5. Prüfungsfach gibt man an, deren Kurse sind dann alle Pflicht.
- Halbjahresschnitt wahlweise über alle belegten oder nur über die eingebrachten Kurse.
- Name: MSS-Rechner. Eigenes Design, kein Nachbau einer anderen App.

## Datenmodell des Rechenkerns

Ein Fach: `{ id, name, area, level: 'LF'|'GF', examNo, mandatoryHours, newLanguage, singleOnly, courses: [q1..q4] }`,
Kurspunkte 0–15 oder `null` für „nicht belegt“. Noch nicht benotete Kurse füllt die Oberfläche vor der
Rechnung mit dem Fachschnitt (`src/app/state.js`, `toCoreProfile`) und markiert sie; Phase 5 macht daraus
eine richtige Prognose.

## Aufbau der Web-App

- `index.html`, `styles.css`, `manifest.webmanifest`, `sw.js` (offline), `icons/`
- `src/app/state.js`: Zustand, Laden/Prüfen gespeicherter Daten, Umwandlung für den Rechenkern (ohne DOM, getestet)
- `src/app/evaluate.js`: alles für die Ergebnis-Ansicht (ohne DOM, getestet)
- `src/app/store.js`: Speichern in `localStorage`; `?demo` lädt Beispieldaten und speichert nichts; benannte Änderungen (`{ undo: '…' }`) lassen sich rückgängig machen (`src/app/undo.js`, Meldung in `src/app/toast.js`)
- `src/app/views/`: die vier Ansichten Fächer, Noten, Ergebnis, Mehr
- `src/app/dates.js`: Prüfungstermine, Countdown und .ics-Datei (ohne DOM, getestet)
- `src/app/target.js`: Zielrechner; `src/app/leverage.js`: „Wo lohnt sich Lernen?“; `src/app/oral.js`: „Mündliche Prüfung – lohnt sie sich?“; `src/app/backup.js`: Sicherung; `src/app/version.js`: wird bei der Veröffentlichung gestempelt
- `src/app/topics.js`: Lernplan, Themen je Prüfungsfach (ohne DOM, getestet)
- `src/app/chart.js`: Notenverlauf (Daten, Geometrie, Screenreader-Text; ohne DOM, getestet), gezeichnet in `src/app/views/trendChart.js`
- `src/app/sync/`: Sync (Code und Verschlüsselung, Zusammenführen, Ablauf, Anbindung); `server/`: Sync-Server
- `android/`: WebView-Hülle; lädt die Seite aus den Assets unter `https://appassets.androidplatform.net/assets/web/`,
  `window.MssAndroid.saveFile` speichert Sicherungen, `saveCalendar` Kalenderdateien, die Dateiauswahl lädt sie; kein Service Worker in der App
- Neue Dateien müssen in `sw.js` eingetragen werden; ein Test prüft das. Der Pages-Workflow benennt den
  Offline-Speicher nach dem Commit, damit jede Veröffentlichung als Ganzes ausgetauscht wird.
