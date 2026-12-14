import { h, fmt1 } from '../dom.js';
import { state, update } from '../store.js';
import { evaluate } from '../evaluate.js';
import { MAX_LOW_COURSES } from '../../core/rules.js';

export function renderResults() {
  const r = evaluate(state);
  if (!r.ready) {
    return h('section', { class: 'card' },
      h('h2', null, 'Ergebnis'),
      h('p', null, 'Damit der Rechner loslegen kann:'),
      h('ul', { class: 'todo' }, r.problems.map((p) => h('li', null, p))));
  }
  return h('div', { class: 'stack' },
    semestersCard(r),
    blockOneCard(r),
    h('section', { class: 'card muted-card' },
      h('h2', null, 'Prüfungen und Abischnitt'),
      h('p', { class: 'muted small' }, 'Block II mit deinen Prüfungsergebnissen und der Abischnitt Schritt für Schritt '
        + 'kommen mit dem nächsten Update.')),
  );
}

function semestersCard(r) {
  const blocked = state.settings.onlyCounted && !r.onlyCounted;
  return h('section', { class: 'card' },
    h('h2', null, 'Schnitt je Halbjahr'),
    h('div', { class: 'segmented wide', role: 'group', 'aria-label': 'Welche Kurse' },
      [[false, 'alle Kurse'], [true, 'nur eingebrachte']].map(([v, label]) => h('button', {
        type: 'button', class: state.settings.onlyCounted === v ? 'on' : '', 'aria-pressed': String(state.settings.onlyCounted === v),
        onClick: () => update((st) => { st.settings.onlyCounted = v; }),
      }, label))),
    blocked ? h('p', { class: 'warn small' }, 'Solange Block I nicht berechnet werden kann, zählen alle Kurse.') : null,
    h('table', { class: 'semesters' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, 'Halbjahr'), h('th', { scope: 'col' }, 'Punkte'),
        h('th', { scope: 'col' }, 'Note'), h('th', { scope: 'col' }, 'Kurse'))),
      h('tbody', null, r.semesters.map((s) => h('tr', null,
        h('th', { scope: 'row' }, s.semester),
        h('td', { class: 'num strong' }, fmt1(s.average)),
        h('td', { class: 'num' }, s.grade === null ? '–' : fmt1(Math.max(1, s.grade))),
        h('td', { class: 'num muted' }, s.courses || '–'))))),
    h('p', { class: 'muted small' }, 'Nur eingetragene Punkte zählen, keine Schätzungen. '
      + 'Note: (17 − Punkte) / 3.'),
  );
}

function blockOneCard(r) {
  const b = r.blockOne;
  const names = new Map(state.subjects.map((s) => [s.id, s.name]));
  const estimated = r.estimated.size;
  if (b.result === null) {
    return h('section', { class: 'card' },
      h('h2', null, 'Block I'),
      b.errors.map((e) => h('p', { class: 'warn' }, e)));
  }
  const fa = b.facharbeit.used;
  return h('section', { class: 'card' },
    h('h2', null, 'Block I'),
    h('div', { class: 'big' },
      h('span', { class: 'big-number' }, String(b.result)),
      h('span', { class: 'big-of' }, 'von 600')),
    h('div', { class: 'meter', role: 'img', 'aria-label': `${b.result} von 600 Punkten` },
      h('span', { style: `width:${(b.result / 600) * 100}%` }),
      h('i', { style: `left:${(200 / 600) * 100}%`, title: 'Mindestens 200' })),
    h('dl', { class: 'facts' },
      h('dt', null, 'Punktsumme P'), h('dd', null, `${b.points} · 40/44 = ${b.result}`),
      h('dt', null, 'Doppelt zählen'), h('dd', null, b.doubled.map((id) => names.get(id)).join(' und ')),
      h('dt', null, 'Unterkurse'), h('dd', null, `${b.lowCount} von höchstens ${MAX_LOW_COURSES}`),
      fa ? [h('dt', null, 'Facharbeit'), h('dd', null, fa === 2 ? 'doppelt (statt 2 Kursen)' : 'einfach (statt 1 Kurs)')] : null,
    ),
    estimated ? h('p', { class: 'note small' },
      `${estimated} ${estimated === 1 ? 'Kurs hat' : 'Kurse haben'} noch keine Punkte und ${estimated === 1 ? 'ist' : 'sind'} mit deinem Fachschnitt geschätzt.`) : null,
    [...b.warnings, ...b.errors].map((w) => h('p', { class: 'warn small' }, w)),
  );
}
