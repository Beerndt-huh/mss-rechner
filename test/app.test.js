import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { normalize, demoState, toCoreProfile, examNumbers, emptyState, makeSubject, setupProblems } from '../src/app/state.js';
import { evaluate, checklist } from '../src/app/evaluate.js';
import { parsePoints } from '../src/app/dom.js';
import { AREA } from '../src/core/rules.js';

test('Beispieldaten ergeben Block I = 365 wie in der Broschüre', () => {
  const r = evaluate(demoState());
  assert.equal(r.ready, true);
  assert.equal(r.blockOne.result, 365);
  assert.equal(r.estimated.size, 0);
});

test('Speichern und Laden erhält alles', () => {
  const s = demoState();
  s.settings.onlyCounted = true;
  s.exams[s.subjects[0].id] = { written: 9, oral: null };
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))), s);
});

test('kaputte Daten werden verworfen statt abzustürzen', () => {
  assert.deepEqual(normalize(null), emptyState());
  assert.deepEqual(normalize('quatsch'), emptyState());
  const s = normalize({ subjects: [
    { name: 'X', area: 'gibtsnicht' },
    { id: 'a', name: 'Mathe', area: AREA.MATH, points: [16, -1, 7.5, 9], taken: [true, false] },
  ], facharbeit: { subjectId: 'fehlt', points: 9 } });
  assert.equal(s.subjects.length, 1);
  assert.deepEqual(s.subjects[0].points, [null, null, null, 9]);
  assert.deepEqual(s.subjects[0].taken, [true, false, true, true]);
  assert.equal(s.facharbeit, null);
});

test('Leistungsfächer bekommen Prüfungsnummern 1–3 in ihrer Reihenfolge', () => {
  const s = demoState();
  const nos = examNumbers(s);
  assert.deepEqual(s.subjects.slice(0, 4).map((x) => nos.get(x.id)), [1, 2, 3, 4]);
});

test('fehlende Punkte werden mit dem Fachschnitt geschätzt', () => {
  const s = demoState();
  const mathe = s.subjects.find((x) => x.name === 'Mathematik');
  mathe.points = [8, 11, 7, null];
  const { profile, estimated } = toCoreProfile(s);
  assert.equal(profile.subjects.find((x) => x.id === mathe.id).courses[3], 9); // (8+11+7)/3 = 8,67
  assert.deepEqual([...estimated], [`${mathe.id}:3`]);
});

test('Fach ganz ohne Punkte: Schätzung mit dem Schnitt aller Kurse', () => {
  const s = demoState();
  const sport = s.subjects.find((x) => x.name === 'Sport');
  sport.points = [null, null, null, null];
  const { profile } = toCoreProfile(s);
  const guess = profile.subjects.find((x) => x.id === sport.id).courses[0];
  assert.ok(guess >= 7 && guess <= 9);
});

test('nicht belegte Halbjahre bleiben leer', () => {
  const s = demoState();
  s.subjects[8].taken = [false, true, true, false];
  const { profile } = toCoreProfile(s);
  assert.deepEqual(profile.subjects[8].courses, [null, 7, 6, null]);
});

test('Checkliste und Einrichtungsfehler', () => {
  const s = emptyState();
  assert.equal(evaluate(s).ready, false);
  s.subjects.push(makeSubject({ name: 'Deutsch', area: AREA.GERMAN, level: 'LF' }));
  assert.equal(checklist(s).find((c) => c.text === 'Deutsch').done, true);
  assert.match(setupProblems(s)[0], /3 Leistungsfächer/);
  const d = demoState();
  d.subjects[5].exam = 4;
  assert.match(setupProblems(d).join(), /4\. Prüfungsfach ist mehrfach/);
});

test('„nur eingebrachte“ Halbjahresschnitte', () => {
  const s = demoState();
  s.settings.onlyCounted = true;
  const r = evaluate(s);
  assert.equal(r.onlyCounted, true);
  assert.equal(r.semesters[0].courses, 8);
});

test('Punkte-Eingabe', () => {
  assert.equal(parsePoints(''), null);
  assert.equal(parsePoints(' 7 '), 7);
  assert.equal(parsePoints('15'), 15);
  assert.equal(parsePoints('16'), undefined);
  assert.equal(parsePoints('1,5'), undefined);
  assert.equal(parsePoints('-1'), undefined);
});

test('Service Worker kennt jede Datei der App', () => {
  const root = new URL('..', import.meta.url).pathname;
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  const files = [...walk(join(root, 'src')), ...walk(join(root, 'icons')).filter((f) => !f.endsWith('maskable.svg'))];
  for (const f of files) assert.ok(sw.includes(`'./${relative(root, f)}'`), `fehlt in sw.js: ${relative(root, f)}`);
});
