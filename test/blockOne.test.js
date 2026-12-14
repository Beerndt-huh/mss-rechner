import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBlockOne, STATUS } from '../src/core/blockOne.js';
import { AREA } from '../src/core/rules.js';
import { brochureExample, subject } from './fixtures.js';

const count = (sel) => Object.values(sel).flat().filter((s) => s === STATUS.REQUIRED || s === STATUS.CHOSEN).length;

test('Broschüre Beispiel 1: P = 402, E I = 365', () => {
  const r = computeBlockOne(brochureExample());
  assert.deepEqual(r.errors, []);
  assert.equal(r.points, 402);
  assert.equal(r.result, 365);
  assert.equal(r.facharbeit.used, 2, 'Facharbeit zählt doppelt');
  assert.deepEqual(r.doubled.sort(), ['Deutsch', 'Englisch']);
  assert.equal(count(r.selection) + r.facharbeit.used, 36);
});

test('Broschüre Beispiel 1: Pflichtkurse wie markiert', () => {
  const { selection: s } = computeBlockOne(brochureExample());
  const R = STATUS.REQUIRED, C = STATUS.CHOSEN, O = STATUS.OUT;
  assert.deepEqual(s.Englisch, [R, R, R, R]);
  assert.deepEqual(s.Musik, [O, R, O, R]);
  assert.deepEqual(s.Informatik, [O, O, O, O]);
  assert.deepEqual(s.Latein.slice(3), [R]);
  assert.deepEqual(s.Sport, [C, C, C, C]);
});

test('ohne Facharbeit: 36 Kurse, Summe sinkt', () => {
  const p = brochureExample();
  p.facharbeit = null;
  const r = computeBlockOne(p);
  // statt FA 2 x 13 kommen die nächstbesten Kurse: Latein 08 und Musik 06 bzw. Info -> 8 + 6
  assert.equal(r.points, 402 - 26 + 14);
  assert.equal(count(r.selection), 36);
});

test('Facharbeit zählt einfach, wenn das besser ist', () => {
  const p = brochureExample();
  p.facharbeit = { subjectId: 'Musik', points: 9 };
  // ohne FA: 13 freie Kurse. Doppelt: 18 statt 8 + 6; einfach: 9 statt 6 -> doppelt ist besser
  assert.equal(computeBlockOne(p).facharbeit.used, 2);
  p.facharbeit.points = 7;
  // doppelt: 14 statt 8 + 6 -> gleich; einfach: 7 statt 6 -> besser
  const r = computeBlockOne(p);
  assert.equal(r.facharbeit.used, 1);
});

test('Volle Punktzahl ist ohne Facharbeit möglich (600)', () => {
  const p = brochureExample();
  for (const s of p.subjects) s.courses = s.courses.map(() => 15);
  p.facharbeit = null;
  assert.equal(computeBlockOne(p).result, 600);
});

test('höchstens 7 Unterkurse: lieber weniger Punkte als ein 8. Unterkurs', () => {
  const ten = [10, 10, 10, 10];
  const p = { facharbeit: null, subjects: [
    subject('Deutsch', AREA.GERMAN, 'LF', ten, { examNo: 1 }),
    subject('Englisch', AREA.LANGUAGE, 'LF', ten, { examNo: 2 }),
    subject('Mathematik', AREA.MATH, 'LF', ten, { examNo: 3 }),
    subject('Biologie', AREA.SCIENCE, 'GF', [4, 4, 10, 10], { examNo: 4 }),
    subject('Geschichte', AREA.SOCIAL, 'GF', [4, 4, 4, 4]),
    subject('Kunst', AREA.ARTS, 'GF', [10, 10, 10, 4]),
    subject('Chemie', AREA.SCIENCE, 'GF', ten),
    subject('Sport', AREA.SPORT, 'GF', [14, 14, 14, 1]),
    subject('Erdkunde', AREA.OTHER, 'GF', [8, 8, 8, 8]),
    subject('Philosophie', AREA.OTHER, 'GF', [9, 9, 9, 9]),
    subject('Religion', AREA.RELIGION, 'GF', [4, 4, 4, 4]),
  ] };
  // Pflicht: 7 Unterkurse (Biologie 2, Geschichte 4, Kunst 13). Sport ginge nur mit dem 1er aus 13.
  const r = computeBlockOne(p);
  assert.deepEqual(r.errors, []);
  assert.equal(r.lowCount, 7);
  assert.deepEqual(r.selection.Sport, Array(4).fill(STATUS.OUT));
  assert.equal(r.selection.Erdkunde.filter((x) => x !== STATUS.OUT).length, 4);
});

test('mehr als 7 Unterkurse nötig -> Fehler', () => {
  const p = brochureExample();
  p.facharbeit = null;
  for (const id of ['Religion', 'Sport', 'Latein', 'SkEk', 'Informatik', 'Musik']) {
    const s = p.subjects.find((x) => x.id === id);
    s.courses = s.courses.map(() => 4);
  }
  const r = computeBlockOne(p);
  assert.equal(r.result, null);
  assert.match(r.errors[0], /Unterkurse/);
});

test('Kurs aus 13 muss mit, wenn ein Pflicht-Grundfach eingebracht wird', () => {
  const p = brochureExample();
  const sport = p.subjects.find((x) => x.id === 'Sport');
  sport.courses = [15, 15, 15, 2];
  const r = computeBlockOne(p);
  const sel = r.selection.Sport;
  if (sel.slice(0, 3).some((s) => s !== STATUS.OUT)) assert.notEqual(sel[3], STATUS.OUT);
  // Zusätzliches Fach außerhalb der Pflichtstundenzahl: Regel gilt nicht
  sport.mandatoryHours = false;
  const r2 = computeBlockOne(p);
  assert.deepEqual(r2.selection.Sport, [STATUS.CHOSEN, STATUS.CHOSEN, STATUS.CHOSEN, STATUS.OUT]);
  assert.ok(r2.points > r.points);
});

test('Kurs mit 0 Punkten wird nie eingebracht; in einem Pflichtfach ist das ein Fehler', () => {
  const p = brochureExample();
  p.subjects.find((x) => x.id === 'Sport').courses = [0, 15, 15, 15];
  assert.equal(computeBlockOne(p).selection.Sport[0], STATUS.OUT);
  p.subjects.find((x) => x.id === 'Mathematik').courses = [8, 0, 7, 7];
  const r = computeBlockOne(p);
  assert.equal(r.result, null);
  assert.match(r.errors[0], /Mathematik.*0 Punkte/);
});

test('4. und 5. Prüfungsfach: alle 4 Kurse sind Pflicht', () => {
  const p = brochureExample();
  p.subjects.find((x) => x.id === 'SkEk').examNo = 5;
  const r = computeBlockOne(p);
  assert.deepEqual(r.selection.SkEk, Array(4).fill(STATUS.REQUIRED));
});

test('fehlendes 4. Prüfungsfach ist nur eine Warnung', () => {
  const p = brochureExample();
  p.subjects.find((x) => x.id === 'Biologie').examNo = null;
  const r = computeBlockOne(p);
  assert.ok(r.result > 0);
  assert.match(r.warnings.join(' '), /4\. Prüfungsfach/);
});

test('künstlerisches Fach nur in 12 belegt: 12/1 und 12/2 sind Pflicht', () => {
  const p = brochureExample();
  const musik = p.subjects.find((x) => x.id === 'Musik');
  musik.courses = [null, 5, 6, null];
  const r = computeBlockOne(p);
  assert.deepEqual(r.selection.Musik, [null, STATUS.REQUIRED, STATUS.REQUIRED, null]);
});

test('Leistungsfach Sport, das nur einfach zählt, wird nicht verdoppelt', () => {
  const p = brochureExample();
  const sport = p.subjects.find((x) => x.id === 'Sport');
  Object.assign(sport, { level: 'LF', examNo: 3, singleOnly: true, courses: [15, 15, 15, 15] });
  Object.assign(p.subjects.find((x) => x.id === 'Geschichte'), { level: 'GF', examNo: null });
  const r = computeBlockOne(p);
  assert.ok(!r.doubled.includes('Sport'));
});

test('falsche Anzahl Leistungsfächer -> Fehler', () => {
  const p = brochureExample();
  p.subjects[0].level = 'GF';
  assert.match(computeBlockOne(p).errors[0], /3 Leistungsfächer/);
});

test('ohne künstlerisches Fach -> Fehler', () => {
  const p = brochureExample();
  p.subjects = p.subjects.filter((s) => s.area !== AREA.ARTS);
  assert.match(computeBlockOne(p).errors.join(' '), /künstlerisches/);
});

test('Wahl der Fremdsprache für die Pflicht: die bessere zählt', () => {
  const p = brochureExample();
  // Englisch wird Grundfach mit schwachen Noten, Geschichte LF -> Pflicht-Fremdsprache = Latein
  Object.assign(p.subjects[0], { level: 'GF', examNo: null, courses: [3, 3, 3, 3] });
  Object.assign(p.subjects.find((x) => x.id === 'Mathematik'), { level: 'LF', examNo: 1 });
  const r = computeBlockOne(p);
  assert.deepEqual(r.selection.Latein, Array(4).fill(STATUS.REQUIRED));
  assert.ok(r.selection.Englisch.filter((s) => s !== STATUS.OUT).length <= 1);
});
