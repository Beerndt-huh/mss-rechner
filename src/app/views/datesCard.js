// Prüfungstermine: Countdown (Ergebnis und Noten) und Eingabe der Termine (Noten).

import { h } from '../dom.js';
import { state, update, demo } from '../store.js';
import { examNumbers, newId } from '../state.js';
import { progress, progressShort } from '../topics.js';
import {
  examSlots, datedEntries, splitEntries, todayIso, daysBetween, parseDate, isTime, relativeDays, whenText, formatDate, formatTime,
  countdownText, buildIcs, ICS_NAME, MAX_DATES,
} from '../dates.js';
import { SCHOOLS, schoolById, planSchool, applySchool } from '../schools.js';

let message = null; // { text, ok } nach dem Speichern der Kalenderdatei
let schoolId = SCHOOLS[0]?.id ?? null; // zuletzt gewählte Schule (nur im Speicher)

const entries = () => datedEntries(state, examNumbers(state), todayIso());

/** Wechselt zu „Noten“ und zeigt dort die Termine. */
export function showDates() {
  const go = () => document.getElementById('termine')?.scrollIntoView({ block: 'start' });
  if (location.hash === '#noten') { go(); return; }
  window.addEventListener('hashchange', () => setTimeout(go, 0), { once: true });
  location.hash = 'noten';
}

const dayBadge = (days) => h('span', { class: 'countdown-days', 'aria-hidden': 'true' },
  days > 1 ? [h('strong', null, String(days)), h('span', null, 'Tage')] : h('strong', { class: 'word' }, relativeDays(days)));

/** „7/12 Themen“ aus dem Lernplan, wenn die Prüfung ein Fach mit Themen hat. */
function topicsOf(next) {
  const s = next.exam ? state.subjects.find((x) => x.id === next.key.slice(2)) : null;
  return s ? progressShort(progress(s)) : null;
}

function countdownHead(next) {
  const topics = topicsOf(next);
  return h('span', { class: 'countdown-head' },
    dayBadge(next.days),
    h('span', { class: 'countdown-text' },
      h('span', { class: 'sr-only' }, `${countdownText(next)}.`, topics ? ` Lernplan: ${topics} sitzen.` : ''),
      h('span', { class: 'countdown-kicker', 'aria-hidden': 'true' },
        `${next.exam ? 'Nächste Prüfung' : 'Nächster Termin'} ${relativeDays(next.days)}`),
      h('span', { class: 'countdown-what', 'aria-hidden': 'true' }, next.label),
      h('span', { class: 'countdown-when', 'aria-hidden': 'true' },
        whenText(next), next.note ? ` · ${next.note}` : '', topics ? ` · ${topics}` : '')));
}

/**
 * Countdown zur nächsten Prüfung. variant 'strip': eine Zeile, Antippen zeigt die Termine;
 * 'card': mit allen weiteren Terminen. Ohne kommende Termine null.
 */
export function countdown(variant) {
  const { upcoming } = splitEntries(entries());
  const [next, ...rest] = upcoming;
  let el;
  if (!next) {
    el = h('div', { hidden: true });
  } else if (variant === 'strip') {
    el = h('button', { type: 'button', class: 'countdown strip', onClick: showDates, title: 'Alle Termine' },
      countdownHead(next), h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›'));
  } else {
    el = h('section', { class: 'card countdown' },
      countdownHead(next),
      rest.length ? h('ol', { class: 'date-list' }, rest.map((x) => h('li', null,
        h('span', { class: 'date-when' }, formatDate(x.date), x.time ? h('small', null, formatTime(x.time)) : null),
        h('span', { class: 'date-what' }, x.label),
        h('span', { class: 'date-rel' }, relativeDays(x.days))))) : null,
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'button secondary small-button', onClick: showDates }, 'Termine bearbeiten')));
  }
  el.dataset.countdown = variant;
  return el;
}

/** Zeichnet die Countdowns neu, ohne die Eingabefelder anzufassen (die behalten so den Fokus). */
export function refreshCountdowns() {
  for (const el of document.querySelectorAll('[data-countdown]')) el.replaceWith(countdown(el.dataset.countdown));
}

/** Liest die Felder einer Zeile und speichert den Termin; ohne gültiges Datum entfällt er. */
function saveRow(key, f, name) {
  const date = parseDate(f.date.value) ? f.date.value : null;
  f.date.classList.toggle('bad', !date && f.date.value !== '');
  if (!date && name) { // eigener Termin: leeres Datum nicht übernehmen
    f.date.classList.toggle('bad', true);
    return;
  }
  f.time.disabled = f.note.disabled = !date;
  f.row.classList.toggle('empty', !date);
  update((st) => {
    if (!date) { delete st.dates[key]; return; }
    st.dates[key] = { date, time: isTime(f.time.value) ? f.time.value : null, note: f.note.value.replace(/\s+/g, ' ').trim().slice(0, 40) };
    if (name) st.dates[key].name = name;
  }, { silent: true });
  setRel(f.rel, date);
  refreshCountdowns();
}

function dateRow(key, label, extra, { optional = false, name = null } = {}) {
  const e = state.dates[key];
  const f = {};
  const save = () => saveRow(key, f, name);
  f.date = h('input', { type: 'date', value: e?.date ?? '', required: !!name, 'aria-label': `${label}: Datum`, onChange: save });
  f.time = h('input', { type: 'time', value: e?.time ?? '', disabled: !e, 'aria-label': `${label}: Uhrzeit (freiwillig)`, onChange: save });
  f.note = h('input', {
    type: 'text', value: e?.note ?? '', disabled: !e, maxlength: '40', placeholder: 'Raum, Notiz',
    autocomplete: 'off', 'aria-label': `${label}: Raum oder Notiz`, onChange: save,
  });
  f.rel = setRel(h('span'), e?.date);
  // Uhrzeit und Notiz erscheinen erst mit einem Datum (per CSS, damit die Felder ihren Fokus behalten).
  f.row = h('li', { class: `date-row${e ? '' : ' empty'}` },
    h('div', { class: 'date-label' },
      h('div', { class: 'date-title' }, extra, h('span', { class: 'date-name' }, label)),
      h('div', { class: 'date-meta' }, optional ? h('span', { class: 'muted' }, 'falls du sie machst') : null, f.rel)),
    f.date,
    h('div', { class: 'date-extra' }, f.time, f.note));
  return f.row;
}

/** „in 23 Tagen“ neben dem Namen; vergangene Termine gedämpft. */
function setRel(el, date) {
  const days = date ? daysBetween(todayIso(), date) : null;
  el.className = `date-rel${days !== null && days < 0 ? ' past' : ''}`;
  el.textContent = days === null ? '' : relativeDays(days);
  return el;
}

/** Karte unter „Noten“: Termine eintragen, eigene Termine, Kalenderdatei. */
export function datesCard() {
  const numbers = examNumbers(state);
  const slots = examSlots(state, numbers);
  const own = Object.entries(state.dates).filter(([k]) => k.startsWith('x:'))
    .sort(([, a], [, b]) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const all = entries();
  const shown = message;
  message = null;

  const ownRows = own.map(([key, e]) => {
    const row = dateRow(key, e.name, null, { name: e.name });
    row.querySelector('.date-meta').append(h('button', {
      type: 'button', class: 'button danger small-button', 'aria-label': `${e.name} entfernen`,
      onClick: () => update((st) => { delete st.dates[key]; }, { undo: `Termin „${e.name}“ entfernt` }),
    }, 'Entfernen'));
    return row;
  });

  return h('section', { class: 'card dates', id: 'termine' },
    h('h2', null, 'Prüfungstermine'),
    h('p', { class: 'muted small' }, 'Trag ein, wann deine Prüfungen sind. Der Rechner zählt unter „Noten“ und '
      + '„Ergebnis“ die Tage bis zur nächsten. Uhrzeit und Raum sind freiwillig.'),
    slots.some((x) => x.no <= 3) && SCHOOLS.length ? schoolBox(slots) : null,
    slots.length ? h('ul', { class: 'date-rows' },
      slots.map((s) => dateRow(s.key, s.label, h('span', { class: `badge${s.no <= 3 ? ' lf' : ''}` }, `${s.no}.`), { optional: s.optional })))
      : h('p', { class: 'warn small' }, 'Wähle unter „Fächer“ deine Leistungsfächer und dein 4. Prüfungsfach, dann kannst du hier ihre Termine eintragen.'),
    h('h3', { class: 'dates-sub' }, 'Eigene Termine'),
    ownRows.length ? h('ul', { class: 'date-rows' }, ownRows) : null,
    Object.keys(state.dates).length < MAX_DATES ? addForm() : null,
    h('div', { class: 'row wrap dates-actions' },
      h('button', {
        type: 'button', class: 'button secondary', disabled: !all.length, onClick: () => saveCalendar(),
      }, 'In Kalender eintragen'),
      h('span', { class: 'muted small' }, all.length ? `${all.length} ${all.length === 1 ? 'Termin' : 'Termine'} als .ics-Datei` : 'Noch keine Termine')),
    shown ? h('p', { class: shown.ok ? 'note small' : 'warn small', role: 'status' }, shown.text) : null,
  );
}

/** Schriftliche Termine aus einem veröffentlichten Schulplan übernehmen. */
function schoolBox(slots) {
  const school = schoolById(schoolId);
  const plan = school ? planSchool(school, slots, state.dates) : null;
  const asOf = school ? school.asOf.split('-').reverse().join('.') : '';
  const select = h('select', {
    class: 'school-select', 'aria-label': 'Plan deiner Schule',
    onChange: (ev) => { schoolId = ev.target.value || null; update(() => {}); },
  }, h('option', { value: '' }, 'Plan wählen'),
  SCHOOLS.map((x) => h('option', { value: x.id, selected: x.id === schoolId }, x.name)));
  const notes = [];
  if (plan?.differs.length) notes.push(`Bei ${plan.differs.map((x) => x.name).join(', ')} steht schon ein anderes Datum; das bleibt.`);
  if (plan?.unknown.length) notes.push(`${plan.unknown.map((x) => x.name).join(', ')} ${plan.unknown.length === 1 ? 'steht' : 'stehen'} nicht im Plan.`);
  return h('div', { class: 'school-dates' },
    h('p', { class: 'school-head' }, 'Termine aus dem Plan deiner Schule'),
    h('div', { class: 'row wrap' }, select,
      h('button', {
        type: 'button', class: 'button secondary small-button', disabled: !plan?.add.length,
        onClick: () => {
          let n = 0;
          update((st) => { n = applySchool(st.dates, plan); });
          say(`${n} ${n === 1 ? 'Termin' : 'Termine'} aus dem Plan übernommen. Uhrzeit und Raum stehen nicht im Plan.`);
        },
      }, plan?.add.length ? `${plan.add.length} übernehmen` : 'Übernehmen')),
    school ? h('p', { class: 'muted small' },
      plan.add.length ? `Schriftlich: ${[...plan.add].sort((a, b) => a.date.localeCompare(b.date)).map((x) => `${x.name} ${formatDate(x.date)}`).join(' · ')}`
        : plan.same.length ? 'Die Termine deiner schriftlichen Prüfungen sind schon eingetragen.' : null,
      notes.length ? ` ${notes.join(' ')}` : null,
      ` Nur übernehmen, wenn das der Plan deiner Schule ist. Stand ${asOf}.`) : null);
}

function addForm() {
  const name = h('input', { type: 'text', maxlength: '40', placeholder: 'z. B. Facharbeit abgeben', autocomplete: 'off', 'aria-label': 'Name des Termins' });
  const date = h('input', { type: 'date', 'aria-label': 'Datum des Termins' });
  return h('form', {
    class: 'date-add',
    onSubmit: (ev) => {
      ev.preventDefault();
      const n = name.value.replace(/\s+/g, ' ').trim().slice(0, 40);
      name.classList.toggle('bad', !n);
      date.classList.toggle('bad', !parseDate(date.value));
      if (!n || !parseDate(date.value)) return;
      name.value = ''; // sonst hält der Sync die Übernahme an
      update((st) => { st.dates[`x:${newId()}`] = { date: date.value, time: null, note: '', name: n }; });
    },
  }, name, date, h('button', { type: 'submit', class: 'button secondary small-button' }, 'Hinzufügen'));
}

function say(text, ok = true) {
  message = { text, ok };
  update(() => {}); // neu zeichnen
}

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** Speichert die Kalenderdatei wie eine Sicherung: Android-App, iPhone (Teilen) oder Download. */
async function saveCalendar() {
  const text = buildIcs(entries());
  const done = demo ? 'Kalenderdatei mit den Beispielterminen erstellt.' : 'Kalenderdatei erstellt. Öffne sie, um die Termine in deinen Kalender zu übernehmen.';
  const bridge = window.MssAndroid;
  if (bridge) {
    window.mssSaved = (ok) => say(ok ? 'Kalenderdatei gespeichert. Öffne sie, um die Termine zu übernehmen.' : 'Die Kalenderdatei konnte nicht gespeichert werden.', ok);
    if (bridge.saveCalendar) bridge.saveCalendar(ICS_NAME, text); else bridge.saveFile(ICS_NAME, text);
    return;
  }
  const file = new File([text], ICS_NAME, { type: 'text/calendar' });
  if (isIos() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      say(done);
    } catch (e) {
      if (e.name !== 'AbortError') say('Die Kalenderdatei konnte nicht geteilt werden.', false);
    }
    return;
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: ICS_NAME });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say(done);
}
