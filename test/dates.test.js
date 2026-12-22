import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDate, todayIso, daysBetween, addDays, formatDate, formatTime, relativeDays, normalizeDates, dropSubjectDates,
  examSlots, datedEntries, splitEntries, countdownText, buildIcs, MAX_DATES,
} from '../src/app/dates.js';
import { demoState, emptyState, normalize, examNumbers } from '../src/app/state.js';
import { makeBackup, readBackup } from '../src/app/backup.js';
import { emptyStamps, stampChanges, merge, cleanDoc } from '../src/app/sync/merge.js';
import { DOC_VERSION } from '../src/app/sync/engine.js';

const byName = (s, name) => s.subjects.find((x) => x.name === name).id;

/** Beispiel mit festen Terminen statt der relativen aus demoState. */
function sample() {
  const s = demoState();
  s.dates = {
    [`w:${byName(s, 'Deutsch')}`]: { date: '2027-01-18', time: '08:00', note: 'Aula' },
    [`w:${byName(s, 'Englisch')}`]: { date: '2027-01-21', time: null, note: '' },
    [`o:${byName(s, 'Biologie')}`]: { date: '2027-03-10', time: '10:30', note: 'Raum 204' },
    'x:fa': { date: '2026-12-10', time: null, note: '', name: 'Facharbeit abgeben' },
  };
  return s;
}

// ---------- Kalendertage ----------

test('Datum: nur echte Tage im Format JJJJ-MM-TT', () => {
  assert.deepEqual(parseDate('2027-01-18'), [2027, 1, 18]);
  assert.deepEqual(parseDate('2028-02-29'), [2028, 2, 29]);
  for (const bad of ['2027-02-29', '2027-13-01', '2027-04-31', '2027-1-8', '18.01.2027', '', null, 20270118, '0002-01-18']) {
    assert.equal(parseDate(bad), null, String(bad));
  }
});

test('Datum: heute nach der Ortszeit, Abstände nach Kalendertagen (auch über die Zeitumstellung)', () => {
  assert.equal(todayIso(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
  assert.equal(todayIso(new Date(2027, 0, 1, 0, 1)), '2027-01-01');
  assert.equal(daysBetween('2026-12-22', '2027-01-18'), 27);
  assert.equal(daysBetween('2027-03-27', '2027-03-29'), 2, 'Sommerzeit beginnt am 28. März');
  assert.equal(daysBetween('2027-10-30', '2027-11-01'), 2, 'Sommerzeit endet am 31. Oktober');
  assert.equal(daysBetween('2027-01-18', '2027-01-18'), 0);
  assert.equal(daysBetween('2027-01-18', '2027-01-10'), -8);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('Datum: deutsche Kurzform ohne Verrutschen in UTC', () => {
  assert.equal(formatDate('2027-01-18'), 'Mo, 18. Jan.');
  assert.equal(formatDate('2027-03-01'), 'Mo, 1. März');
  assert.equal(formatDate('2027-05-09'), 'So, 9. Mai');
  assert.equal(formatTime('08:00'), '8:00 Uhr');
  assert.equal(formatTime('13:45'), '13:45 Uhr');
  assert.deepEqual([0, 1, 2, 23, -1, -5].map(relativeDays), ['heute', 'morgen', 'in 2 Tagen', 'in 23 Tagen', 'gestern', 'vor 5 Tagen']);
});

// ---------- Prüfen und Speichern ----------

test('Termine: normalize behält Gültiges und verwirft Kaputtes und Termine gelöschter Fächer', () => {
  const ids = new Set(['a', 'b']);
  const out = normalize({
    subjects: [{ id: 'a', name: 'Deutsch', area: 'GERMAN' }],
  });
  assert.deepEqual(out.dates, {});
  const d = normalizeDates({
    'w:a': { date: '2027-01-18', time: '8:00', note: '  Raum   12  ' },
    'o:b': { date: '2027-03-10', time: '10:30', note: 5 },
    'w:weg': { date: '2027-01-19' },
    'o:a': { date: '2027-02-30' },
    'x:1': { date: '2027-02-01', name: '  Facharbeit  ', time: '25:00' },
    'x:2': { date: '2027-02-01', name: '   ' },
    'x:': { date: '2027-02-01', name: 'ohne ID' },
    'y:a': { date: '2027-02-01' },
    'w:b': null,
  }, ids);
  assert.deepEqual(d, {
    'w:a': { date: '2027-01-18', time: null, note: 'Raum 12' },
    'o:b': { date: '2027-03-10', time: '10:30', note: '' },
    'x:1': { date: '2027-02-01', time: null, note: '', name: 'Facharbeit' },
  });
  assert.deepEqual(normalizeDates([1, 2], ids), {});
  assert.deepEqual(normalizeDates('x', ids), {});
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`x:${i}`, { date: '2027-01-01', name: `T${i}` }]));
  assert.equal(Object.keys(normalizeDates(many, ids)).length, MAX_DATES);
});

test('Termine: Speichern, Laden und Sicherung erhalten sie; ein gelöschtes Fach nimmt seine mit', () => {
  const s = sample();
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).dates, s.dates);
  assert.deepEqual(readBackup(makeBackup(s)).dates, s.dates);
  assert.deepEqual(emptyState().dates, {});
  const deutsch = byName(s, 'Deutsch');
  const without = { ...s, subjects: s.subjects.filter((x) => x.id !== deutsch) };
  assert.equal(normalize(without).dates[`w:${deutsch}`], undefined);
  assert.equal(Object.keys(normalize(without).dates).length, 3);
  dropSubjectDates(s.dates, deutsch);
  assert.equal(s.dates[`w:${deutsch}`], undefined);
});

test('Beispiel: Termine liegen relativ zu heute, einer ist schon vorbei', () => {
  const s = demoState();
  const { upcoming, past } = splitEntries(datedEntries(s, examNumbers(s), todayIso()));
  assert.equal(upcoming[0].label, 'Deutsch schriftlich');
  assert.equal(upcoming[0].days, 23);
  assert.equal(past.length, 1);
});

// ---------- Countdown ----------

test('Prüfungen mit Termin: PF 1–3 schriftlich und mündlich, PF 4/5 mündlich', () => {
  const s = sample();
  const slots = examSlots(s, examNumbers(s));
  assert.deepEqual(slots.map((x) => x.label), [
    'Englisch schriftlich', 'Englisch mündlich', 'Deutsch schriftlich', 'Deutsch mündlich',
    'Geschichte schriftlich', 'Geschichte mündlich', 'Biologie mündlich',
  ]);
  assert.equal(slots.find((x) => x.label === 'Deutsch mündlich').optional, true);
  assert.equal(slots.find((x) => x.label === 'Biologie mündlich').optional, false);
});

test('Countdown: nächster Termin zuerst, vergangene getrennt, Text wie gewünscht', () => {
  const s = sample();
  const all = datedEntries(s, examNumbers(s), '2026-12-26');
  assert.deepEqual(all.map((x) => [x.label, x.days]), [
    ['Facharbeit abgeben', -16], ['Deutsch schriftlich', 23], ['Englisch schriftlich', 26], ['Biologie mündlich', 74],
  ]);
  const { upcoming, past } = splitEntries(all);
  assert.equal(countdownText(upcoming[0]), 'Nächste Prüfung: Deutsch schriftlich in 23 Tagen (Mo, 18. Jan., 8:00 Uhr)');
  assert.equal(countdownText(upcoming[1]), 'Nächste Prüfung: Englisch schriftlich in 26 Tagen (Do, 21. Jan.)');
  assert.deepEqual(past.map((x) => x.label), ['Facharbeit abgeben']);
  assert.equal(countdownText(past[0]), 'Nächster Termin: Facharbeit abgeben vor 16 Tagen (Do, 10. Dez.)');

  const day = splitEntries(datedEntries(s, examNumbers(s), '2027-01-18'));
  assert.equal(countdownText(day.upcoming[0]), 'Nächste Prüfung: Deutsch schriftlich heute (Mo, 18. Jan., 8:00 Uhr)', 'am Tag selbst noch da');
  assert.equal(splitEntries(datedEntries(s, examNumbers(s), '2027-01-19')).upcoming[0].label, 'Englisch schriftlich');
  assert.equal(splitEntries(datedEntries(s, examNumbers(s), '2027-03-11')).upcoming.length, 0);
});

test('Countdown: am selben Tag nach Uhrzeit, ganztägige zuerst; nicht mehr Prüfungsfach -> nicht gezeigt', () => {
  const s = sample();
  const bio = byName(s, 'Biologie');
  s.dates[`o:${bio}`].date = '2027-01-18';
  s.dates[`o:${bio}`].time = '07:30';
  s.dates['x:fa'].date = '2027-01-18';
  assert.deepEqual(datedEntries(s, examNumbers(s), '2027-01-01').slice(0, 3).map((x) => x.label),
    ['Facharbeit abgeben', 'Biologie mündlich', 'Deutsch schriftlich']);
  s.subjects.find((x) => x.id === bio).exam = null; // Biologie ist kein Prüfungsfach mehr
  assert.ok(!datedEntries(s, examNumbers(s), '2027-01-01').some((x) => x.label === 'Biologie mündlich'));
});

// ---------- Kalenderdatei ----------

test('Kalenderdatei: ganztägig oder mit Uhrzeit, CRLF, Sonderzeichen maskiert, lange Zeilen umgebrochen', () => {
  const s = sample();
  s.dates['x:fa'].name = 'Facharbeit; Abgabe, Büro';
  s.dates['x:lang'] = { date: '2027-02-01', time: null, note: 'Ä'.repeat(40), name: 'Ö'.repeat(40) };
  const ics = buildIcs(datedEntries(s, examNumbers(s), '2026-12-26'), new Date(Date.UTC(2026, 11, 26, 9, 5, 7)));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'nur CRLF');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 5);
  assert.ok(ics.includes('DTSTAMP:20261226T090507Z'));
  assert.ok(ics.includes('DTSTART:20270118T080000\r\nDURATION:PT4H\r\nSUMMARY:Abitur: Deutsch schriftlich\r\nDESCRIPTION:Aula'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270121\r\nDTEND;VALUE=DATE:20270122'));
  assert.ok(ics.includes('DTSTART:20270310T103000\r\nDURATION:PT30M'));
  assert.ok(ics.includes('SUMMARY:Facharbeit\\; Abgabe\\, Büro'));
  assert.ok(ics.includes(`UID:w-${byName(s, 'Deutsch')}@mss-rechner`));
  const enc = new TextEncoder();
  for (const line of ics.split('\r\n')) assert.ok(enc.encode(line).length <= 75, line);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes(`SUMMARY:${'Ö'.repeat(40)}`));
  assert.ok(unfolded.includes(`DESCRIPTION:${'Ä'.repeat(40)}`));
  assert.equal(buildIcs([]).match(/VEVENT/g), null);
});

// ---------- Sync ----------

test('Sync: Format 4 wegen der Termine (seitdem nur höher)', () => {
  assert.ok(DOC_VERSION >= 4);
});

const doc = (state, t) => ({ state, stamps: stampChanges(emptyState(), state, emptyStamps(), t) });
const edit = (d, t, fn) => {
  const state = structuredClone(d.state);
  fn(state);
  const next = normalize(state);
  return { state: next, stamps: stampChanges(d.state, next, d.stamps, t) };
};

test('Sync: Termine bleiben beim Zusammenführen erhalten, auch neben Änderungen an Fächern', () => {
  const base = doc(sample(), 100);
  assert.ok(base.stamps.dates > 0);
  const deutsch = byName(base.state, 'Deutsch');
  const a = edit(base, 200, (s) => { s.dates[`w:${deutsch}`].time = '09:00'; s.dates['x:neu'] = { date: '2027-04-01', time: null, note: '', name: 'Zeugnis' }; });
  const b = edit(base, 300, (s) => { s.subjects[0].points[0] = 15; s.settings.target = 20; });
  for (const m of [merge(a, b), merge(b, a)]) {
    assert.equal(m.state.dates[`w:${deutsch}`].time, '09:00');
    assert.equal(m.state.dates['x:neu'].name, 'Zeugnis');
    assert.equal(m.state.subjects[0].points[0], 15);
    assert.equal(m.state.settings.target, 20);
    assert.equal(m.stamps.dates, a.stamps.dates);
  }
  // Ein Gerät ohne Termine (Stempel 0) überschreibt sie nicht.
  const empty = doc(demoState(), 50);
  empty.state.dates = {};
  empty.stamps.dates = 0;
  assert.deepEqual(merge(empty, base).state.dates, base.state.dates);
  // Gespeicherte Dokumente behalten Termine und Stempel.
  const clean = cleanDoc(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(clean.state.dates, a.state.dates);
  assert.equal(clean.stamps.dates, a.stamps.dates);
});

test('Sync: die neuere Änderung der Termine gewinnt; Termine eines anderswo gelöschten Fachs fallen weg', () => {
  const base = doc(sample(), 100);
  const deutsch = byName(base.state, 'Deutsch');
  const a = edit(base, 200, (s) => { s.dates[`w:${deutsch}`].date = '2027-01-19'; });
  const b = edit(base, 300, (s) => { s.dates[`w:${deutsch}`].note = 'Raum 1'; });
  assert.deepEqual(merge(a, b).state.dates[`w:${deutsch}`], { date: '2027-01-18', time: '08:00', note: 'Raum 1' });
  const gone = edit(base, 400, (s) => { s.subjects = s.subjects.filter((x) => x.id !== deutsch); });
  const m = merge(a, gone);
  assert.equal(m.state.subjects.some((x) => x.id === deutsch), false);
  assert.equal(m.state.dates[`w:${deutsch}`], undefined);
  assert.equal(Object.keys(m.state.dates).length, 3);
});
