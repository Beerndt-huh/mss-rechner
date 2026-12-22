# Sync zwischen Geräten

Freiwillig. Die App läuft ohne Sync wie bisher und mit Sync auch offline; abgeglichen wird, sobald Internet da ist.

## Code statt Konto

- „Sync einrichten“ erzeugt einen Code aus 26 zufälligen Zeichen (130 Bit) und 2 Prüfzeichen. Er wird auf dem
  zweiten Gerät eingegeben. Wer ihn kennt, kann die Daten lesen und ändern.
- Aus dem Code berechnet jedes Gerät (HKDF-SHA-256) die Fachnummer auf dem Server, einen Zugangsschlüssel und
  einen AES-256-GCM-Schlüssel. Der Server bekommt nur die ersten beiden; vom Zugangsschlüssel speichert er den Hash.
- Hochgeladen wird ein verschlüsselter Block, aufgefüllt auf Vielfache von 2 KB.
- Geht der Code verloren und ist kein Gerät mehr verbunden, ist die Kopie auf dem Server nicht mehr lesbar.
- Kein QR-Code: Er würde den Browser öffnen, und dessen Speicher ist von der iPhone-App auf dem
  Home-Bildschirm und von der Android-App getrennt.

## Zusammenführen

Je Fach (mit Punkten, Einzelnoten, Prüfungen und den Themen im Lernplan, `subject.topics`) gilt die neuere Änderung, ebenso je für Facharbeit, BLL,
Einstellungen, Prüfungstermine (alle Termine zusammen, `state.dates`) und Reihenfolge. Termine eines Fachs, das
beim Zusammenführen wegfällt, verwirft `normalize`. Ändern zwei Geräte **dasselbe** Fach, bevor sie sich abgleichen, geht die ältere
der beiden Änderungen verloren. Gelöschte Fächer bleiben als Vermerk erhalten, damit sie nicht zurückkommen.

Beim Verbinden ersetzt der Stand vom Server die Daten auf dem Gerät (nach Rückfrage). „Alle Daten löschen“
trennt zuerst den Sync und löscht nur auf diesem Gerät.

Wann: beim Start, beim Zurückkommen in die App, 3 Sekunden nach einer Änderung, jede Minute während der
Benutzung und über den Knopf. Ein fremder Stand erscheint erst, wenn gerade niemand tippt.

## Aufbau

- `src/app/sync/code.js` Code, Schlüssel, Verschlüsselung; `merge.js` Zeitmarken und Zusammenführen;
  `engine.js` Ablauf; `index.js` Anbindung an die App; `src/app/views/syncCard.js` Oberfläche
- `server/worker.js` Server, `server/wrangler.jsonc` Konfiguration, `server/check.mjs` prüft einen laufenden Server
- Der Server löscht ungenutzte Fächer nach 550 Tagen. Die Daten liegen in der EU (`JURISDICTION`).
- Bekommt der Zustand der App neue Felder, muss `DOC_VERSION` in `engine.js` steigen. Ältere Apps gleichen dann
  nicht mehr ab und bitten um ein Update, statt die neuen Felder zu verwerfen. Format 4 (Dezember 2026) kam mit
  den Prüfungsterminen, Format 5 (Dezember 2026) mit den Themen im Lernplan.

## Server einrichten (einmalig)

1. Auf <https://dash.cloudflare.com/sign-up> ein kostenloses Konto anlegen.
2. **Workers & Pages** öffnen. Unter „Your subdomain“ mit **Change** einen neutralen Namen wählen: Er steht
   später öffentlich in der Adresse `https://mss-sync.<name>.workers.dev`.
3. Dort unter **Account Details** die **Account ID** kopieren.
4. Unter **Account API tokens** → **Create Token** die Vorgabe **Edit Cloudflare Workers** wählen und auf das
   eigene Konto beschränken.
5. Beides als Secrets ablegen (die Befehle fragen den Wert ab):

   ```
   gh secret set CLOUDFLARE_ACCOUNT_ID -R Beerndt-huh/mss-rechner
   gh secret set CLOUDFLARE_API_TOKEN -R Beerndt-huh/mss-rechner
   gh workflow run Sync-Server -R Beerndt-huh/mss-rechner --ref main
   ```
6. Die Adresse steht danach in der Zusammenfassung des Workflows und kommt in `src/app/config.js`.

Läuft seit 18. Dezember 2026 unter <https://mss-sync.beerndt08.workers.dev>. Prüfen: `node server/check.mjs <Adresse>`.
