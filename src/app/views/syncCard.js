import { h } from '../dom.js';
import { state, update } from '../store.js';
import { formatCode } from '../sync/code.js';
import { available, engine, status, onStatus, syncNow, run } from '../sync/index.js';

let message = null; // { text, ok }
let showCode = false;
let draft = ''; // eingetippter Code, damit er nach einem Tippfehler stehen bleibt
let working = false;

const redraw = () => update(() => {});
const count = (n) => `${n} ${n === 1 ? 'Fach' : 'Fächern'}`;

async function act(action, done) {
  if (working) return;
  working = true;
  redraw();
  try {
    await run(action);
    message = { text: done, ok: true };
  } catch (e) {
    message = e.kind === 'cancelled' ? null : { text: e.kind ? e.message : 'Das hat nicht geklappt. Versuch es noch einmal.', ok: false };
  }
  working = false;
  redraw();
}

function statusText() {
  if (status.syncing) return 'Wird abgeglichen …';
  const when = engine.lastSync ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(engine.lastSync) : 'noch nie';
  const last = `Zuletzt abgeglichen: ${when}.`;
  return status.error ? `${status.error.message} ${last}` : last;
}

// Nur die Statuszeile ändern; war der Sync woanders beendet worden, die ganze Karte.
onStatus(() => {
  const line = document.getElementById('sync-status');
  if (!line) return;
  if (!engine.active) { if (!working) redraw(); return; }
  line.textContent = statusText();
  line.className = status.error ? 'warn small' : 'note small';
});

async function copyCode() {
  const text = formatCode(engine.code);
  try {
    await navigator.clipboard.writeText(text);
    message = { text: 'Code kopiert.', ok: true };
  } catch {
    showCode = true;
    message = { text: 'Kopieren geht hier nicht. Schreib den Code ab oder markiere ihn.', ok: false };
  }
  redraw();
}

export function syncCard() {
  if (!available) return null;
  const shown = message;
  message = null;
  return h('section', { class: 'card', id: 'sync' },
    h('h2', null, 'Sync zwischen Geräten'),
    shown ? h('p', { class: shown.ok ? 'note small' : 'warn small', role: 'status' }, shown.text) : null,
    engine.active ? connected() : notConnected(),
  );
}

function notConnected() {
  return [
    engine.ended ? h('p', { class: 'warn small' }, 'Der Sync wurde auf einem anderen Gerät beendet oder ist nach langer Zeit '
      + 'abgelaufen. Deine Daten auf diesem Gerät sind noch da.') : null,
    h('p', { class: 'muted small' }, 'Hält deine Fächer und Noten auf mehreren Geräten gleich, ohne Konto. Alles wird auf deinem '
      + 'Gerät verschlüsselt; der Server kann nichts davon lesen.'),
    h('button', {
      type: 'button', class: 'button', disabled: working,
      onClick: () => { showCode = true; act((e) => e.start(), 'Sync ist an. Gib den Code auf deinem anderen Gerät ein.'); },
    }, working ? 'Einen Moment …' : 'Sync einrichten'),
    h('form', {
      class: 'field',
      onSubmit: (e) => {
        e.preventDefault();
        const text = draft;
        act(async (en) => {
          await en.join(text, (remote) => !state.subjects.length
            || confirm(`Unter dem Code liegt ein Stand mit ${count(remote.subjects.length)}. Er ersetzt die Daten auf diesem Gerät (${count(state.subjects.length)}). Fortfahren?`));
          draft = '';
        }, 'Verbunden. Deine Fächer und Noten sind da.');
      },
    },
      h('label', { class: 'label', for: 'sync-code' }, 'Schon auf einem anderen Gerät eingerichtet? Code eingeben:'),
      h('div', { class: 'row' },
        h('input', {
          type: 'text', id: 'sync-code', value: draft, placeholder: 'XXXX-XXXX-…', maxlength: '60',
          autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false',
          onInput: (e) => { draft = e.target.value; },
        }),
        h('button', { type: 'submit', class: 'button secondary', disabled: working }, 'Verbinden'))),
  ];
}

function connected() {
  return [
    h('p', { id: 'sync-status', class: status.error ? 'warn small' : 'note small' }, statusText()),
    showCode ? h('p', { class: 'sync-code' }, formatCode(engine.code)) : null,
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'button', onClick: copyCode }, 'Code kopieren'),
      h('button', { type: 'button', class: 'button secondary', onClick: () => { showCode = !showCode; redraw(); } },
        showCode ? 'Code verbergen' : 'Code anzeigen'),
      h('button', { type: 'button', class: 'button secondary', onClick: () => syncNow() }, 'Jetzt abgleichen')),
    h('p', { class: 'muted small' }, 'Gib den Code auf dem anderen Gerät unter „Mehr“ ein (auf dem iPhone in der App vom '
      + 'Home-Bildschirm). Wer ihn kennt, kann deine Noten lesen und ändern. Heb ihn auf: Ohne ihn und ohne ein '
      + 'verbundenes Gerät ist die Kopie auf dem Server nicht mehr lesbar.'),
    h('p', { class: 'muted small' }, 'Ändern zwei Geräte dasselbe Fach, bevor sie sich abgleichen, gilt für dieses Fach die neuere Änderung.'),
    h('div', { class: 'row wrap' },
      h('button', {
        type: 'button', class: 'button danger', disabled: working,
        onClick: () => {
          if (!confirm('Dieses Gerät vom Sync trennen? Die Daten bleiben hier und auf den anderen Geräten. Zum Verbinden brauchst du den Code wieder.')) return;
          act(async (e) => e.disconnect(), 'Dieses Gerät ist getrennt.');
        },
      }, 'Gerät trennen'),
      h('button', {
        type: 'button', class: 'button danger', disabled: working,
        onClick: () => {
          if (!confirm('Sync auf allen Geräten beenden und die Kopie auf dem Server löschen? Die Daten auf den Geräten bleiben.')) return;
          act((e) => e.destroy(), 'Sync beendet, die Kopie auf dem Server ist gelöscht.');
        },
      }, 'Sync beenden und Server-Kopie löschen')),
  ];
}
