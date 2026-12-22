import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHOOLS, schoolById, writtenDate, planSchool, applySchool } from '../src/app/schools.js';
import { examSlots, parseDate } from '../src/app/dates.js';
import { makeSubject, examNumbers, emptyState } from '../src/app/state.js';
import { AREA, LEVEL } from '../src/core/rules.js';

const plan27 = schoolById('abi27-a');

test('Schulpläne: gültige Daten im Prüfungszeitraum, Fächer nur einmal', () => {
  for (const s of SCHOOLS) {
    assert.ok(s.name && parseDate(s.asOf));
    const seen = new Set();
    for (const w of s.written) {
      assert.ok(parseDate(w.date), w.date);
      assert.ok(w.date >= s.period[0] && w.date <= s.period[1], w.date);
      for (const n of w.subjects) { assert.ok(!seen.has(n), n); seen.add(n); }
    }
  }
});

test('Plan 2027: Fächer über den Namen, auch Kombifächer', () => {
  assert.equal(writtenDate(plan27, 'Deutsch'), '2027-01-13');
  assert.equal(writtenDate(plan27, 'Informatik'), '2027-01-13');
  assert.equal(writtenDate(plan27, 'englisch'), '2027-01-15');
  assert.equal(writtenDate(plan27, 'Sozialkunde/Erdkunde'), '2027-01-18');
  assert.equal(writtenDate(plan27, 'Geschichte'), '2027-01-18');
  assert.equal(writtenDate(plan27, 'Mathematik'), '2027-01-20');
  assert.equal(writtenDate(plan27, 'Chemie'), '2027-01-29');
  assert.equal(writtenDate(plan27, 'Latein'), null);
});

function lfState(names) {
  const s = emptyState();
  for (const name of names) {
    const sub = makeSubject({ name, area: AREA.OTHER, level: LEVEL.LF });
    s.subjects.push(sub);
  }
  s.dates = {};
  return s;
}

test('Übernahme: nur schriftliche PF 1–3, fehlende Termine; vorhandene bleiben', () => {
  const s = lfState(['Deutsch', 'Englisch', 'Latein']);
  const [de, en, la] = s.subjects;
  const slots = examSlots(s, examNumbers(s));
  s.dates[`w:${en.id}`] = { date: '2027-01-16', time: '08:00', note: 'Aula' };
  const plan = planSchool(plan27, slots, s.dates);
  assert.deepEqual(plan.add.map((x) => [x.key, x.date]), [[`w:${de.id}`, '2027-01-13']]);
  assert.deepEqual(plan.differs.map((x) => x.key), [`w:${en.id}`]);
  assert.deepEqual(plan.unknown.map((x) => x.key), [`w:${la.id}`]);
  assert.equal(applySchool(s.dates, plan), 1);
  assert.deepEqual(s.dates[`w:${de.id}`], { date: '2027-01-13', time: null, note: '' });
  assert.deepEqual(s.dates[`w:${en.id}`], { date: '2027-01-16', time: '08:00', note: 'Aula' });
  const again = planSchool(plan27, slots, s.dates);
  assert.equal(again.add.length, 0);
  assert.deepEqual(again.same.map((x) => x.key), [`w:${de.id}`]);
});
