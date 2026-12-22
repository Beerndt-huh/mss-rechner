import { h, fmt1 } from '../dom.js';
import { state, update } from '../store.js';
import { evaluate } from '../evaluate.js';
import { targetNeeds } from '../target.js';
import { leverageCard } from './leverageCard.js';
import { oralCard } from './oralCard.js';
import { countdown } from './datesCard.js';
import { trendChart, trendLegend, trendChange } from './trendChart.js';
import { semesterSeries } from '../chart.js';
import { STATUS } from '../../core/blockOne.js';
import { SEMESTERS, MAX_LOW_COURSES } from '../../core/rules.js';

export function renderResults() {
  const r = evaluate(state);
  if (!r.ready) {
    return h('div', { class: 'stack' },
      countdown('card'),
      h('section', { class: 'card' },
        h('h2', null, 'Ergebnis'),
        h('p', null, 'Damit der Rechner loslegen kann:'),
        h('ul', { class: 'todo' }, r.problems.map((p) => h('li', null, p)))));
  }
  return h('div', { class: 'stack' },
    abiCard(r),
    countdown('card'),
    targetCard(r),
    leverageCard(r),
    oralCard(r),
    stepsCard(r),
    semestersCard(r),
    coursesCard(r),
  );
}

const names = () => new Map(state.subjects.map((s) => [s.id, s.name]));

function abiCard(r) {
  const b1 = r.blockOne;
  if (b1.result === null) {
    return h('section', { class: 'card' },
      h('h2', null, 'Dein Abischnitt'),
      h('p', null, 'Block I lässt sich so nicht erreichen:'),
      b1.errors.map((e) => h('p', { class: 'warn' }, e)));
  }
  if (!r.abi) {
    return h('section', { class: 'card' },
      h('h2', null, 'Dein Abischnitt'),
      h('p', { class: 'warn' }, r.exams.missingFourth
        ? 'Wähle unter „Fächer“ dein 4. Prüfungsfach (mündlich), dann rechnet der Rechner den Abischnitt.'
        : 'Die Prüfungsergebnisse lassen sich so nicht verrechnen.'),
      r.blockTwo?.errors?.map((e) => h('p', { class: 'warn small' }, e)));
  }
  const a = r.abi;
  const failed = r.checks.some((c) => c.ok === false);
  return h('section', { class: 'card hero-result' },
    h('div', { class: 'row between' },
      h('h2', null, 'Dein Abischnitt'),
      r.prognosis ? h('span', { class: 'badge soft', title: 'Enthält geschätzte Werte' }, 'Prognose') : null),
    h('div', { class: failed ? 'grade failed' : 'grade' }, failed ? 'nicht bestanden' : a.grade),
    h('p', { class: 'grade-sub' }, `${a.total} von 900 Punkten`),
    !failed && a.pointsToNextGrade !== null ? gradeProgress(a) : null,
    !failed && a.pointsToNextGrade !== null
      ? h('p', { class: 'small grade-next' }, 'Noch ', h('strong', null, `${a.pointsToNextGrade} ${a.pointsToNextGrade === 1 ? 'Punkt' : 'Punkte'}`),
        ` bis zur ${nextGrade(a.tenths)}.`)
      : null,
    r.prognosis ? h('p', { class: 'muted small' }, 'Noch fehlende Punkte sind geschätzt: Kurse aus Einzelnoten oder deinem Fachschnitt, '
      + 'Prüfungen mit dem Schnitt deiner Kurse im Fach. Trag echte Ergebnisse unter „Noten“ ein.') : null,
    h('ul', { class: 'checklist compact' }, r.checks.map((c) =>
      h('li', { class: c.ok === true ? 'done' : c.ok === false ? 'fail' : '' },
        h('span', { class: 'tick', 'aria-hidden': 'true' }, c.ok === true ? '✓' : c.ok === false ? '!' : ''),
        h('span', { class: 'sr-only' }, c.ok === true ? 'erfüllt: ' : c.ok === false ? 'nicht erfüllt: ' : 'offen: '),
        c.text))),
  );
}

function targetCard(r) {
  if (r.blockOne.result === null || !r.abi) return null;
  const current = r.abi.tenths ?? 40;
  const tenths = state.settings.target ?? Math.max(10, current - 1);
  const t = targetNeeds(r, tenths);
  const options = [];
  for (let x = 10; x <= 40; x++) options.push(h('option', { value: String(x), selected: x === tenths }, fmt1(x / 10)));
  let answer;
  if (t.open === 0) {
    answer = t.reached
      ? h('p', { class: 'answer ok' }, `Mit deinen Ergebnissen hast du ${fmt1(tenths / 10)} oder besser erreicht.`)
      : h('p', { class: 'answer' }, `Mit deinen Ergebnissen reicht es nicht für ${fmt1(tenths / 10)}.`);
  } else if (t.points === null) {
    answer = h('p', { class: 'answer' }, `Selbst mit 15 Punkten in allen offenen Prüfungen reicht es nicht für ${fmt1(tenths / 10)}.`);
  } else if (t.points === 0) {
    answer = h('p', { class: 'answer ok' }, `Das ist dir schon sicher, solange Block I so bleibt.`);
  } else {
    answer = h('p', { class: 'answer' }, 'Du brauchst im Schnitt ', h('strong', null, `${t.points} Punkte`),
      ` in ${t.open === 1 ? 'der noch offenen Prüfung' : `den ${t.open} noch offenen Prüfungen`}.`);
  }
  return h('section', { class: 'card' },
    h('h2', null, 'Zielrechner'),
    h('label', { class: 'row target' },
      h('span', null, 'Wunschnote'),
      h('select', {
        'aria-label': 'Wunschnote',
        onChange: (e) => update((st) => { st.settings.target = Number(e.target.value); }),
      }, options)),
    answer,
    h('p', { class: 'muted small' }, `Für ${fmt1(tenths / 10)} brauchst du ${t.needTotal} Punkte insgesamt, `
      + `bei ${r.blockOne.result} in Block I also ${Math.max(0, t.needTwo)} in Block II.`
      + (t.open ? ' Gerechnet mit gleich vielen Punkten in jeder offenen Prüfung.' : '')
      + (r.estimated.size ? ` Block I enthält noch ${r.estimated.size} geschätzte ${r.estimated.size === 1 ? 'Kurs' : 'Kurse'}.` : '')),
  );
}

/** Balken: wie weit die Punkte innerhalb der jetzigen Notenstufe schon in Richtung der nächsten reichen. */
function gradeProgress(a) {
  const span = a.rangeTo + 1 - a.rangeFrom;
  const share = Math.min(1, Math.max(0, (a.total - a.rangeFrom) / span));
  return h('div', { class: 'grade-progress', 'aria-hidden': 'true' },
    h('div', { class: 'bar' }, h('span', { style: `width: ${(share * 100).toFixed(1)}%` })),
    h('div', { class: 'ends' }, h('span', null, `${a.grade} ab ${a.rangeFrom}`), h('span', null, `${nextGrade(a.tenths)} ab ${a.rangeTo + 1}`)));
}

function nextGrade(tenths) {
  return (tenths - 1) === 10 ? '1,0' : fmt1((tenths - 1) / 10);
}

function stepsCard(r) {
  const b1 = r.blockOne;
  if (b1.result === null) return null;
  const n = names();
  const fa = b1.facharbeit.used;
  const doubled = b1.doubled.map((id) => n.get(id)).join(' und ');
  const step = (no, title, ...body) => h('li', { class: 'step' },
    h('span', { class: 'step-no', 'aria-hidden': 'true' }, String(no)),
    h('div', null, h('h3', null, title), body));

  const steps = [
    step(1, 'Block I: Qualifikationsphase',
      h('p', { class: 'small' },
        `36 Kurse werden eingebracht${fa ? `, davon ${fa === 2 ? '2 durch die Facharbeit' : '1 durch die Facharbeit'}` : ''}. `
        + `Die Kurse in ${doubled} zählen doppelt, also 44 Ergebnisse.`),
      h('p', { class: 'formula' }, `${b1.points} · 40/44 = `, h('strong', null, `${b1.result}`), ' Punkte')),
  ];
  if (r.blockTwo) steps.push(step(2, 'Block II: Abiturprüfung', blockTwoTable(r)));
  if (r.abi) {
    const a = r.abi;
    steps.push(step(3, 'Gesamt und Note',
      h('p', { class: 'formula' }, `${b1.result} + ${r.blockTwo.result} = `, h('strong', null, `${a.total}`), ' Punkte'),
      a.tenths !== null
        ? h('p', { class: 'small' }, `Laut Tabelle der KMK gilt ${a.rangeFrom}–${a.rangeTo} Punkte = Note `, h('strong', null, a.grade), '.')
        : h('p', { class: 'warn small' }, 'Unter 300 Punkten ist das Abitur nicht bestanden.')));
  }
  return h('section', { class: 'card' },
    h('h2', null, 'So entsteht dein Schnitt'),
    h('ol', { class: 'steps' }, steps));
}

function blockTwoTable(r) {
  const b2 = r.blockTwo;
  const rows = b2.rows.map((row) => {
    const src = row.bll ? r.exams.bll : r.exams.rows.find((x) => x.no === row.no);
    const cell = (v, est) => h('td', { class: `num${est ? ' est' : ''}` }, v === null || v === undefined ? '–' : String(v));
    return h('tr', null,
      h('th', { scope: 'row' }, `${row.no}. `, row.bll ? `BLL ${src.name}` : src.name),
      cell(row.bll ? null : row.written, src.estimated?.written),
      cell(row.bll ? src.points : row.oral, row.bll ? src.estimated : src.estimated?.oral),
      h('td', { class: 'num strong' }, row.value ?? '–'));
  });
  return [
    h('p', { class: 'small' }, `${b2.rows.length} Prüfungsfächer: jedes zählt ${b2.factor}-fach. `
      + 'Schriftlich und mündlich im selben Fach zählen 2 : 1.'),
    h('table', { class: 'exams' },
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, 'Fach'), h('th', { scope: 'col' }, 'schriftl.'),
        h('th', { scope: 'col' }, 'mündl.'), h('th', { scope: 'col' }, `· ${b2.factor}`))),
      h('tbody', null, rows),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row', colspan: '3' }, 'Block II'),
        h('td', { class: 'num strong' }, b2.result ?? '–')))),
    r.exams.anyEstimated ? h('p', { class: 'legend small' }, h('span', { class: 'est' }, '7'), ' = geschätzt') : null,
  ];
}

function semestersCard(r) {
  const blocked = state.settings.onlyCounted && !r.onlyCounted;
  const series = semesterSeries(r.semesters, r.projected);
  return h('section', { class: 'card' },
    h('h2', null, 'Schnitt je Halbjahr'),
    h('div', { class: 'segmented wide', role: 'group', 'aria-label': 'Welche Kurse' },
      [[false, 'alle Kurse'], [true, 'nur eingebrachte']].map(([v, label]) => h('button', {
        type: 'button', class: state.settings.onlyCounted === v ? 'on' : '', 'aria-pressed': String(state.settings.onlyCounted === v),
        onClick: () => update((st) => { st.settings.onlyCounted = v; }),
      }, label))),
    blocked ? h('p', { class: 'warn small' }, 'Solange Block I nicht berechnet werden kann, zählen alle Kurse.') : null,
    h('div', { class: 'trend-split' },
      h('figure', { class: 'trend-figure' },
        trendChart(series, { title: 'Notenverlauf, Schnitt je Halbjahr', estimatedWord: 'mit Schätzungen' }),
        h('figcaption', null, trendChange(series), trendLegend(series))),
      semestersTable(r)),
    h('p', { class: 'muted small' }, 'Die Tabelle zählt nur eingetragene Punkte, keine Schätzungen. '
      + (series.some((p) => p.estimated) ? 'Im Diagramm stehen hohle Punkte für Halbjahre, in denen noch Punkte fehlen; '
        + 'sie enthalten die Schätzungen, mit denen der Rechner arbeitet. ' : '')
      + 'Note = (17 − Punkte) / 3.'),
  );
}

function semestersTable(r) {
  return h('table', { class: 'semesters' },
    h('thead', null, h('tr', null,
      h('th', { scope: 'col' }, 'Halbjahr'), h('th', { scope: 'col' }, 'Punkte'),
      h('th', { scope: 'col' }, 'Note'), h('th', { scope: 'col' }, 'Kurse'))),
    h('tbody', null, r.semesters.map((s) => h('tr', null,
      h('th', { scope: 'row' }, s.semester),
      h('td', { class: 'num strong' }, fmt1(s.average)),
      h('td', { class: 'num' }, s.grade === null ? '–' : fmt1(Math.max(1, s.grade))),
      h('td', { class: 'num muted' }, s.courses || '–')))));
}

function coursesCard(r) {
  const b1 = r.blockOne;
  if (b1.result === null) return null;
  const doubled = new Set(b1.doubled);
  const label = { [STATUS.REQUIRED]: 'Pflicht', [STATUS.CHOSEN]: 'gewählt', [STATUS.OUT]: 'nicht eingebracht' };
  const rows = r.profile.subjects.map((s) => h('tr', null,
    h('th', { scope: 'row' },
      h('span', { class: 'subject-name' }, s.name),
      doubled.has(s.id) ? h('span', { class: 'badge lf' }, '× 2') : null),
    s.courses.map((p, i) => {
      const st = b1.selection[s.id]?.[i];
      if (st === null || st === undefined) return h('td', { class: 'off' }, '–');
      const est = r.estimated.has(`${s.id}:${i}`);
      return h('td', null, h('span', {
        class: `course ${st}${est ? ' est' : ''}`,
        title: `${SEMESTERS[i]}: ${label[st]}${est ? ', geschätzt' : ''}`,
      }, String(p)));
    })));
  const fa = b1.facharbeit;
  return h('section', { class: 'card flush' },
    h('div', { class: 'card-pad' },
      h('h2', null, 'Eingebrachte Kurse'),
      h('p', { class: 'muted small' }, 'Der Rechner wählt die 36 Kurse so, dass Block I am höchsten wird.')),
    h('div', { class: 'scroll' }, h('table', { class: 'grades courses' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Fach'), SEMESTERS.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', null, rows,
        fa.used ? h('tr', null, h('th', { scope: 'row' }, 'Facharbeit',
          h('span', { class: 'badge lf' }, fa.used === 2 ? '× 2' : '× 1')),
        h('td', { colspan: '4' }, h('span', { class: 'course pflicht' }, String(fa.points)))) : null))),
    h('div', { class: 'card-pad legend small' },
      h('span', null, h('span', { class: 'course pflicht' }, '9'), ' Pflicht'),
      h('span', null, h('span', { class: 'course gewaehlt' }, '9'), ' frei gewählt'),
      h('span', null, h('span', { class: 'course nicht' }, '9'), ' nicht eingebracht'),
      r.estimated.size ? h('span', null, h('span', { class: 'course gewaehlt est' }, '9'), ' geschätzt') : null),
    h('dl', { class: 'facts card-pad' },
      h('dt', null, 'Unterkurse'), h('dd', null, `${b1.lowCount} von höchstens ${MAX_LOW_COURSES}`)),
    b1.warnings.length ? h('div', { class: 'card-pad' }, b1.warnings.map((w) => h('p', { class: 'warn small' }, w))) : null,
  );
}
