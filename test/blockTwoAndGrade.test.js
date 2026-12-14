import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBlockTwo } from '../src/core/blockTwo.js';
import { abiGradeTenths, abiResult, minTotalFor, formatGrade } from '../src/core/grade.js';

test('Broschüre Block II Beispiel 1 (4 Prüfungsfächer) = 153', () => {
  const r = computeBlockTwo({ exams: [
    { no: 1, written: 9 }, { no: 2, written: 10 }, { no: 3, written: 3, oral: 8 }, { no: 4, oral: 7 },
  ] });
  assert.equal(r.factor, 5);
  assert.deepEqual(r.rows.map((x) => x.value), [45, 50, 23, 35]);
  assert.equal(r.result, 153);
  assert.ok(r.ok);
});

test('Broschüre Block II Beispiel 2 (5 Prüfungsfächer) = 140', () => {
  const r = computeBlockTwo({ exams: [
    { no: 1, written: 9 }, { no: 2, written: 10 }, { no: 3, written: 2, oral: 8 },
    { no: 4, oral: 7 }, { no: 5, oral: 5 },
  ] });
  assert.equal(r.factor, 4);
  assert.deepEqual(r.rows.map((x) => x.value), [36, 40, 16, 28, 20]);
  assert.equal(r.result, 140);
});

test('Besondere Lernleistung zählt vierfach als 5. Fach', () => {
  const r = computeBlockTwo({ exams: [
    { no: 1, written: 10 }, { no: 2, written: 10 }, { no: 3, written: 10 }, { no: 4, oral: 10 },
  ], bll: { points: 13 } });
  assert.equal(r.factor, 4);
  assert.equal(r.result, 4 * 40 + 52);
});

test('schriftlich und mündlich 2:1, ab ,5 aufgerundet', () => {
  // (2*7 + 8) / 3 * 5 = 36,67 -> 37
  const r = computeBlockTwo({ exams: [
    { no: 1, written: 7, oral: 8 }, { no: 2, written: 10 }, { no: 3, written: 10 }, { no: 4, oral: 10 },
  ] });
  assert.equal(r.rows[0].value, 37);
});

test('Block II: zu wenige Fächer mit 5 Punkten -> nicht bestanden', () => {
  const r = computeBlockTwo({ exams: [
    { no: 1, written: 15 }, { no: 2, written: 4 }, { no: 3, written: 4 }, { no: 4, oral: 4 },
  ] });
  assert.equal(r.result, 75 + 60);
  assert.equal(r.passedSubjects, 1);
  assert.equal(r.ok, false);
});

test('Block II unvollständig, solange Ergebnisse fehlen', () => {
  const r = computeBlockTwo({ exams: [
    { no: 1, written: 9 }, { no: 2, written: null }, { no: 3, written: 10 }, { no: 4, oral: null },
  ] });
  assert.equal(r.complete, false);
  assert.equal(r.result, null);
});

test('Notentabelle: Grenzen', () => {
  assert.equal(abiGradeTenths(900), 10);
  assert.equal(abiGradeTenths(823), 10);
  assert.equal(abiGradeTenths(822), 11);
  assert.equal(abiGradeTenths(679), 18);
  assert.equal(abiGradeTenths(678), 19);
  assert.equal(abiGradeTenths(517), 27);
  assert.equal(abiGradeTenths(301), 39);
  assert.equal(abiGradeTenths(300), 40);
  assert.equal(abiGradeTenths(299), null);
});

test('Notentabelle passt zur Broschüre in jeder Stufe', () => {
  for (let t = 11; t < 40; t++) {
    assert.equal(abiGradeTenths(minTotalFor(t)), t);
    assert.equal(abiGradeTenths(minTotalFor(t) + 17), t);
    assert.equal(abiGradeTenths(minTotalFor(t) + 18), t - 1);
  }
});

test('Broschüre: 365 + 153 = 518 -> 2,7', () => {
  const r = abiResult(365, 153);
  assert.equal(r.total, 518);
  assert.equal(r.grade, '2,7');
  assert.equal(r.pointsToNextGrade, 535 - 518);
  assert.equal(formatGrade(null), '–');
});
