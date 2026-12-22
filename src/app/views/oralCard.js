// Karte „Freiwillige mündliche Prüfung“ auf der Ergebnis-Seite und ein kurzer Hinweis unter
// „Abiturprüfungen“ in „Noten“. Angetippte Punktzahlen werden nur angezeigt, nicht gespeichert.

import { h } from '../dom.js';
import { oralExamAdvice, EFFECT } from '../oral.js';

// Nur für diese Sitzung: angetippte mündliche Punktzahl je Fach.
const ui = { pick: {} };

const pts = (n) => `${n} ${n === 1 ? 'Punkt' : 'Punkten'}`;

export function oralCard(r) {
  const A = oralExamAdvice(r);
  if (!A || A.subjects.length === 0) return null;
  const rescue = !A.base.passed && A.subjects.some((s) => s.passFrom !== null);

  let card;
  const redraw = (focusKey) => {
    const next = oralCard(r);
    card.replaceWith(next);
    next?.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  };

  card = h('section', { class: `card oral${rescue ? ' rescue' : ''}` },
    h('h2', null, 'Mündliche Prüfung – lohnt sie sich?'),
    A.base.passed
      ? h('p', { class: 'muted small' }, 'In deinen schriftlichen Prüfungsfächern kannst du freiwillig zusätzlich mündlich antreten. '
        + 'Schriftlich zählt doppelt, mündlich einfach – und das mündliche Ergebnis zählt auch, wenn es schlechter ausfällt.')
      : rescue
        ? h('p', { class: 'oral-alert' }, h('strong', null, 'Gerade bestehst du nicht. '),
          'Eine freiwillige mündliche Prüfung kann das ändern – schau, ab wie vielen Punkten.')
        : h('p', { class: 'warn small' }, 'Gerade bestehst du nicht, und eine mündliche Prüfung allein ändert daran nichts.'),
    h('div', { class: 'oral-list' }, A.subjects.map((s) => subjectBlock(A, s, redraw))),
    A.waiting.length ? h('p', { class: 'small muted' }, `Für ${list(A.waiting.map((x) => x.name))} fehlt noch das schriftliche Ergebnis; `
      + 'trag es unter „Noten“ ein, dann rechnet die Karte auch dafür.') : null,
    h('p', { class: 'muted small oral-foot' }, 'Jedes Fach für sich gerechnet: Alle anderen Prüfungen bleiben, wie sie sind '
      + `(auch Schätzungen). Mündlich und schriftlich zählen 1 : 2, je Fach gerundet, dann ${A.factor}-fach. `
      + 'Nur zum Abwägen, gespeichert wird nichts.'),
  );
  return card;
}

function subjectBlock(A, s, redraw) {
  const pick = ui.pick[s.subjectId] ?? null;
  const chosen = pick === null ? null : s.options[pick];
  return h('article', { class: 'oral-subject' },
    h('div', { class: 'oral-head' },
      h('span', { class: 'oral-name' }, h('span', { class: 'badge lf' }, `${s.no}.`), s.name),
      h('span', { class: 'oral-written' }, 'schriftlich ', h('strong', null, String(s.written)))),
    h('ul', { class: 'oral-sum' }, summary(A, s)),
    h('div', { class: 'oral-strip', role: 'group', 'aria-label': `${s.name}: mündliche Punkte ausprobieren` },
      s.options.map((x) => cell(A, s, x, pick, redraw))),
    h('p', { class: 'oral-pick small', 'aria-live': 'polite' }, chosen ? detail(A, s, chosen)
      : ['Umrandet: so viel wie schriftlich. ', s.courseMean !== null ? `Punkt: dein Kursschnitt im Fach (${s.courseMean}). ` : '',
        'Tipp auf eine Zahl für Details.']),
  );
}

function cell(A, s, x, pick, redraw) {
  const key = `${s.subjectId}:${x.oral}`;
  const cls = ['oral-cell', x.effect];
  if (x.oral === s.written) cls.push('same-as');
  if (x.oral === s.courseMean) cls.push('mean');
  if (x.oral === pick) cls.push('on');
  const sub = x.passed ? x.grade : '✗';
  return h('button', {
    type: 'button', class: cls.join(' '), 'data-key': key, 'aria-pressed': String(x.oral === pick),
    'aria-label': `mündlich ${x.oral}: ${x.passed ? `Note ${x.grade}` : 'nicht bestanden'}, ${x.total} Punkte`,
    onClick: () => { ui.pick[s.subjectId] = x.oral === pick ? null : x.oral; redraw(key); },
  }, h('span', { class: 'oral-pts' }, String(x.oral)), h('span', { class: 'oral-grade' }, sub));
}

function summary(A, s) {
  const items = [];
  const line = (kind, ...text) => items.push(h('li', { class: kind }, h('span', { class: 'oral-icon', 'aria-hidden': 'true' },
    kind === 'good' || kind === 'rescue' ? '↑' : kind === 'bad' || kind === 'fail' ? '↓' : '='), h('span', null, text)));

  if (s.passFrom !== null) {
    line('rescue', h('strong', null, `Ab ${pts(s.passFrom)} mündlich bestehst du`),
      ` (${s.options[s.passFrom].total} von 900, Note ${s.options[s.passFrom].grade}).`);
  }
  if (A.base.passed) {
    if (s.betterFrom === null) line('neutral', 'Besser wird es mündlich nicht, mit 15 Punkten bleibt es gleich.');
    else {
      const g = s.grades.map((x) => `ab ${x.from} Note ${x.grade}`);
      line('good', `Ab ${pts(s.betterFrom)} besser`, g.length ? `, ${list(g)}` : ` (Note bleibt ${A.base.grade})`, '.');
    }
    if (s.worseBelow === null) line('neutral', 'Schlechter werden kann es dadurch nicht.');
    else {
      const d = s.downBelow;
      const down = d && d.passed && d.below === s.worseBelow ? `, Note ${d.grade}`
        : d && d.passed ? `, unter ${d.below} Note ${d.grade}` : '';
      line('bad', `Unter ${pts(s.worseBelow)} schlechter${down}.`);
    }
    if (s.failBelow !== null) {
      line('fail', h('strong', null, `Unter ${pts(s.failBelow)} wäre das Abitur nicht bestanden.`));
    }
  } else if (s.passFrom === null) {
    line('neutral', `Auch mit 15 Punkten nicht bestanden (${s.options[15].total} statt ${A.base.total} Punkte).`);
  }
  return items;
}

function detail(A, s, x) {
  const now = A.base.passed ? `Note ${A.base.grade}` : 'nicht bestanden';
  const then = x.passed ? h('strong', null, `Note ${x.grade}`) : h('strong', null, 'nicht bestanden');
  const diff = x.gain === 0 ? 'gleich viele Punkte' : x.gain > 0 ? `+${x.gain}` : `−${-x.gain}`;
  return [`Mündlich ${x.oral}: ${s.name} zählt ${x.value} statt ${s.value} Punkte, gesamt ${x.total} von 900 (${diff}), `,
    then, ` – jetzt ${now}.`];
}

/** „A, B und C“ */
function list(xs) {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`;
}

/**
 * Kurzer Hinweis für die Karte „Abiturprüfungen“ in „Noten“.
 * @param rows  Zeilen aus examRows(state, profile)
 */
export function oralHint(rows) {
  const open = rows.filter((x) => x.no <= 3 && x.oral === null);
  if (!open.length) return null;
  if (open.some((x) => !x.estimated.written)) {
    return h('p', { class: 'small oral-hint' }, 'Lohnt sich eine freiwillige mündliche Prüfung? Unter ',
      h('a', { href: '#ergebnis' }, '„Ergebnis“'), ' siehst du je Fach, ab wie vielen Punkten sie dir hilft und ab wann sie schadet.');
  }
  return h('p', { class: 'small muted oral-hint' }, 'Mündlich zählt im Leistungsfach halb so viel wie schriftlich, auch wenn es '
    + 'schlechter ausfällt. Sobald du schriftliche Ergebnisse einträgst, zeigt „Ergebnis“, ab wie vielen Punkten sie sich lohnt.');
}
