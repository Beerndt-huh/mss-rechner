import { h, fmt1, parsePoints } from '../dom.js';
import { state, update } from '../store.js';
import { examNumbers, toCoreProfile, detailEstimate, partsOf, newId, GRADE_WEIGHTS } from '../state.js';
import { examRows } from '../evaluate.js';
import { countdown, datesCard } from './datesCard.js';
import { oralHint } from './oralCard.js';
import { topicsCard } from './topicsCard.js';
import { trendChart, trendLegend, trendChange, sparkline } from './trendChart.js';
import { subjectSeries } from '../chart.js';
import { AREA, LEVEL, SEMESTERS } from '../../core/rules.js';
import { neededGrades } from '../../core/needed.js';

let detailId = null;
let partsOpen = false; // Karte „Teile und Gewichte“ aufgeklappt
const lastPart = new Map(); // zuletzt gewählter Teil je Fach
let picked = null; // angetippte Einzelnote: { id, i, list: 'exams'|'others', k }
const targets = new Map(); // Ziel je Fach und Halbjahr („id:i“), nur bis zum Neuladen

const isPicked = (s, i, list, k) => picked?.id === s.id && picked.i === i && picked.list === list && picked.k === k;

/** Eine Einzelnote; Antippen öffnet darunter die Leiste zum Ändern. */
const weightsOf = (d, list) => (list === 'exams' ? d.examW : d.otherW);
const fmtWeight = (w) => `${String(w).replace('.', ',')}×`;

function chip(s, i, list, k, pt, label) {
  const on = isPicked(s, i, list, k);
  const w = weightsOf(s.details[i], list)[k] ?? 1;
  return h('button', {
    type: 'button', class: `grade-chip${on ? ' on' : ''}`, 'aria-pressed': String(on),
    'aria-label': `${label}${pt} Punkte${w !== 1 ? `, Gewicht ${fmtWeight(w)}` : ''}, bearbeiten`,
    onClick: () => { picked = on ? null : { id: s.id, i, list, k }; update(() => {}); },
  }, String(pt), w !== 1 ? h('span', { class: 'chip-weight' }, fmtWeight(w)) : null);
}

/** Leiste unter einer angetippten Note: Teil wechseln, Punkte ändern, entfernen. */
function gradeEditor(s, i, list) {
  const d = s.details[i];
  if (picked?.id !== s.id || picked.i !== i || picked.list !== list || picked.k >= d[list].length) return null;
  const { k } = picked;
  const close = () => { picked = null; update(() => {}); };
  return h('div', { class: 'grade-edit', role: 'group', 'aria-label': 'Note bearbeiten' },
    list === 'others' ? h('select', {
      class: 'part-select', 'aria-label': 'Teil dieser Note',
      onChange: (ev) => update(() => { d.kinds[k] = ev.target.value; }),
    }, partsOf(s).map((p) => h('option', { value: p.id, selected: p.id === d.kinds[k] }, p.name))) : null,
    h('select', {
      class: 'weight-select', 'aria-label': 'Gewicht dieser Note',
      onChange: (ev) => update(() => { weightsOf(d, list)[k] = Number(ev.target.value); }),
    }, [...new Set([...GRADE_WEIGHTS, weightsOf(d, list)[k] ?? 1])].sort((a, b) => a - b)
      .map((w) => h('option', { value: w, selected: w === (weightsOf(d, list)[k] ?? 1) }, w === 1 ? 'zählt 1×' : `zählt ${fmtWeight(w)}`))),
    h('input', {
      class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', autocomplete: 'off',
      value: d[list][k], 'aria-label': 'Punkte dieser Note',
      onChange: (ev) => {
        const v = parsePoints(ev.target.value);
        if (v === undefined || v === null) { ev.target.classList.add('bad'); return; }
        update(() => { d[list][k] = v; });
      },
    }),
    h('button', {
      type: 'button', class: 'button danger small-button',
      onClick: () => {
        picked = null;
        update(() => { d[list].splice(k, 1); weightsOf(d, list).splice(k, 1); if (list === 'others') d.kinds.splice(k, 1); },
          { undo: `Note in ${s.name} entfernt` });
      },
    }, 'Entfernen'),
    h('button', { type: 'button', class: 'button secondary small-button', onClick: close }, 'Fertig'));
}

export function renderGrades() {
  if (!state.subjects.length) {
    return h('section', { class: 'card' },
      h('h2', null, 'Noten'),
      h('p', null, 'Leg zuerst unter „Fächer“ deine Fächer an.'));
  }
  const open = state.subjects.find((s) => s.id === detailId);
  if (open) return renderDetails(open);
  const numbers = examNumbers(state);
  const { profile, estimated } = toCoreProfile(state);
  const guesses = new Map(profile.subjects.map((s) => [s.id, s.courses]));

  const table = h('table', { class: 'grades' },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, 'Fach'),
      SEMESTERS.map((label) => h('th', { scope: 'col' }, label)),
      h('th', { scope: 'col', title: 'Schnitt der eingetragenen Punkte' }, 'Ø'),
      h('th', { scope: 'col', class: 'trend-col' }, 'Verlauf'))),
    h('tbody', null, state.subjects.map((s) => row(s, numbers.get(s.id), guesses.get(s.id), estimated))),
  );

  return h('div', { class: 'stack' },
    countdown('strip'),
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
    datesCard(),
    topicsCard(),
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
    oralHint(rows),
  );
}

function row(s, no, guess, estimated) {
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
    h('td', { class: 'trend-col', 'data-trend': s.id }, rowTrend(s, guess, estimated)),
  );
}

/** Kleiner Verlauf in der Tabellenzeile (nur auf breiten Bildschirmen sichtbar, siehe styles.css). */
function rowTrend(s, courses, estimated) {
  return sparkline(subjectSeries(s, courses, estimated), { title: `Verlauf ${s.name}` });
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
  const { profile, estimated } = toCoreProfile(state);
  const guesses = new Map(profile.subjects.map((x) => [x.id, x.courses]));
  for (const s of state.subjects) {
    const cell = table.querySelector(`[data-avg="${CSS.escape(s.id)}"]`);
    if (cell) cell.textContent = fmt1(average(s));
    table.querySelector(`[data-trend="${CSS.escape(s.id)}"]`)?.replaceChildren(rowTrend(s, guesses.get(s.id), estimated));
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

/** „mündlich 50 %, HÜ 25 %“ oder null, wenn keine Gewichte eingetragen sind. */
function weightSummary(s) {
  const parts = partsOf(s).filter((p) => Number.isInteger(s.otherWeights[p.id]));
  return parts.length ? parts.map((p) => `${p.name} ${s.otherWeights[p.id]} %`).join(', ') : null;
}

function partsCard(s) {
  const summary = weightSummary(s);
  const custom = new Set(s.otherParts.map((p) => p.id));
  const sum = Object.values(s.otherWeights).reduce((a, w) => a + w, 0);
  const name = h('input', { type: 'text', maxlength: '30', placeholder: 'z. B. Praxis', 'aria-label': 'Name des neuen Teils' });
  const card = h('details', {
    class: 'card parts', open: partsOpen,
    onToggle: (ev) => { partsOpen = ev.target.open; },
  },
    h('summary', null,
      h('span', { class: 'parts-title' }, 'Teile der anderen Leistungen'),
      h('span', { class: 'muted small' }, summary ? `Gewichtet: ${summary}` : 'Jede Note zählt gleich. Tippen, um Gewichte einzutragen.')),
    h('p', { class: 'muted small' }, 'Trag ein, wie deine Lehrkraft die anderen Leistungen gewichtet, zum Beispiel mündlich 50, '
      + 'HÜ 25, Referat 25. Ohne Gewichte zählt jede Note gleich. Hat ein Teil im Halbjahr keine Noten, zählen die anderen '
      + 'im Verhältnis ihrer Gewichte. 0 heißt: zählt nicht.'),
    h('ul', { class: 'weights' }, partsOf(s).map((p) => h('li', null,
      h('label', { for: `w-${p.id}` }, p.name),
      h('span', { class: 'weight' },
        h('input', {
          id: `w-${p.id}`, class: 'points', type: 'text', inputmode: 'numeric', maxlength: '3', autocomplete: 'off',
          value: s.otherWeights[p.id] ?? '', placeholder: '–', 'aria-label': `Gewicht ${p.name} in Prozent`,
          onChange: (ev) => {
            const t = ev.target.value.trim();
            const w = /^\d{1,3}$/.test(t) ? Number(t) : null;
            if (t && (w === null || w > 100)) { ev.target.classList.add('bad'); return; }
            update(() => { if (t) s.otherWeights[p.id] = w; else delete s.otherWeights[p.id]; });
          },
        }), ' %'),
      custom.has(p.id) ? h('button', {
        type: 'button', class: 'button danger small-button', 'aria-label': `${p.name} entfernen`,
        onClick: () => removePart(s, p),
      }, 'Entfernen') : h('span')))),
    sum ? h('p', { class: 'muted small' }, `Summe: ${sum} %. Sie muss nicht 100 sein; es zählt das Verhältnis.`) : null,
    s.otherParts.length < 10 ? h('form', {
      class: 'row',
      onSubmit: (ev) => {
        ev.preventDefault();
        const n = name.value.trim();
        if (!n) { name.focus(); return; }
        if (partsOf(s).some((p) => p.name.toLowerCase() === n.toLowerCase())) { name.classList.add('bad'); return; }
        update(() => { s.otherParts.push({ id: newId(), name: n }); });
      },
    }, name, h('button', { type: 'submit', class: 'button secondary small-button' }, 'Teil hinzufügen')) : null,
  );
  return card;
}

function removePart(s, p) {
  const n = s.details.reduce((a, d) => a + d.kinds.filter((k) => k === p.id).length, 0);
  // Ohne Nachfrage: Die Meldung danach bietet „Rückgängig“ an.
  update(() => {
    s.otherParts = s.otherParts.filter((x) => x.id !== p.id);
    delete s.otherWeights[p.id];
    for (const d of s.details) d.kinds = d.kinds.map((k) => (k === p.id ? 'misc' : k));
  }, { undo: `„${p.name}“ entfernt${n ? `, ${n === 1 ? 'die Note zählt' : `die ${n} Noten zählen`} zu „Sonstiges“` : ''}` });
}

function othersList(s, i, e) {
  const d = s.details[i];
  const key = `${i}-others`;
  const parts = partsOf(s);
  if (!parts.some((p) => p.id === lastPart.get(s.id))) lastPart.set(s.id, 'oral');
  const kind = h('select', {
    class: 'part-select', 'aria-label': 'Teil der Note',
    onChange: (ev) => { lastPart.set(s.id, ev.target.value); },
  }, parts.map((p) => h('option', { value: p.id, selected: p.id === lastPart.get(s.id) }, p.name)));
  const add = (input) => {
    const v = parsePoints(input.value);
    input.classList.toggle('bad', v === undefined);
    if (v === undefined || v === null) return;
    update(() => { d.others.push(v); d.kinds.push(kind.value); d.otherW.push(1); });
    document.querySelector(`[data-key="${key}"]`)?.focus();
  };
  const input = h('input', {
    class: 'points', type: 'text', inputmode: 'numeric', maxlength: '2', autocomplete: 'off', enterkeyhint: 'done',
    'data-key': key, 'aria-label': 'Andere Leistungen: Punkte hinzufügen', placeholder: 'Pkt.',
    onKeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); add(ev.target); } },
  });
  const groups = e?.others?.groups ?? new Map();
  const missing = (e?.others?.missing ?? []).map((id) => parts.find((p) => p.id === id)?.name ?? id);
  return h('div', { class: 'field' },
    h('span', { class: 'label' }, 'Andere Leistungen'),
    parts.filter((p) => groups.has(p.id)).map((p) => {
      const group = groups.get(p.id);
      const w = s.otherWeights[p.id];
      return h('div', { class: 'part-group' },
        h('span', { class: 'part-head small' }, h('strong', null, p.name),
          ` ∅ ${fmt1(group.mean)}`, Number.isInteger(w) ? ` · ${w} %` : ''),
        h('div', { class: 'grade-list' }, d.others.map((pt, k) => (d.kinds[k] === p.id ? chip(s, i, 'others', k, pt, `${p.name}: `) : null))),
        picked?.list === 'others' && d.kinds[picked.k] === p.id ? gradeEditor(s, i, 'others') : null);
    }),
    missing.length ? h('p', { class: 'warn small' }, `Für ${missing.join(', ')} fehlt ein Gewicht. Bis du es oben einträgst, `
      + 'zählt jede Note gleich.') : null,
    h('div', { class: 'grade-list add-other' },
      kind, input,
      h('button', { type: 'button', class: 'button secondary small-button', onClick: () => add(input) }, '+ Hinzufügen')),
  );
}

function renderDetails(s) {
  const sportGf = s.area === AREA.SPORT && s.level === LEVEL.GF;
  const weights = s.level === LEVEL.LF || s.newLanguage ? '1 : 1' : '1 : 2';
  const { profile, estimated } = toCoreProfile(state);
  const series = subjectSeries(s, profile.subjects.find((x) => x.id === s.id)?.courses, estimated);
  const shown = series.filter((p) => p.value !== null).length;
  return h('div', { class: 'stack' },
    h('button', {
      type: 'button', class: 'back',
      onClick: () => { detailId = null; picked = null; update(() => {}); },
    }, '‹ Alle Fächer'),
    h('section', { class: 'card' },
      h('h2', null, s.name),
      h('p', { class: 'muted small' }, sportGf
        ? 'Im Grundfach Sport gibt es keine Kursarbeiten; es zählen die anderen Leistungen.'
        : `Kursarbeiten und andere Leistungen (mündlich, Tests, Referate) zählen ${weights}. `
          + 'Daraus schätzt der Rechner die Halbjahrespunkte. Die Zeugnisnote legt deine Lehrkraft fest; '
          + 'sobald du sie einträgst, zählt sie.'),
      h('p', { class: 'muted small' }, 'Tipp auf eine eingetragene Note, um sie einem anderen Teil zuzuordnen, '
        + 'zu ändern, anders zu gewichten (z. B. 0,5×) oder zu entfernen.'),
      shown ? h('figure', { class: 'trend-figure subject-trend' },
        trendChart(series, { title: `Verlauf ${s.name}`, values: true, height: 140 }),
        h('figcaption', null, trendChange(series), trendLegend(series, 'geschätzt'))) : null),
    partsCard(s),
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
    othersList(s, i, e),
    s.points[i] === null && e ? targetBox(s, i, e, sportGf) : null,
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

/** „Was brauche ich?“: Ziel wählen, darunter die nötige Punktzahl der nächsten Note je Art. */
function targetBox(s, i, e, sportGf) {
  const key = `${s.id}:${i}`;
  const target = targets.get(key) ?? Math.min(15, e.points + 1);
  const d = s.details[i];
  const parts = partsOf(s);
  const rows = neededGrades({
    level: s.level, newLanguage: s.newLanguage, exams: d.exams, examWeights: d.examW,
    others: d.others, kinds: d.kinds, gradeWeights: d.otherW, otherWeights: s.otherWeights,
  }, target, { withExams: !sportGf, parts: parts.map((p) => p.id) });
  const name = (r) => {
    if (r.list === 'exams') return 'nächste Kursarbeit';
    return r.kind ? `nächste Note ${parts.find((p) => p.id === r.kind)?.name ?? ''}` : 'nächste andere Leistung';
  };
  const result = (r) => {
    if (r.status === 'safe') return [h('strong', { class: 'need-ok' }, 'schon sicher'), h('span', { class: 'muted' }, ' (auch mit 0)')];
    if (r.status === 'need') return h('strong', null, `mind. ${r.points} P.`);
    return [h('strong', { class: 'need-no' }, 'nicht erreichbar'), h('span', { class: 'muted' }, ` (mit 15: ${r.best} P.)`)];
  };
  const box = h('div', { class: 'need', role: 'group', 'aria-label': 'Was brauche ich?' },
    h('div', { class: 'need-head' },
      h('span', null, 'Was brauche ich?'),
      h('label', null, 'Ziel',
        h('select', {
          'aria-label': 'Ziel in Zeugnispunkten',
          onChange: (ev) => {
            targets.set(key, Number(ev.target.value));
            const next = targetBox(s, i, e, sportGf);
            box.replaceWith(next);
            next.querySelector('select').focus();
          },
        }, Array.from({ length: 15 }, (_, k) => k + 1).map((p) => h('option', { value: p, selected: p === target }, `${p} P.`))))),
    h('ul', null, rows.map((r) => h('li', null, h('span', null, name(r)), h('span', { class: 'need-value' }, result(r))))),
    h('p', { class: 'muted small' }, `Für ${target} Punkte im Zeugnis, wenn noch eine Note (1×) dazukommt. Nur eine Schätzung.`));
  return box;
}

function gradeList(s, i, kind, title) {
  const list = s.details[i][kind];
  const key = `${i}-${kind}`;
  const add = (input) => {
    const v = parsePoints(input.value);
    input.classList.toggle('bad', v === undefined);
    if (v === undefined || v === null) return;
    update(() => { list.push(v); s.details[i].examW.push(1); });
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
      list.map((p, k) => chip(s, i, kind, k, p, `${title}: `)),
      input,
      h('button', { type: 'button', class: 'button secondary small-button', onClick: () => add(input) }, '+ Hinzufügen')),
    gradeEditor(s, i, kind),
  );
}
