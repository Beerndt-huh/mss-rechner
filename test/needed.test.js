import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateWith, neededGrade, neededGrades } from '../src/core/needed.js';
import { estimateSemester } from '../src/core/singleGrades.js';
import * as core from '../src/core/index.js';

const PARTS = ['oral', 'hue', 'test', 'talk', 'misc'];
const exam = { list: 'exams' };
const other = (kind = 'misc') => ({ list: 'others', kind });

test('nächste Kursarbeit im Grundfach (1:2)', () => {
  const input = { level: 'GF', exams: [9], others: [12, 12], kinds: ['oral', 'oral'] };
  // ((9 + x) / 2 + 2 · 12) / 3 >= 11,5  ->  x >= 12
  assert.deepEqual(neededGrade(input, exam, 12), { status: 'need', points: 12, best: 12 });
  assert.equal(estimateWith(input, exam, 11), 11);
  assert.equal(estimateWith(input, exam, 12), 12);
});

test('nächste andere Leistung zählt im Grundfach doppelt, aber nur als eine von mehreren', () => {
  const input = { level: 'GF', exams: [9], others: [12, 12], kinds: ['oral', 'oral'] };
  // (9 + 2 · (24 + x) / 3) / 3 >= 11,5  ->  x >= 14,25
  assert.equal(neededGrade(input, other('oral'), 12).points, 15);
  assert.deepEqual(neededGrade(input, other('oral'), 13), { status: 'unreachable', points: null, best: 12 });
});

test('schon sicher: reicht auch mit 0 Punkten, ,5 wird aufgerundet', () => {
  const input = { level: 'GF', exams: [9], others: [12, 12] };
  // mit 0: ((9 + 0) / 2 + 24) / 3 = 9,5  ->  10
  assert.equal(estimateWith(input, exam, 0), 10);
  assert.deepEqual(neededGrade(input, exam, 10), { status: 'safe', points: 0, best: 12 });
  assert.equal(neededGrade(input, exam, 11).status, 'need');
  assert.equal(neededGrade(input, exam, 0).status, 'safe');
});

test('genau auf der Rundungsgrenze reicht es (Leistungsfach 1:1)', () => {
  const input = { level: 'LF', exams: [10], others: [] };
  // (10 + 11) / 2 = 10,5  ->  11
  assert.equal(neededGrade(input, exam, 11).points, 11);
  assert.equal(neededGrade(input, exam, 15).status, 'unreachable');
  assert.equal(neededGrade(input, exam, 15).best, 13);
});

test('neu einsetzende Fremdsprache rechnet wie Leistungsfach', () => {
  const gf = { level: 'GF', exams: [], others: [12, 12] };
  const lang = { ...gf, newLanguage: true };
  // Grundfach 1:2: (x + 24) / 3 >= 12,5 -> 14; Sprache 1:1: (x + 12) / 2 >= 12,5 -> 13
  assert.equal(neededGrade(gf, exam, 13).points, 14);
  assert.equal(neededGrade(lang, exam, 13).points, 13);
});

test('ohne Noten in der Liste zählt die erste Note voll für ihre Seite', () => {
  // noch keine Kursarbeit: (x + 2 · 12) / 3 >= 11,5 -> x >= 10,5
  assert.equal(neededGrade({ level: 'GF', exams: [], others: [12, 12] }, exam, 12).points, 11);
  // noch keine andere Leistung: (12 + 2x) / 3 >= 9,5 -> x >= 8,25
  assert.equal(neededGrade({ level: 'GF', exams: [12], others: [] }, other(), 10).points, 9);
  // gar keine Noten: die nächste Note ist die Schätzung
  assert.equal(neededGrade({ level: 'GF' }, exam, 11).points, 11);
});

test('vorhandene Gewichte je Note bleiben, die nächste zählt 1×', () => {
  const input = { level: 'GF', exams: [8], examWeights: [0.5], others: [12] };
  // ((0,5 · 8 + x) / 1,5 + 24) / 3 >= 10,5  ->  x >= 7,25
  assert.equal(neededGrade(input, exam, 11).points, 8);
  assert.equal(estimateWith(input, exam, 7), 10);
});

test('Gewichte der Teile: eine Zeile je Teil mit Gewicht, Grenze ,5 reicht', () => {
  const input = {
    level: 'GF', exams: [12], others: [10], kinds: ['oral'], otherWeights: { oral: 75, hue: 25, test: 0 },
  };
  const rows = neededGrades(input, 12, { parts: PARTS });
  assert.deepEqual(rows.map((r) => [r.list, r.kind]), [['exams', null], ['others', 'oral'], ['others', 'hue']]);
  // Kursarbeit: (w + 2 · 10) / 3 mit w <= 13,5 bleibt unter 11,5
  assert.deepEqual(rows[0], { list: 'exams', kind: null, status: 'unreachable', points: null, best: 11 });
  // mündlich: (12 + 2 · (10 + x) / 2) / 3 >= 11,5  ->  x >= 12,5
  assert.equal(rows[1].points, 13);
  // erste HÜ: rest = 0,75 · 10 + 0,25 · x; mit 15: (12 + 2 · 11,25) / 3 = 11,5 -> 12
  assert.equal(rows[2].points, 15);
  assert.equal(rows[2].status, 'need');
});

test('ohne Gewichte der Teile: eine Zeile für alle anderen Leistungen', () => {
  const input = { level: 'GF', exams: [9], others: [12, 12], kinds: ['oral', 'hue'] };
  const rows = neededGrades(input, 12, { parts: PARTS });
  assert.deepEqual(rows.map((r) => [r.list, r.kind, r.points]), [['exams', null, 12], ['others', null, 15]]);
});

test('fehlt einem benutzten Teil das Gewicht, zählt jede Note gleich', () => {
  const input = { level: 'GF', exams: [], others: [10, 8], kinds: ['oral', 'test'], otherWeights: { oral: 50 } };
  const rows = neededGrades(input, 10, { parts: PARTS, withExams: false });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, null);
  // (10 + 8 + x) / 3 >= 9,5  ->  x >= 10,5
  assert.equal(rows[0].points, 11);
});

test('ohne Kursarbeiten (Grundfach Sport) keine Kursarbeit-Zeile', () => {
  const rows = neededGrades({ level: 'GF', others: [9] }, 10, { withExams: false, parts: PARTS });
  assert.deepEqual(rows.map((r) => r.list), ['others']);
  assert.equal(rows[0].points, 10); // (9 + x) / 2 >= 9,5
});

test('gefundene Note ist genau die Grenze und passt zu estimateSemester', () => {
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 300; run++) {
    const level = rand(2) ? 'LF' : 'GF';
    const exams = Array.from({ length: rand(3) }, () => rand(16));
    const others = Array.from({ length: rand(4) }, () => rand(16));
    const input = { level, exams, others };
    const target = rand(16);
    for (const next of [exam, other()]) {
      const r = neededGrade(input, next, target);
      const direct = (x) => estimateSemester({
        level, exams: next.list === 'exams' ? [...exams, x] : exams, others: next.list === 'others' ? [...others, x] : others,
      }).points;
      if (r.status === 'unreachable') assert.ok(direct(15) < target);
      else {
        assert.ok(direct(r.points) >= target);
        if (r.points > 0) assert.ok(direct(r.points - 1) < target);
      }
      assert.equal(r.best, direct(15));
    }
  }
});

test('über den Rechenkern exportiert', () => {
  assert.equal(core.neededGrades, neededGrades);
  assert.equal(core.neededGrade, neededGrade);
});
