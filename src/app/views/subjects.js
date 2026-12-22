import { h, fmt1, parsePoints } from '../dom.js';
import { state, update } from '../store.js';
import { CATALOG, findInCatalog, AREA_LABEL } from '../catalog.js';
import { makeSubject, examNumbers, setupProblems } from '../state.js';
import { dropSubjectDates } from '../dates.js';
import { checklist } from '../evaluate.js';
import { inAndroidApp } from './more.js';
import { available as syncAvailable } from '../sync/index.js';
import { AREA, LEVEL, SEMESTERS } from '../../core/rules.js';

let openId = null;
let customOpen = false;

export function renderSubjects() {
  const numbers = examNumbers(state);
  return h('div', { class: 'stack' },
    state.subjects.length === 0 ? welcome() : null,
    checklistCard(),
    h('section', { class: 'card' },
      h('h2', null, 'Deine Fächer'),
      state.subjects.length
        ? h('ul', { class: 'subjects' }, state.subjects.map((s) => subjectItem(s, numbers.get(s.id))))
        : h('p', { class: 'muted' }, 'Noch keine Fächer. Füg unten dein erstes Fach hinzu.'),
      addSubject(),
    ),
    workCard('facharbeit', 'Facharbeit',
      'Zählt in Block I für 1 Kurs oder doppelt für 2 Kurse, je nachdem, was mehr bringt.'),
    workCard('bll', 'Besondere Lernleistung',
      'Ersetzt das 5. Prüfungsfach und zählt in Block II wie ein Prüfungsfach.'),
  );
}

function welcome() {
  return h('section', { class: 'card hero' },
    h('h2', null, 'Willkommen'),
    h('p', null, 'Leg deine Fächer der Oberstufe an, trag deine Punkte ein, und der MSS-Rechner zeigt dir die Schnitte '
      + 'der Halbjahre, deine Punkte in Block I und deinen Abischnitt.'),
    h('p', { class: 'muted' }, 'Für die Mainzer Studienstufe in Rheinland-Pfalz (G9, Abitur ab 2027). '
      + `Deine Daten bleiben auf diesem Gerät${syncAvailable ? ', außer du schaltest den Sync ein' : ''}.`),
    syncAvailable ? h('p', { class: 'small' }, 'Schon auf einem anderen Gerät eingerichtet? Gib unter ',
      h('a', { href: '#mehr' }, '„Mehr“'), ' deinen Sync-Code ein.') : null,
    inAndroidApp() ? null : h('p', { class: 'small' }, h('strong', null, 'Tipp: '), 'Leg den Rechner auf deinen Home-Bildschirm '
      + '(iPhone: Teilen → „Zum Home-Bildschirm“, Android: Menü → „App installieren“). Dann läuft er offline, '
      + 'und der Browser löscht deine Daten nicht.'),
    h('p', { class: 'small' }, 'Du rechnest bisher mit Notan? Unter ', h('a', { href: '#mehr' }, '„Mehr“'),
      ' kannst du die Notenübersicht als PDF übernehmen.'),
    h('a', { class: 'button secondary', href: '?demo' }, 'Beispiel ansehen'),
  );
}

function checklistCard() {
  const items = checklist(state);
  const problems = setupProblems(state).filter((p) => !p.startsWith('Wähle genau 3'));
  if (items.every((i) => i.done) && !problems.length) return null;
  return h('section', { class: 'card' },
    h('h2', null, 'Was noch fehlt'),
    h('ul', { class: 'checklist' }, items.map((i) =>
      h('li', { class: i.done ? 'done' : '' }, h('span', { class: 'tick', 'aria-hidden': 'true' }, i.done ? '✓' : ''), i.text))),
    problems.map((p) => h('p', { class: 'warn' }, p)),
  );
}

function badges(s, no) {
  return h('span', { class: 'badges' },
    s.level === LEVEL.LF ? h('span', { class: 'badge lf' }, 'LF') : null,
    no ? h('span', { class: 'badge' }, `${no}. PF`) : null,
    s.outsideHours ? h('span', { class: 'badge soft' }, 'zusätzlich') : null,
  );
}

/** Schnitt der eingetragenen Halbjahrespunkte, wie in der Spalte „Ø“ unter „Noten“. */
function subjectAverage(s) {
  const xs = s.points.filter((p, i) => s.taken[i] && p !== null);
  if (!xs.length) return null;
  const avg = fmt1(xs.reduce((a, b) => a + b, 0) / xs.length);
  return h('span', { class: 'subject-avg', title: 'Schnitt der eingetragenen Punkte' },
    h('span', { 'aria-hidden': 'true' }, 'Ø '), h('span', { class: 'sr-only' }, 'Schnitt '), h('b', null, avg));
}

function subjectItem(s, no) {
  const open = openId === s.id;
  return h('li', { class: `subject${open ? ' open' : ''}` },
    h('button', {
      class: 'subject-head', type: 'button', 'aria-expanded': String(open),
      onClick: () => { openId = open ? null : s.id; update(() => {}); },
    },
      h('span', { class: 'subject-name' }, s.name),
      badges(s, no),
      subjectAverage(s),
      h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›'),
    ),
    open ? editor(s, no) : null,
  );
}

function segmented(label, options, current, onPick) {
  return h('div', { class: 'field' },
    h('span', { class: 'label' }, label),
    h('div', { class: 'segmented', role: 'group', 'aria-label': label },
      options.map((o) => h('button', {
        type: 'button', class: o.value === current ? 'on' : '', 'aria-pressed': String(o.value === current),
        disabled: o.disabled, onClick: () => onPick(o.value),
      }, o.label))),
  );
}

function check(label, checked, onChange, hint) {
  return h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked, onChange: (e) => onChange(e.target.checked) }),
    h('span', null, label, hint ? h('small', null, hint) : null),
  );
}

function editor(s, no) {
  const gfOnly = findInCatalog(s.name)?.gfOnly ?? false;
  const set = (fn) => update(() => fn(s));
  return h('div', { class: 'editor' },
    h('p', { class: 'muted small' }, AREA_LABEL[s.area]),
    segmented('Niveau', [
      { value: LEVEL.GF, label: 'Grundfach' },
      { value: LEVEL.LF, label: 'Leistungsfach', disabled: gfOnly },
    ], s.level, (v) => set((x) => { x.level = v; if (v === LEVEL.LF) x.exam = null; if (v === LEVEL.GF) x.singleOnly = false; })),
    s.level === LEVEL.GF
      ? segmented('Prüfungsfach', [
        { value: null, label: 'nein' }, { value: 4, label: '4. (mündlich)' }, { value: 5, label: '5. (mündlich)' },
      ], s.exam, (v) => set((x) => { x.exam = v; }))
      : h('p', { class: 'small' }, no ? `Schriftliches Prüfungsfach (${no}.)` : 'Mehr als 3 Leistungsfächer gehen nicht.'),
    h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Belegt in'),
      h('div', { class: 'chips' }, SEMESTERS.map((label, i) => h('button', {
        type: 'button', class: s.taken[i] ? 'on' : '', 'aria-pressed': String(s.taken[i]),
        onClick: () => set((x) => { x.taken[i] = !x.taken[i]; }),
      }, label))),
    ),
    s.level === LEVEL.GF
      ? check('Zusätzliches Fach', s.outsideHours, (v) => set((x) => { x.outsideHours = v; }),
        'Über die Pflichtstunden hinaus belegt. Dann muss der Kurs aus 13 nicht mit eingebracht werden.')
      : null,
    s.area === AREA.LANGUAGE
      ? check('Neu einsetzende Fremdsprache', s.newLanguage, (v) => set((x) => { x.newLanguage = v; }),
        'Erst in der Oberstufe begonnen. 2 Kurse, darunter der aus 13, sind Pflicht.')
      : null,
    s.area === AREA.SPORT && s.level === LEVEL.LF
      ? check('Zählt nur einfach', s.singleOnly, (v) => set((x) => { x.singleOnly = v; }),
        'Wenn in mehr als einem Halbjahr Praxis oder Theorie unter 4 Punkten lag.')
      : null,
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'button danger', onClick: () => removeSubject(s) }, 'Fach entfernen')),
  );
}

function removeSubject(s) {
  const hasPoints = s.points.some((p) => p !== null);
  if (hasPoints && !confirm(`${s.name} mit allen Punkten entfernen?`)) return;
  update((st) => {
    st.subjects = st.subjects.filter((x) => x.id !== s.id);
    if (st.facharbeit?.subjectId === s.id) st.facharbeit = null;
    if (st.bll?.subjectId === s.id) st.bll = null;
    delete st.exams[s.id];
    dropSubjectDates(st.dates, s.id);
  }, { undo: `${s.name} entfernt` });
}

function addSubject() {
  const used = new Set(state.subjects.map((s) => s.name));
  const select = h('select', {
    'aria-label': 'Fach hinzufügen',
    onChange: (e) => {
      const v = e.target.value;
      if (v === '#custom') { customOpen = true; update(() => {}); return; }
      const item = findInCatalog(v);
      if (!item) return;
      const s = makeSubject({ name: item.name, area: item.area });
      update((st) => { st.subjects.push(s); });
    },
  },
    h('option', { value: '', selected: true }, '+ Fach hinzufügen'),
    CATALOG.map((g) => h('optgroup', { label: g.group },
      g.items.map((i) => h('option', { value: i.name, disabled: used.has(i.name) }, i.name)))),
    h('option', { value: '#custom' }, 'Anderes Fach …'),
  );
  return h('div', { class: 'add' }, select, customOpen ? customForm() : null);
}

function customForm() {
  const name = h('input', { type: 'text', placeholder: 'Name des Fachs', maxlength: '40', 'aria-label': 'Name des Fachs' });
  const area = h('select', { 'aria-label': 'Art des Fachs' },
    Object.entries(AREA_LABEL).map(([v, label]) => h('option', { value: v, selected: v === AREA.OTHER }, label)));
  return h('form', {
    class: 'custom',
    onSubmit: (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!n) { name.focus(); return; }
      customOpen = false;
      update((st) => { st.subjects.push(makeSubject({ name: n, area: area.value })); });
    },
  },
    name, area,
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'button secondary', onClick: () => { customOpen = false; update(() => {}); } }, 'Abbrechen'),
      h('button', { type: 'submit', class: 'button' }, 'Hinzufügen')),
  );
}

function workCard(key, title, text) {
  const work = state[key];
  const subjectSelect = h('select', {
    'aria-label': `${title}: Fach`,
    onChange: (e) => update((st) => {
      st[key] = e.target.value ? { subjectId: e.target.value, points: st[key]?.points ?? null } : null;
    }, { undo: e.target.value ? null : `${title} entfernt` }),
  },
    h('option', { value: '' }, 'keine'),
    state.subjects.map((s) => h('option', { value: s.id }, s.name)),
  );
  subjectSelect.value = work?.subjectId ?? '';
  return h('section', { class: 'card' },
    h('h2', null, title),
    h('p', { class: 'muted small' }, text),
    h('div', { class: 'row' },
      subjectSelect,
      work ? h('input', {
        class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', placeholder: 'Pkt.',
        'aria-label': `${title}: Punkte`, value: work.points ?? '',
        onChange: (e) => {
          const v = parsePoints(e.target.value);
          if (v === undefined) { e.target.classList.add('bad'); return; }
          update((st) => { st[key].points = v; });
        },
      }) : null,
    ),
  );
}
