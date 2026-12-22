// Lernplan unter „Noten“: Themen je Prüfungsfach abhaken.
//
// Jedes Fach ist zugeklappt und zeigt nur den Fortschritt; aufgeklappt Themen mit Status
// (Antippen: offen → angefangen → sitzt), Umbenennen und Entfernen per Antippen des Namens.
// Änderungen speichern still und zeichnen nur das eine Fach neu, damit Eingabefelder den Fokus behalten.

import { h, icon } from '../dom.js';
import { state, update } from '../store.js';
import { examNumbers, newId } from '../state.js';
import { datedEntries, splitEntries, todayIso, relativeDays, KIND } from '../dates.js';
import {
  STATUS, STATUS_LABEL, MAX_TOPICS, TOPIC_NAME_MAX, nextStatus, progress, progressText, studySubjects, addTopic, topicName,
} from '../topics.js';
import { refreshCountdowns } from './datesCard.js';

const opened = new Set(); // aufgeklappte Fächer, bis zum Neuladen
const editing = new Map(); // Fach-ID -> ID des Themas, dessen Name gerade bearbeitet wird

const CHECK = 'M5 12.5l4.5 4.5L19 7.5';

/** Ändert ein Fach still (ohne die ganze Seite neu zu zeichnen). */
function change(sid, fn) {
  update((st) => {
    const s = st.subjects.find((x) => x.id === sid);
    if (s) fn(s);
  }, { silent: true });
}

/** Nächste Prüfung je Fach-ID ab heute: { [id]: Eintrag aus datedEntries }. */
function nextExams(numbers) {
  const map = new Map();
  for (const x of splitEntries(datedEntries(state, numbers, todayIso())).upcoming) {
    if (!x.exam) continue;
    const id = x.key.slice(2);
    if (!map.has(id)) map.set(id, x);
  }
  return map;
}

function bar(p) {
  const pct = (n) => `${p.total ? (100 * n) / p.total : 0}%`;
  return h('span', { class: 'topic-bar', 'aria-hidden': 'true' },
    h('span', { class: 'topic-bar-done', style: `width:${pct(p.done)}` }),
    h('span', { class: 'topic-bar-started', style: `width:${pct(p.started)}` }));
}

function summaryContent(s, no, exam) {
  const p = progress(s);
  const when = exam ? `${exam.kind === KIND.WRITTEN ? 'schriftlich' : 'mündlich'} ${relativeDays(exam.days)}` : null;
  return [
    h('span', { class: `badge${no <= 3 ? ' lf' : ''}` }, `${no}.`),
    h('span', { class: 'topic-head' },
      h('span', { class: 'topic-subject-name' }, s.name),
      h('span', { class: 'topic-meta' }, progressText(p),
        p.started ? `, ${p.started} angefangen` : '', when ? ` · ${when}` : '')),
    h('span', { class: `topic-count${p.total && p.done === p.total ? ' all' : ''}`, 'aria-hidden': 'true' },
      p.total ? `${p.done}/${p.total}` : '–'),
    p.total ? bar(p) : null,
  ];
}

/** Hält den Fokus über ein Neuzeichnen hinweg (über data-focus). */
function keepFocus(root, paint) {
  const key = root.contains(document.activeElement) ? document.activeElement.dataset?.focus : null;
  paint();
  if (key) root.querySelector(`[data-focus="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

function statusButton(s, t, repaint) {
  const next = nextStatus(t.status);
  return h('button', {
    type: 'button', class: 'topic-status', 'data-focus': `st:${t.id}`,
    'aria-label': `${t.name}: ${STATUS_LABEL[t.status]}. Tippen für ${STATUS_LABEL[next]}.`,
    onClick: () => { change(s.id, (x) => { const y = x.topics.find((z) => z.id === t.id); if (y) y.status = next; }); repaint(); },
  }, t.status === STATUS.DONE ? icon(CHECK) : null);
}

function editorRow(s, t, repaint) {
  const close = () => { editing.delete(s.id); repaint(); };
  const save = () => {
    const n = topicName(input.value);
    input.classList.toggle('bad', !n);
    if (!n) return false;
    if (n !== t.name) change(s.id, (x) => { const y = x.topics.find((z) => z.id === t.id); if (y) y.name = n; });
    return true;
  };
  const input = h('input', {
    type: 'text', class: 'topic-edit', value: t.name, maxlength: String(TOPIC_NAME_MAX), autocomplete: 'off',
    enterkeyhint: 'done', 'aria-label': 'Name des Themas', 'data-focus': `ed:${t.id}`,
    onChange: save,
    onKeydown: (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); if (save()) close(); }
      if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    },
  });
  const row = h('li', { class: `topic-row editing ${t.status}` },
    statusButton(s, t, repaint),
    input,
    h('div', { class: 'topic-edit-actions' },
      h('button', {
        type: 'button', class: 'button danger small-button', 'aria-label': `${t.name} entfernen`,
        onClick: () => { editing.delete(s.id); change(s.id, (x) => { x.topics = x.topics.filter((z) => z.id !== t.id); }); repaint(); },
      }, 'Entfernen'),
      h('button', { type: 'button', class: 'button secondary small-button', onClick: () => { if (save()) close(); } }, 'Fertig')));
  return row;
}

function topicRow(s, t, repaint) {
  if (editing.get(s.id) === t.id) return editorRow(s, t, repaint);
  return h('li', { class: `topic-row ${t.status}` },
    statusButton(s, t, repaint),
    h('button', {
      type: 'button', class: 'topic-name', 'data-focus': `nm:${t.id}`, 'aria-label': `${t.name} umbenennen oder entfernen`,
      onClick: () => { editing.set(s.id, t.id); repaint(true); },
    }, t.name));
}

function subjectBlock(s, no, exam) {
  const summary = h('summary');
  const list = h('ul', { class: 'topic-list' });
  const hint = h('p', { class: 'muted small topic-empty' });
  const input = h('input', {
    type: 'text', maxlength: String(TOPIC_NAME_MAX), autocomplete: 'off', enterkeyhint: 'enter',
    placeholder: 'Thema, z. B. Faust I', 'aria-label': `Neues Thema für ${s.name}`,
  });
  const add = h('button', { type: 'submit', class: 'button secondary small-button' }, 'Hinzufügen');

  const repaint = (focusEditor = false) => {
    const cur = state.subjects.find((x) => x.id === s.id) ?? s;
    keepFocus(block, () => {
      summary.replaceChildren(...summaryContent(cur, no, exam).filter(Boolean));
      list.replaceChildren(...(cur.topics ?? []).map((t) => topicRow(cur, t, repaint)));
      const full = (cur.topics?.length ?? 0) >= MAX_TOPICS;
      input.disabled = add.disabled = full;
      hint.textContent = full ? `Mehr als ${MAX_TOPICS} Themen gehen nicht.`
        : cur.topics?.length ? '' : 'Noch keine Themen. Trag ein, was in der Prüfung drankommen kann.';
      hint.hidden = !hint.textContent;
    });
    if (focusEditor === true) list.querySelector('.topic-edit')?.focus();
    refreshCountdowns();
  };

  const form = h('form', {
    class: 'topic-add',
    onSubmit: (ev) => {
      ev.preventDefault();
      const n = topicName(input.value);
      if (!n) { input.value = ''; input.focus(); return; }
      let ok = false;
      change(s.id, (x) => { ok = addTopic(x, n, newId()); });
      if (ok) input.value = ''; // leer, sonst hält der Sync die Übernahme an
      repaint();
      input.focus(); // Enter fügt hinzu und bleibt im Feld
    },
  }, input, add);

  const block = h('details', {
    class: 'topic-subject', open: opened.has(s.id),
    onToggle: (ev) => { if (ev.target.open) opened.add(s.id); else opened.delete(s.id); },
  }, summary, list, hint, form);
  repaint();
  return block;
}

/** Karte unter „Noten“: Lernplan mit Themen je Prüfungsfach. */
export function topicsCard() {
  const numbers = examNumbers(state);
  const subjects = studySubjects(state, numbers);
  const exams = nextExams(numbers);
  return h('section', { class: 'card topics', id: 'lernplan' },
    h('h2', null, 'Lernplan'),
    h('p', { class: 'muted small' }, 'Sammle je Prüfungsfach die Themen, die drankommen können, und hak ab, was sitzt. '
      + 'Tipp auf den Kreis: offen → angefangen → sitzt. Tipp auf ein Thema, um es umzubenennen oder zu entfernen.'),
    subjects.length ? h('div', { class: 'topic-subjects' }, subjects.map(({ subject, no }) => subjectBlock(subject, no, exams.get(subject.id))))
      : h('p', { class: 'warn small' }, 'Wähle unter „Fächer“ deine Leistungsfächer und dein 4. Prüfungsfach, dann kannst du hier ihre Themen sammeln.'));
}
