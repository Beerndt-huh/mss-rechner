import { h } from '../dom.js';
import { state, replace, update } from '../store.js';
import { readNotan, buildImport, mergeImport, defaultColumns, guessSubject, semesterMap, PART_CHOICES } from '../notan.js';
import { AREA_LABEL } from '../catalog.js';
import { SEMESTERS } from '../../core/rules.js';

let preview = null; // { parsed, file, columns, areas, mode }
let message = null;
let busy = false;

const redraw = () => update(() => {});

async function pick(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  busy = true;
  redraw();
  try {
    const parsed = await readNotan(new Uint8Array(await file.arrayBuffer()));
    preview = { parsed, file: file.name, columns: defaultColumns(parsed.columns), areas: {}, mode: state.subjects.length ? 'merge' : 'replace' };
    message = null;
  } catch (e) {
    preview = null;
    message = { text: e.message?.startsWith('Die ') || e.message?.startsWith('In der') ? e.message : 'Die PDF ließ sich nicht lesen. Exportiere in Notan die Notenübersicht als PDF.', ok: false };
  }
  busy = false;
  redraw();
}

function apply() {
  const { parsed, columns, areas, mode } = preview;
  const { state: imported } = buildImport(parsed, { columns, areas });
  const n = imported.subjects.length;
  if (mode === 'replace' && state.subjects.length
    && !confirm(`Deine jetzigen Fächer und Noten durch ${n} Fächer aus Notan ersetzen?`)) return;
  preview = null;
  message = { text: `Aus Notan übernommen: ${n} ${n === 1 ? 'Fach' : 'Fächer'}. Prüf unter „Fächer“ kurz die Einstellungen.`, ok: true };
  replace(mode === 'replace' ? imported : mergeImport(state, imported, parsed), { undo: 'Aus Notan übernommen' });
}

export function notanCard() {
  const shown = message;
  message = null;
  const input = h('input', {
    type: 'file', accept: '.pdf,application/pdf', class: 'sr-only', id: 'notan-file',
    onChange: (e) => pick(e.target),
  });
  return h('section', { class: 'card', id: 'notan' },
    h('h2', null, 'Aus Notan übernehmen'),
    preview ? previewView() : [
      h('p', { class: 'muted small' }, 'Exportiere in Notan die Notenübersicht als PDF (Abitur → PDF → Generieren) und wähl sie hier aus. '
        + 'Die PDF wird nur auf diesem Gerät gelesen.'),
      h('label', { class: 'button secondary', for: 'notan-file' }, busy ? 'Wird gelesen …' : 'Notan-PDF wählen'),
      input,
    ],
    shown ? h('p', { class: shown.ok ? 'note small' : 'warn small', role: 'status' }, shown.text) : null,
  );
}

function previewView() {
  const { parsed, columns, areas } = preview;
  const { state: imported, notes } = buildImport(parsed, { columns, areas });
  const sems = semesterMap(parsed.total);
  const from = [...sems.keys()];
  return [
    h('p', { class: 'small' }, `${preview.file}: ${imported.subjects.length} Fächer. Notan-Halbjahre ${from[0]}–${from.at(-1)} werden zu `
      + `${SEMESTERS.join(', ')}.`),
    parsed.columns.length ? h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Spalten aus Notan'),
      h('ul', { class: 'import-cols' }, parsed.columns.map((c) => h('li', null,
        h('label', { for: `col-${c}` }, h('strong', null, c)),
        h('select', {
          id: `col-${c}`,
          onChange: (e) => { preview.columns = { ...preview.columns, [c]: e.target.value }; redraw(); },
        }, PART_CHOICES.map((o) => h('option', { value: o.value, selected: o.value === columns[c] }, o.value === 'new' ? `Andere: eigener Teil „${c}“` : o.label))))))) : null,
    h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Fächer'),
      h('ul', { class: 'import-subjects' }, [...parsed.subjects.values()].map((raw) => {
        const g = guessSubject(raw.name);
        const s = imported.subjects.find((x) => x.name === g.name);
        const tag = s.level === 'LF' ? 'LF' : s.exam ? `${s.exam}. PF` : null;
        return h('li', null,
          h('div', { class: 'row between' },
            h('span', null, h('strong', null, s.name), tag ? h('span', { class: 'badge' + (tag === 'LF' ? ' lf' : '') }, tag) : null),
            h('select', {
              class: g.known ? 'import-area' : 'import-area guessed', 'aria-label': `${s.name}: Art des Fachs`,
              onChange: (e) => { preview.areas = { ...preview.areas, [raw.name]: e.target.value }; redraw(); },
            }, Object.entries(AREA_LABEL).map(([v, label]) => h('option', { value: v, selected: v === s.area }, label)))),
          h('span', { class: 'muted small' }, SEMESTERS.map((label, i) => `${label}: ${!s.taken[i] ? '–' : s.points[i] ?? 'offen'}`).join(' · ')));
      }))),
    notes.map((n) => h('p', { class: 'muted small' }, n)),
    state.subjects.length ? h('div', { class: 'segmented wide', role: 'group', 'aria-label': 'Wie übernehmen' },
      [['merge', 'In meine Fächer übernehmen'], ['replace', 'Alles ersetzen']].map(([v, label]) => h('button', {
        type: 'button', class: preview.mode === v ? 'on' : '', 'aria-pressed': String(preview.mode === v),
        onClick: () => { preview.mode = v; redraw(); },
      }, label))) : null,
    state.subjects.length ? h('p', { class: 'muted small' }, preview.mode === 'merge'
      ? 'Gleichnamige Fächer bekommen Punkte und Einzelnoten aus Notan; deine Einstellungen und Gewichte bleiben. Neue Fächer kommen dazu.'
      : 'Deine jetzigen Fächer und Noten werden ersetzt.') : null,
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'button secondary', onClick: () => { preview = null; redraw(); } }, 'Abbrechen'),
      h('button', { type: 'button', class: 'button', onClick: apply }, 'Übernehmen')),
  ];
}
