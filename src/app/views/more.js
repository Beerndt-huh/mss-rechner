import { h } from '../dom.js';
import { state, replace, update, demo } from '../store.js';
import { emptyState } from '../state.js';
import { makeBackup, readBackup, backupFileName } from '../backup.js';
import { VERSION } from '../version.js';
import { available as syncAvailable, engine as sync, isActive as syncActive } from '../sync/index.js';
import { syncCard } from './syncCard.js';
import { notanCard } from './notanCard.js';

const REPO = 'https://github.com/Beerndt-huh/mss-rechner';
const APK = `${REPO}/releases/latest/download/mss-rechner.apk`;

let message = null; // { text, ok }

export const inAndroidApp = () => typeof window.MssAndroid !== 'undefined';
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

export function renderMore() {
  return h('div', { class: 'stack' },
    syncCard(),
    backupCard(),
    demo ? null : notanCard(),
    inAndroidApp() ? null : installCard(),
    aboutCard(),
  );
}

function say(text, ok = true) {
  message = { text, ok };
  update(() => {}); // neu zeichnen
}

async function saveBackup() {
  const name = backupFileName();
  const text = makeBackup(state);
  if (inAndroidApp()) {
    // Die App öffnet „Speichern unter“ und meldet sich danach über window.mssSaved.
    window.mssSaved = (ok) => say(ok ? 'Sicherung gespeichert.' : 'Die Sicherung konnte nicht gespeichert werden.', ok);
    window.MssAndroid.saveFile(name, text);
    return;
  }
  const file = new File([text], name, { type: 'application/json' });
  if (isIos() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      say('Sicherung erstellt.');
    } catch (e) {
      if (e.name !== 'AbortError') say('Die Sicherung konnte nicht geteilt werden.', false);
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say(`Sicherung „${name}“ gespeichert.`);
}

async function loadBackup(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const next = readBackup(await file.text());
    const n = next.subjects.length;
    if (!confirm(`Sicherung mit ${n} ${n === 1 ? 'Fach' : 'Fächern'} laden? Deine jetzigen Daten werden ersetzt${syncActive() ? ', auch auf deinen verbundenen Geräten' : ''}.`)) return;
    message = { text: 'Sicherung geladen.', ok: true };
    replace(next, { undo: 'Sicherung geladen' });
  } catch (e) {
    say(e.message, false);
  }
}

function backupCard() {
  const fileInput = h('input', {
    type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'backup-file',
    onChange: (e) => loadBackup(e.target),
  });
  const shown = message;
  message = null;
  return h('section', { class: 'card' },
    h('h2', null, 'Datensicherung'),
    h('p', { class: 'muted small' }, syncActive()
      ? 'Deine Daten liegen auf deinen verbundenen Geräten und verschlüsselt auf dem Sync-Server. Eine Sicherung '
        + 'hilft, wenn du etwas versehentlich löschst: Der Sync überträgt auch das.'
      : 'Deine Daten liegen nur auf diesem Gerät. Speicher ab und zu eine Sicherung, '
        + 'zum Beispiel vor einem Handywechsel. Damit kannst du sie auch auf ein anderes Gerät übertragen.'),
    demo ? h('p', { class: 'warn small' }, 'Du siehst gerade das Beispiel. Eine Sicherung enthält dann die Beispieldaten.') : null,
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'button', onClick: saveBackup }, 'Sicherung speichern'),
      h('label', { class: 'button secondary', for: 'backup-file' }, 'Sicherung laden'),
      fileInput),
    shown ? h('p', { class: shown.ok ? 'note small' : 'warn small', role: 'status' }, shown.text) : null,
    h('div', { class: 'row end' },
      h('button', {
        type: 'button', class: 'button danger',
        onClick: () => {
          if (!confirm(`Alle Fächer und Noten auf diesem Gerät löschen? Rückgängig machen kannst du das nur direkt danach.${syncActive()
            ? ' Das Gerät wird dabei vom Sync getrennt; die anderen Geräte und die Kopie auf dem Server behalten die Daten.' : ''}`)) return;
          sync?.disconnect(); // vor dem Löschen, sonst würden die Fächer überall gelöscht
          message = { text: 'Alle Daten gelöscht.', ok: true };
          replace(emptyState(), { undo: 'Alle Daten gelöscht' });
        },
      }, 'Alle Daten löschen')),
  );
}

function installCard() {
  if (standalone()) {
    return h('section', { class: 'card' },
      h('h2', null, 'Als App installiert'),
      h('p', { class: 'muted small' }, 'Der Rechner läuft als App und funktioniert auch ohne Internet.'));
  }
  return h('section', { class: 'card' },
    h('h2', null, 'Als App installieren'),
    h('p', { class: 'small' }, h('strong', null, 'iPhone und iPad: '),
      'In Safari unten auf „Teilen“ tippen, dann „Zum Home-Bildschirm“. Danach läuft der Rechner offline, '
      + 'und Safari löscht deine Daten nicht.'),
    h('p', { class: 'small' }, h('strong', null, 'Android: '),
      'Im Chrome-Menü „App installieren“ wählen, oder die Android-App laden:'),
    h('a', { class: 'button secondary', href: APK }, 'Android-App (APK) laden'),
    h('p', { class: 'muted small' }, 'Die APK kommt nicht aus dem Play Store. Android fragt deshalb beim ersten Mal, '
      + 'ob du Apps aus dieser Quelle erlaubst.'),
  );
}

function aboutCard() {
  return h('section', { class: 'card' },
    h('h2', null, 'Über den MSS-Rechner'),
    h('p', { class: 'small' }, 'Rechnet nach den Regeln der Mainzer Studienstufe in Rheinland-Pfalz für G9 und das '
      + 'Abitur ab 2027: 36 Kurse in Block I, zwei Leistungsfächer doppelt, E I = P · 40/44, Block II vier- oder '
      + 'fünffach, Abischnitt nach der Tabelle der KMK.'),
    h('p', { class: 'small' }, h('strong', null, 'Ohne Gewähr. '),
      'Verbindlich ist, was deine Schule rechnet. Wenn dir ein Fehler auffällt, melde ihn bitte.'),
    h('ul', { class: 'links small' },
      h('li', null, h('a', { href: `${REPO}/blob/main/docs/REGELN.md`, target: '_blank', rel: 'noopener' }, 'Regeln, Quellen und Annahmen')),
      h('li', null, h('a', { href: `${REPO}/blob/main/docs/DATENSCHUTZ.md`, target: '_blank', rel: 'noopener' }, 'Datenschutz')),
      h('li', null, h('a', { href: `${REPO}/issues`, target: '_blank', rel: 'noopener' }, 'Fehler melden')),
      h('li', null, h('a', { href: REPO, target: '_blank', rel: 'noopener' }, 'Quelltext auf GitHub'))),
    h('p', { class: 'muted small' }, `Version ${VERSION}. Keine Werbung, kein Konto. `
      + (syncActive() ? 'Sync ist an: Deine Daten werden verschlüsselt übertragen.'
        : syncAvailable ? 'Solange der Sync aus ist, werden keine Noten übertragen.' : 'Deine Noten werden nicht übertragen.')),
  );
}
