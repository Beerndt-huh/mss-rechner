import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semesterSeries, subjectSeries, frame, plot, change, fmtDelta, fmtPoints, describe } from '../src/app/chart.js';
import { demoState, toCoreProfile } from '../src/app/state.js';
import { evaluate } from '../src/app/evaluate.js';

const avg = (average, courses) => ({ average, courses });

test('Notenverlauf: Halbjahre ohne fehlende Kurse zeigen den eingetragenen Schnitt', () => {
  const s = semesterSeries([avg(8, 10), avg(7, 10), avg(null, 0), avg(null, 0)],
    [avg(8, 10), avg(7.5, 11), avg(7.4, 10), avg(null, 0)]);
  assert.deepEqual(s.map((p) => [p.label, p.value, p.estimated]), [
    ['11/2', 8, false], ['12/1', 7.5, true], ['12/2', 7.4, true], ['13', null, false],
  ]);
  assert.equal(s[3].note, 'noch offen');
});

test('Notenverlauf: Fach mit Lücke, nicht belegtem und geschätztem Halbjahr', () => {
  const subject = { id: 'a', taken: [true, true, true, false] };
  const s = subjectSeries(subject, [8, null, 9, null], new Set(['a:2']));
  assert.deepEqual(s.map((p) => [p.value, p.estimated, p.note ?? null]), [
    [8, false, null], [null, false, 'noch offen'], [9, true, null], [null, false, 'nicht belegt'],
  ]);
});

test('Notenverlauf: Skalierung 0–15 und gleichmäßige Abstände', () => {
  const f = frame({ width: 100, height: 40, top: 5, right: 10, bottom: 5, left: 10 });
  assert.equal(f.x(0), 10);
  assert.equal(f.x(3), 90);
  assert.equal(f.y(15), 5);
  assert.equal(f.y(0), 35);
  assert.equal(f.y(7.5), 20);
  assert.equal(f.y(20), 5, 'über 15 bleibt am Rand');
  const g = frame({ width: 100, height: 40, left: 10, right: 10, inset: 10 });
  assert.equal(g.x(0), 20);
  assert.equal(g.x(3), 80);
});

test('Notenverlauf: Linien brechen an Lücken ab, Schätzungen gestrichelt', () => {
  const f = frame({ width: 30, height: 15, n: 4 });
  const series = [
    { label: 'a', value: 15, estimated: false },
    { label: 'b', value: 0, estimated: false },
    { label: 'c', value: null, estimated: false },
    { label: 'd', value: 15, estimated: true },
  ];
  let r = plot(series, f);
  assert.equal(r.solid, 'M0 0L10 15');
  assert.equal(r.dashed, '');
  assert.deepEqual(r.dots.map((d) => [d.i, d.x, d.y]), [[0, 0, 0], [1, 10, 15], [3, 30, 0]]);
  series[2] = { label: 'c', value: 0, estimated: false };
  r = plot(series, f);
  assert.equal(r.solid, 'M0 0L10 15M10 15L20 15');
  assert.equal(r.dashed, 'M20 15L30 0');
});

test('Notenverlauf: Veränderung und Zahlen', () => {
  const c = change([{ label: '11/2', value: 8 }, { label: '12/1', value: null }, { label: '12/2', value: 9.55 }]);
  assert.equal(c.from.label, '11/2');
  assert.equal(c.to.label, '12/2');
  assert.equal(c.delta, 1.6);
  assert.equal(change([{ label: 'x', value: 3 }, { label: 'y', value: null }]), null);
  assert.equal(fmtDelta(1.5), '+1,5');
  assert.equal(fmtDelta(-2), '−2');
  assert.equal(fmtDelta(0), '±0');
  assert.equal(fmtPoints(7), '7');
  assert.equal(fmtPoints(7.86), '7,9');
});

test('Notenverlauf: Text für Screenreader nennt jeden Wert', () => {
  const text = describe([
    { label: '11/2', value: 8, estimated: false },
    { label: '12/1', value: 1, estimated: false },
    { label: '12/2', value: 7.25, estimated: true },
    { label: '13', value: null, estimated: false, note: 'nicht belegt' },
  ], { title: 'Verlauf Mathe' });
  assert.equal(text, 'Verlauf Mathe: 11/2 8 Punkte, 12/1 1 Punkt, 12/2 etwa 7,3 Punkte (geschätzt), 13 nicht belegt.');
});

test('Notenverlauf: Ergebnis liefert Halbjahresschnitte samt Schätzungen', () => {
  const s = demoState();
  for (const x of s.subjects) x.points[3] = null;
  const r = evaluate(s);
  assert.equal(r.semesters[3].courses, 0);
  assert.equal(r.projected[3].courses, s.subjects.length);
  assert.deepEqual(r.projected.slice(0, 3), r.semesters.slice(0, 3));
  const series = semesterSeries(r.semesters, r.projected);
  assert.deepEqual(series.map((p) => p.estimated), [false, false, false, true]);
  assert.equal(series[3].value, r.projected[3].average);
  // nur eingebrachte Kurse: weniger Kurse je Halbjahr, dieselbe Auswahl wie in der Tabelle
  s.settings.onlyCounted = true;
  const q = evaluate(s);
  assert.ok(q.projected.every((p, i) => p.courses >= q.semesters[i].courses));
  assert.ok(q.projected[0].courses < r.projected[0].courses);
});

test('Notenverlauf: Fachverlauf markiert Schätzungen aus toCoreProfile', () => {
  const s = demoState();
  s.subjects[0].points[3] = null;
  const { profile, estimated } = toCoreProfile(s);
  const series = subjectSeries(s.subjects[0], profile.subjects[0].courses, estimated);
  assert.deepEqual(series.map((p) => p.estimated), [false, false, false, true]);
  assert.equal(series[3].value, profile.subjects[0].courses[3]);
});
