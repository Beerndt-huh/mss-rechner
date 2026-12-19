import test from 'node:test';
import assert from 'node:assert/strict';
import { readPdf } from '../src/app/pdf.js';
import { readNotan, buildImport, mergeImport, guessSubject, defaultColumns, semesterMap } from '../src/app/notan.js';
import { demoState, emptyState, normalize, detailEstimate } from '../src/app/state.js';
import { evaluate } from '../src/app/evaluate.js';
import { notanPdf, sampleNotan } from './notanFixture.js';

const sample = () => readNotan(notanPdf(sampleNotan()));
const named = (state, name) => state.subjects.find((s) => s.name === name);

test('PDF lesen: Text mit Position und Zelle, über mehrere Seiten', async () => {
  const pages = await readPdf(notanPdf({ ...sampleNotan(), rowsPerPage: 12 }));
  assert.equal(pages.length, 4);
  const texts = pages[0].map((i) => i.text);
  assert.ok(texts.includes('Notenübersicht') && texts.includes('Notan'));
  const hj = pages[0].find((i) => i.text === 'Halbjahr');
  assert.ok(hj.clip && hj.clip.w > 100, 'Text kennt seine Zelle');
  await assert.rejects(readPdf(new TextEncoder().encode('kein pdf')), /keine PDF/);
});

test('Notan: Halbjahre, Spalten, Zeugnispunkte, offene Halbjahre, Prüfungsfächer', async () => {
  for (const rowsPerPage of [28, 12, 7]) { // Tabellen, die über Seiten weiterlaufen
    const p = await readNotan(notanPdf({ ...sampleNotan(), rowsPerPage }));
    assert.equal(p.total, 5);
    assert.deepEqual(p.columns, ['KL', 'SO', 'GE', 'ER']);
    const m = p.subjects.get('Mathematik');
    assert.equal(m.doubled, true);
    assert.equal(m.sems.get(2).points, 11);
    assert.deepEqual(m.sems.get(2).cols.SO.map((g) => g.p), [11, 13, 9, 14, 12], 'mehrzeilige Zelle');
    assert.equal(m.sems.get(5).points, null, 'offenes Halbjahr ohne Zeugnispunkte');
    assert.equal(m.sems.get(5).avg, 13.33);
    assert.deepEqual(p.subjects.get('Biologie').sems.get(2).cols.SO, [{ p: 6, w: 1 }, { p: 10, w: 0.5 }, { p: 8, w: 1 }]);
    assert.deepEqual(p.exams.map((e) => [e.no, e.name, e.written, e.oral]),
      [[1, 'Mathematik', 12, null], [2, 'Deutsch', null, null], [3, 'Englisch', null, null], [4, 'Sozialkunde', null, 10]]);
  }
});

test('Notan: andere PDFs werden abgelehnt', async () => {
  const { notanPdf: make } = await import('./notanFixture.js');
  const bytes = make({ ...sampleNotan(), sections: [] });
  await assert.rejects(readNotan(bytes), /keine Halbjahre/);
});

test('Übernahme: 11/1 fällt weg, Leistungs- und Prüfungsfächer, Einzelnoten nach Spalte', async () => {
  const { state, notes } = buildImport(await sample());
  assert.deepEqual(state.subjects.map((s) => s.name), ['Mathematik', 'Deutsch', 'Biologie', 'Sport', 'Sozialkunde']);
  const m = named(state, 'Mathematik');
  assert.deepEqual([m.level, m.exam], ['LF', null]);
  assert.deepEqual(m.points, [11, 13, 14, null]);
  const misc = (n) => Array(n).fill('misc');
  const one = (n) => Array(n).fill(1);
  assert.deepEqual(m.details[0], { exams: [10, 12], others: [11, 13, 9, 14, 12], kinds: misc(5), examW: one(2), otherW: one(5) });
  assert.deepEqual(m.details[3], { exams: [12], others: [14], kinds: ['misc'], examW: [1], otherW: [1] });
  const bio = named(state, 'Biologie');
  assert.deepEqual(bio.details[0].otherW, [1, 0.5, 1], 'Gewicht 0,5x aus Notan');
  assert.equal(detailEstimate(bio, 0).value.toFixed(2), '7.40', '(7 + 2 · 19 / 2,5) / 3');
  assert.equal(state.exams[m.id].written, 12);
  const sk = named(state, 'Sozialkunde');
  assert.deepEqual([sk.level, sk.exam, state.exams[sk.id].oral], ['GF', 4, 10]);
  assert.deepEqual(sk.otherParts.map((p) => p.name), ['GE', 'ER'], 'unbekannte Spalten werden eigene Teile');
  assert.equal(sk.details[1].kinds.length, 2);
  const sport = named(state, 'Sport');
  assert.deepEqual(sport.taken, [true, true, false, false]);
  assert.deepEqual(sport.details[0], { exams: [], others: [12, 14], kinds: misc(2), examW: [], otherW: one(2) }, 'Sport-GF ohne Kursarbeiten');
  assert.equal(named(state, 'Deutsch').level, 'LF');
  assert.ok(notes.some((n) => /11\/1/.test(n)));
  assert.ok(!notes.some((n) => /0,5x/.test(n)), 'Gewichte kommen jetzt mit');
  assert.ok(notes.some((n) => /Sport/.test(n)));
  assert.ok(!notes.some((n) => /Englisch/.test(n)));
  assert.ok(evaluate(state), 'rechnet');
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(state))), state, 'gültiger Zustand');
});

test('Übernahme: Spalten selbst zuordnen, Art des Fachs ändern', async () => {
  const p = await sample();
  const { state } = buildImport(p, { columns: { KL: 'skip', SO: 'hue', GE: 'oral', ER: 'skip' }, areas: { Sozialkunde: 'sonstiges' } });
  const m = named(state, 'Mathematik');
  assert.deepEqual(m.details[0].exams, []);
  assert.deepEqual(new Set(m.details[0].kinds), new Set(['hue']));
  const sk = named(state, 'Sozialkunde');
  assert.equal(sk.area, 'sonstiges');
  assert.deepEqual(sk.details[1], { exams: [], others: [7], kinds: ['oral'], examW: [], otherW: [1] });
  assert.deepEqual(sk.otherParts, []);
});

test('Übernahme in vorhandene Daten: gleichnamige Fächer bekommen die Noten, der Rest bleibt', async () => {
  const p = await sample();
  const { state: imported } = buildImport(p);
  const current = demoState();
  const mathe = named(current, 'Mathematik');
  mathe.otherWeights = { oral: 50 };
  const next = mergeImport(current, imported, p);
  const m = named(next, 'Mathematik');
  assert.equal(m.id, mathe.id, 'gleiches Fach');
  assert.equal(m.level, mathe.level, 'Einstellungen bleiben');
  assert.deepEqual(m.otherWeights, { oral: 50 });
  assert.deepEqual(m.points, [11, 13, 14, mathe.points[3]], 'offenes Halbjahr behält die Zeugnispunkte');
  assert.deepEqual(m.details[0].exams, [10, 12]);
  assert.ok(named(next, 'Englisch'), 'Fächer ohne Gegenstück bleiben');
  assert.ok(named(next, 'Sozialkunde') && named(next, 'Sport'), 'neue Fächer kommen dazu');
  assert.equal(next.subjects.length, current.subjects.length + 1, 'nur Sozialkunde ist neu');
  const empty = mergeImport(emptyState(), imported, p);
  assert.equal(empty.subjects.length, imported.subjects.length);
});

test('Fächernamen und Spalten raten', () => {
  assert.deepEqual(guessSubject('Mathe'), { name: 'Mathematik', area: 'mathematik', known: true });
  assert.deepEqual(guessSubject('Katholische Religion').name, 'Kath. Religion');
  assert.deepEqual(guessSubject('Gke'), { name: 'Gke', area: 'gesellschaft', known: false });
  assert.equal(guessSubject('Astronomie').area, 'sonstiges');
  assert.deepEqual(defaultColumns(['KL', 'SO', 'HÜ', 'X']), { KL: 'exams', SO: 'misc', HÜ: 'hue', X: 'new' });
  assert.deepEqual(defaultColumns(['A', 'B']), { A: 'exams', B: 'new' });
  assert.deepEqual([...semesterMap(5)], [[2, 0], [3, 1], [4, 2], [5, 3]]);
  assert.deepEqual([...semesterMap(4)], [[1, 0], [2, 1], [3, 2], [4, 3]]);
});
