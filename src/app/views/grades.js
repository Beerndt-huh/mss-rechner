import { h, fmt1, parsePoints } from '../dom.js';
import { state, update } from '../store.js';
import { examNumbers, toCoreProfile, detailEstimate } from '../state.js';
import { examRows } from '../evaluate.js';
import { AREA, LEVEL, SEMESTERS } from '../../core/rules.js';

let detailId = null;

export function renderGrades() {
  if (!state.subjects.length) {
    return h('section', { class: 'card' },
      h('h2', null, 'Noten'),
      h('p', null, 'Leg zuerst unter „Fächer“ deine Fächer an.'));
  }
  const open = state.subjects.find((s) => s.id === detailId);
  if (open) return renderDetails(open);
  const numbers = examNumbers(state);
  const { profile } = toCoreProfile(state);
  const guesses = new Map(profile.subjects.map((s) => [s.id, s.courses]));

  const table = h('table', { class: 'grades' },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, 'Fach'),
      SEMESTERS.map((label) => h('th', { scope: 'col' }, label)),
      h('th', { scope: 'col', title: 'Schnitt der eingetragenen Punkte' }, 'Ø'))),
    h('tbody', null, state.subjects.map((s) => row(s, numbers.get(s.id), guesses.get(s.id)))),
  );

  return h('div', { class: 'stack' },
    h('section', { class: 'card flush' },
      h('div', { class: 'card-pad' },
        h('h2', null, 'Punkte je Halbjahr'),
        h('p', { class: 'muted small' }, 'Trag die Zeugnispunkte (0–15) ein. Tipp auf ein Fach für Einzelnoten wie '
          + 'Kursarbeiten. Graue Zahlen sind Schätzungen aus Einzelnoten oder deinem Fachschnitt; mit ihnen rechnet '
          + 'der Rechner, solange echte Punkte fehlen.')),
      h('div', { class: 'scroll' }, table),
    ),
    state.facharbeit ? facharbeitCard() : null,
    examsCard(profile),
  );
}

function examsCard(profile) {
  const { rows, bll, missingFourth } = examRows(state, profile);
  const field = (row, kind, label) => {
    const entered = state.exams[row.subjectId]?.[kind] ?? null;
    const guess = row.estimated[kind] ? row[kind] : null;
    return h('label', { class: 'exam-field' },
      h('span', null, label),
      h('input', {
        class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', autocomplete: 'off',
        'aria-label': `${row.name} ${label}`, value: entered ?? '', placeholder: guess ?? '',
        onInput: (e) => {
          const v = parsePoints(e.target.value);
          e.target.classList.toggle('bad', v === undefined);
          if (v === undefined) return;
          update((st) => {
            st.exams[row.subjectId] ??= { written: null, oral: null };
            st.exams[row.subjectId][kind] = v;
          }, { silent: true });
        },
      }));
  };
  return h('section', { class: 'card' },
    h('h2', null, 'Abiturprüfungen'),
    h('p', { class: 'muted small' }, 'Graue Zahlen sind Schätzungen aus deinen Kursen im Fach. Die mündliche Prüfung '
      + 'in einem Leistungsfach ist freiwillig; trag sie nur ein, wenn du sie machst.'),
    h('ul', { class: 'exam-list' },
      rows.map((row) => h('li', null,
        h('span', { class: 'exam-name' }, h('span', { class: 'badge' + (row.no <= 3 ? ' lf' : '') }, `${row.no}.`), row.name),
        h('span', { class: 'exam-inputs' },
          row.no <= 3 ? field(row, 'written', 'schriftlich') : null,
          field(row, 'oral', row.no <= 3 ? 'mündlich' : 'mündlich'))))),
    bll ? h('p', { class: 'small' }, `Besondere Lernleistung (${bll.name}): `,
      bll.estimated ? 'Punkte unter „Fächer“ eintragen.' : `${bll.points} Punkte`) : null,
    missingFourth ? h('p', { class: 'warn small' }, 'Wähle unter „Fächer“ dein 4. Prüfungsfach.') : null,
  );
}

function row(s, no, guess) {
  const cells = SEMESTERS.map((label, i) => {
    if (!s.taken[i]) return h('td', { class: 'off', 'aria-label': `${label}: nicht belegt` }, '–');
    return h('td', null, h('input', {
      type: 'text', inputmode: 'numeric', enterkeyhint: 'next', maxlength: '2', autocomplete: 'off',
      class: 'points', 'aria-label': `${s.name} ${label}`,
      value: s.points[i] ?? '', placeholder: guess?.[i] ?? '',
      onInput: (e) => onPoints(e.target, s, i),
      onKeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); focusNext(e.target); } },
    }));
  });
  return h('tr', { class: s.level === LEVEL.LF ? 'lf' : '' },
    h('th', { scope: 'row' },
      h('button', {
        type: 'button', class: 'subject-name link', title: `Einzelnoten in ${s.name}`,
        onClick: () => { detailId = s.id; update(() => {}); window.scrollTo(0, 0); },
      }, s.name, hasDetails(s) ? h('span', { class: 'dot', 'aria-label': ' (mit Einzelnoten)' }) : null),
      no ? h('span', { class: 'badge' + (s.level === LEVEL.LF ? ' lf' : '') }, s.level === LEVEL.LF ? `LF ${no}` : `${no}. PF`) : null),
    cells,
    h('td', { class: 'avg', 'data-avg': s.id }, fmt1(average(s))),
  );
}

function average(s) {
  const xs = s.points.filter((p, i) => s.taken[i] && p !== null);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

function onPoints(input, s, i) {
  const v = parsePoints(input.value);
  input.classList.toggle('bad', v === undefined);
  if (v === undefined) return;
  update(() => { s.points[i] = v; }, { silent: true });
  refreshDerived(input.closest('table'));
  // Weiter zum nächsten Feld, sobald die Zahl eindeutig ist (nur nach „1“ kann noch eine Ziffer kommen).
  if (v !== null && (input.value.trim().length === 2 || v !== 1)) focusNext(input);
}

/** Schnitte und Schätzungen nachziehen, ohne die Tabelle neu zu bauen (Fokus bleibt). */
function refreshDerived(table) {
  const { profile } = toCoreProfile(state);
  const guesses = new Map(profile.subjects.map((x) => [x.id, x.courses]));
  for (const s of state.subjects) {
    const cell = table.querySelector(`[data-avg="${CSS.escape(s.id)}"]`);
    if (cell) cell.textContent = fmt1(average(s));
  }
  const inputs = table.querySelectorAll('input.points');
  let k = 0;
  for (const s of state.subjects) {
    for (let i = 0; i < 4; i++) {
      if (!s.taken[i]) continue;
      const input = inputs[k++];
      if (input) input.placeholder = guesses.get(s.id)?.[i] ?? '';
    }
  }
}

function focusNext(input) {
  const all = [...document.querySelectorAll('input.points')];
  const next = all[all.indexOf(input) + 1];
  if (next) { next.focus(); next.select(); } else input.blur();
}

function facharbeitCard() {
  const fa = state.facharbeit;
  const subject = state.subjects.find((s) => s.id === fa.subjectId);
  return h('section', { class: 'card' },
    h('h2', null, 'Facharbeit'),
    h('div', { class: 'row' },
      h('span', null, subject?.name ?? ''),
      h('input', {
        class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', placeholder: 'Pkt.',
        'aria-label': 'Facharbeit: Punkte', value: fa.points ?? '',
        onInput: (e) => {
          const v = parsePoints(e.target.value);
          e.target.classList.toggle('bad', v === undefined);
          if (v !== undefined) update((st) => { st.facharbeit.points = v; }, { silent: true });
        },
      })),
  );
}

const hasDetails = (s) => s.details.some((d) => d.exams.length || d.others.length);

function renderDetails(s) {
  const sportGf = s.area === AREA.SPORT && s.level === LEVEL.GF;
  const weights = s.level === LEVEL.LF || s.newLanguage ? '1 : 1' : '1 : 2';
  return h('div', { class: 'stack' },
    h('button', {
      type: 'button', class: 'back',
      onClick: () => { detailId = null; update(() => {}); },
    }, '‹ Alle Fächer'),
    h('section', { class: 'card' },
      h('h2', null, s.name),
      h('p', { class: 'muted small' }, sportGf
        ? 'Im Grundfach Sport gibt es keine Kursarbeiten; es zählen die anderen Leistungen.'
        : `Kursarbeiten und andere Leistungen (mündlich, Tests, Referate) zählen ${weights}. `
          + 'Daraus schätzt der Rechner die Halbjahrespunkte. Die Zeugnisnote legt deine Lehrkraft fest; '
          + 'sobald du sie einträgst, zählt sie.')),
    // Neuestes Halbjahr zuerst: Einzelnoten trägt man meist fürs laufende Halbjahr ein.
    SEMESTERS.map((label, i) => (s.taken[i] ? semesterCard(s, i, label, sportGf) : null)).reverse(),
  );
}

function semesterCard(s, i, label, sportGf) {
  const e = detailEstimate(s, i);
  return h('section', { class: 'card' },
    h('div', { class: 'row between' },
      h('h2', null, label),
      e ? h('span', { class: 'estimate' }, `≈ ${fmt1(e.value)} → `, h('strong', null, `${e.points} P.`)) : null),
    sportGf ? null : gradeList(s, i, 'exams', 'Kursarbeiten'),
    gradeList(s, i, 'others', 'Andere Leistungen'),
    h('label', { class: 'row between zeugnis' },
      h('span', null, 'Zeugnispunkte'),
      h('input', {
        class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', autocomplete: 'off',
        'aria-label': `${s.name} ${label} Zeugnispunkte`, value: s.points[i] ?? '', placeholder: e?.points ?? '',
        onChange: (ev) => {
          const v = parsePoints(ev.target.value);
          ev.target.classList.toggle('bad', v === undefined);
          if (v !== undefined) update(() => { s.points[i] = v; });
        },
      })),
  );
}

function gradeList(s, i, kind, title) {
  const list = s.details[i][kind];
  const key = `${i}-${kind}`;
  const add = (input) => {
    const v = parsePoints(input.value);
    input.classList.toggle('bad', v === undefined);
    if (v === undefined || v === null) return;
    update(() => { list.push(v); });
    const again = document.querySelector(`[data-key="${key}"]`);
    again?.focus();
  };
  const input = h('input', {
    class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', autocomplete: 'off', enterkeyhint: 'done',
    'data-key': key, 'aria-label': `${title}: Punkte hinzufügen`, placeholder: 'Pkt.',
    onKeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(ev.target); } },
  });
  return h('div', { class: 'field' },
    h('span', { class: 'label' }, title),
    h('div', { class: 'grade-list' },
      list.map((p, k) => h('button', {
        type: 'button', class: 'grade-chip', 'aria-label': `${p} Punkte entfernen`,
        onClick: () => update(() => { list.splice(k, 1); }),
      }, String(p), h('span', { 'aria-hidden': 'true' }, '×'))),
      input,
      h('button', { type: 'button', class: 'button secondary small-button', onClick: () => add(input) }, '+ Hinzufügen')),
  );
}
