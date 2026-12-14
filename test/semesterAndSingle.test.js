import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semesterAverages } from '../src/core/semester.js';
import { estimateSemester } from '../src/core/singleGrades.js';
import { computeBlockOne } from '../src/core/blockOne.js';
import { brochureExample } from './fixtures.js';

test('Halbjahresschnitt über alle belegten Kurse', () => {
  const p = brochureExample();
  const [q1] = semesterAverages(p.subjects);
  const all = [8, 11, 10, 5, 6, 8, 12, 13, 3, 10, 5];
  assert.equal(q1.courses, 11);
  assert.equal(q1.average, all.reduce((a, b) => a + b) / 11);
});

test('Halbjahresschnitt nur über eingebrachte Kurse', () => {
  const p = brochureExample();
  const { selection } = computeBlockOne(p);
  const [q1] = semesterAverages(p.subjects, { onlyCounted: true, selection });
  // Q1 ohne Musik (06), Informatik (03), SkEk (05)
  const counted = [8, 11, 10, 5, 8, 12, 13, 10];
  assert.equal(q1.courses, counted.length);
  assert.equal(q1.average, counted.reduce((a, b) => a + b) / counted.length);
});

test('Einzelnoten Grundfach 1:2', () => {
  const r = estimateSemester({ level: 'GF', exams: [9], others: [12, 12] });
  assert.equal(r.value, 11);
  assert.equal(r.points, 11);
});

test('Einzelnoten Leistungsfach 1:1, halb aufgerundet', () => {
  const r = estimateSemester({ level: 'LF', exams: [10, 11], others: [12] });
  // (10,5 + 12) / 2 = 11,25 -> 11
  assert.equal(r.value, 11.25);
  assert.equal(r.points, 11);
  assert.equal(estimateSemester({ level: 'LF', exams: [10], others: [11] }).points, 11);
});

test('Einzelnoten: neu einsetzende Fremdsprache wie Leistungsfach', () => {
  assert.deepEqual(estimateSemester({ level: 'GF', newLanguage: true, exams: [6], others: [9] }).weights, [1, 1]);
});

test('Einzelnoten: nur eine Art von Noten', () => {
  assert.equal(estimateSemester({ level: 'GF', others: [10, 11] }).points, 11);
  assert.equal(estimateSemester({ level: 'GF' }), null);
});
