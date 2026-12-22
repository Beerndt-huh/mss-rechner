// Karte „Wo lohnt sich Lernen?“ auf der Ergebnis-Seite. Zum Ausprobieren (+1/+2/+3) wird nur
// neu gerechnet; am Zustand ändert sich nichts.

import { h } from '../dom.js';
import { cachedLeverage, whatIf, KIND } from '../leverage.js';

const TOP = 5;

// Nur für diese Sitzung: welche Stelle aufgeklappt ist und ob alle zu sehen sind.
const ui = { open: null, plus: 1, all: false };

export function leverageCard(r) {
  const L = cachedLeverage(r);
  if (!L) return null;
  const count = L.items.length + L.idle.length + L.maxed.length;
  if (count === 0) return null;
  if (ui.open && !L.items.some((x) => x.key === ui.open)) ui.open = null;

  let card;
  const redraw = (focusKey) => {
    const next = leverageCard(r);
    card.replaceWith(next);
    const target = focusKey && next.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
    target?.focus();
  };

  const shown = ui.all ? L.items : L.items.slice(0, TOP);
  const more = L.items.length - TOP;
  const showRest = ui.all || more <= 0;
  card = h('section', { class: 'card leverage' },
    h('h2', null, 'Wo lohnt sich Lernen?'),
    L.items.length
      ? h('p', { class: 'muted small' }, 'So viele Abipunkte (von 900) bringen dir mehr Punkte in Noten, die noch fehlen. '
        + 'Tipp auf eine Zeile zum Ausprobieren.')
      : h('p', null, 'Bei deinen noch offenen Noten ändern auch 3 Punkte mehr gerade nichts an deinem Ergebnis.'),
    shown.length ? h('ol', { class: 'lever-list' }, shown.map((x) => itemRow(r, L, x, redraw))) : null,
    more > 0 ? h('button', {
      type: 'button', class: 'lever-more', 'data-key': 'more',
      'aria-expanded': String(ui.all),
      onClick: () => { ui.all = !ui.all; redraw('more'); },
    }, ui.all ? 'Weniger zeigen' : `Alle ${L.items.length} zeigen`) : null,
    showRest && L.idle.length ? h('p', { class: 'small muted lever-idle' },
      h('strong', null, 'Bringt gerade nichts, auch mit 3 Punkten mehr: '), L.idle.map((x) => x.label).join(', '), '.') : null,
    showRest && L.maxed.length ? h('p', { class: 'small muted lever-idle' },
      h('strong', null, 'Schon mit 15 geschätzt: '), L.maxed.map((x) => x.label).join(', '), '.') : null,
    L.items.length ? h('p', { class: 'muted small' }, 'Jede Note für sich gerechnet, mit neuer Kurswahl, Verdopplung und Rundung; '
      + 'alles andere bleibt wie geschätzt.') : null,
  );
  return card;
}

function itemRow(r, L, x, redraw) {
  const open = ui.open === x.key;
  const toggle = () => {
    ui.open = open ? null : x.key;
    ui.plus = 1;
    redraw(x.key);
  };
  return h('li', { class: `lever-item${open ? ' open' : ''}` },
    h('button', {
      type: 'button', class: 'lever-row', 'data-key': x.key, 'aria-expanded': String(open), onClick: toggle,
    },
    h('span', { class: 'lever-main' },
      h('span', { class: 'lever-name' }, x.label),
      h('span', { class: 'lever-sub' }, describe(r, x),
        x.better ? h('span', { class: 'badge lf lever-badge' }, betterText(L, x)) : null)),
    h('span', { class: 'lever-gain' },
      h('span', null, '+1 → ', h('strong', { class: x.plusOne.gain ? '' : 'zero' }, signed(x.plusOne.gain))),
      x.room > 1 ? h('span', { class: 'muted' }, `+${x.room} → ${signed(x.plusMax.gain)}`) : null)),
    open ? tryOut(r, L, x, redraw) : null);
}

function tryOut(r, L, x, redraw) {
  const plus = Math.min(ui.plus, x.room);
  const res = plus === 1 ? x.plusOne : plus === x.room ? x.plusMax : { ...whatIf(r, x, plus) };
  const steps = [];
  for (let p = 1; p <= x.room; p++) steps.push(p);
  const base = L.base;
  const changed = res.passed && (!base.passed || res.tenths < base.tenths);
  return h('div', { class: 'lever-try' },
    h('div', { class: 'segmented', role: 'group', 'aria-label': `Mehr Punkte in ${x.label}` },
      steps.map((p) => h('button', {
        type: 'button', class: p === plus ? 'on' : '', 'aria-pressed': String(p === plus), 'data-key': `${x.key}+${p}`,
        onClick: () => { ui.plus = p; redraw(`${x.key}+${p}`); },
      }, `+${p}`))),
    h('p', { class: 'lever-result', 'aria-live': 'polite' },
      `Mit ${res.value} statt ${x.value} Punkten: ${res.total} von 900, Schnitt `,
      h('strong', { class: changed ? 'ok' : '' }, res.passed ? res.grade : 'nicht bestanden'),
      ` (jetzt ${base.passed ? base.grade : 'nicht bestanden'}).`),
    h('p', { class: 'muted small' }, 'Nur ausprobiert, gespeichert wird nichts.'));
}

function describe(r, x) {
  const now = `geschätzt ${x.value}`;
  if (x.kind === KIND.COURSE) {
    const how = !x.counted ? 'gerade nicht eingebracht' : x.doubled ? 'eingebracht, zählt doppelt' : 'eingebracht';
    return `Kurs, ${how} · ${now}`;
  }
  const factor = r.blockTwo?.factor;
  const what = x.kind === KIND.BLL ? 'Lernleistung' : 'Prüfung';
  return `${what}${factor ? `, ${factor}-fach` : ''} · ${now}`;
}

function betterText(L, x) {
  const head = L.base.passed ? `Note ${x.better.grade}` : 'bestanden';
  return `${head} ab +${x.better.plus}`;
}

const signed = (n) => (n > 0 ? `+${n}` : String(n));
