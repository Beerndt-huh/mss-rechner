import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoState } from '../src/app/state.js';
import { evaluate } from '../src/app/evaluate.js';
import { leverage, openItems, whatIf, cachedLeverage, KIND } from '../src/app/leverage.js';

const by = (s, name) => s.subjects.find((x) => x.name === name);
const find = (L, label) => [...L.items, ...L.idle, ...L.maxed].find((x) => x.label === label);

/** Der Stand, wenn man den neuen Wert wirklich einträgt, ganz normal über evaluate(). */
function entered(s, fn) {
  const copy = structuredClone(s);
  fn(copy);
  return evaluate(copy).abi.total;
}

test('Wo lohnt sich Lernen: alles eingetragen -> keine offenen Stellen', () => {
  const L = leverage(evaluate(demoState()));
  assert.ok(L);
  assert.equal(L.base.total, 518);
  assert.deepEqual([L.items.length, L.idle.length, L.maxed.length], [0, 0, 0]);
});

test('Wo lohnt sich Lernen: ohne Abischnitt gibt es nichts zu rechnen', () => {
  const s = demoState();
  by(s, 'Biologie').exam = null;
  assert.equal(leverage(evaluate(s)), null);
  assert.equal(leverage({ ready: false, problems: ['x'] }), null);
});

test('Prüfungen: +1 Punkt bringt den Faktor in Block II, genau wie beim Eintragen', () => {
  const s = demoState();
  s.exams = {};
  const r = evaluate(s);
  const L = leverage(r);
  const exams = L.items.filter((x) => x.kind !== KIND.COURSE);
  assert.deepEqual(exams.map((x) => x.label), [
    'Englisch schriftl. Prüfung', 'Deutsch schriftl. Prüfung', 'Geschichte schriftl. Prüfung', 'Biologie mündl. Prüfung',
  ]);
  for (const x of exams) {
    assert.equal(x.plusOne.gain, 5, x.label);
    assert.equal(x.plusMax.gain, 15, x.label);
    const field = x.kind === KIND.WRITTEN ? 'written' : 'oral';
    const total = entered(s, (c) => { c.exams[x.subjectId] = { written: null, oral: null, [field]: x.value + 1 }; });
    assert.equal(x.plusOne.total, total, x.label);
  }
  assert.ok(!openItems(r).some((x) => x.label.includes('Englisch mündl.')), 'freiwillige mündliche Prüfung ist keine offene Stelle');
});

test('Kurs: Neuberechnung stimmt mit dem Eintragen überein', () => {
  const s = demoState();
  const mathe = by(s, 'Mathematik');
  mathe.points[3] = null; // geschätzt (8 + 11 + 7) / 3 -> 9
  const L = leverage(evaluate(s));
  const x = find(L, 'Mathematik 13');
  assert.equal(x.kind, KIND.COURSE);
  assert.equal(x.value, 9);
  assert.equal(x.counted, true);
  for (const plus of [1, 2, 3]) {
    const total = entered(s, (c) => { by(c, 'Mathematik').points[3] = 9 + plus; });
    assert.equal(whatIf(evaluate(s), x, plus).total, total, `+${plus}`);
  }
  assert.equal(x.plusOne.total, entered(s, (c) => { by(c, 'Mathematik').points[3] = 10; }));
});

test('Kurs im doppelt gewerteten Leistungsfach bringt mehr als ein Grundfachkurs', () => {
  const s = demoState();
  by(s, 'Englisch').points[3] = null; // LF, zählt doppelt
  by(s, 'Mathematik').points[3] = null; // GF
  const L = leverage(evaluate(s));
  const en = find(L, 'Englisch 13');
  const ma = find(L, 'Mathematik 13');
  assert.equal(en.doubled, true);
  assert.equal(ma.doubled, false);
  assert.ok(en.plusMax.gain > ma.plusMax.gain, `${en.plusMax.gain} > ${ma.plusMax.gain}`);
  assert.ok(L.items.indexOf(en) < L.items.indexOf(ma));
});

test('Kurs, der nicht eingebracht wird und auch mit +3 nichts bringt', () => {
  const s = demoState();
  by(s, 'Informatik').points[3] = null; // (3 + 6 + 5) / 3 -> 5, Informatik zählt gar nicht
  const r = evaluate(s);
  const L = leverage(r);
  const x = find(L, 'Informatik 13');
  assert.ok(L.idle.includes(x));
  assert.equal(x.counted, false);
  assert.equal(entered(s, (c) => { by(c, 'Informatik').points[3] = 8; }), r.abi.total);
});

test('Kurs, der mit mehr Punkten einen anderen verdrängt (neue Kurswahl)', () => {
  const s = demoState();
  by(s, 'Sozialkunde/Erdkunde').points[0] = null; // (5 + 5 + 8) / 3 -> 6, nicht eingebracht
  const r = evaluate(s);
  const x = find(leverage(r), 'Sozialkunde/Erdkunde 11/2');
  assert.equal(x.counted, false);
  for (const plus of [1, 2, 3]) {
    const total = entered(s, (c) => { by(c, 'Sozialkunde/Erdkunde').points[0] = 6 + plus; });
    assert.equal(whatIf(r, x, plus).total, total, `+${plus}`);
  }
  const best = whatIf(r, x, 3);
  assert.ok(best.total >= r.abi.total);
});

test('Rangliste: nach Gewinn bei +3, dann +1; die erste bessere Note wird gefunden', () => {
  const s = demoState();
  s.exams = {};
  for (const x of s.subjects) x.points[3] = null;
  const r = evaluate(s);
  const L = leverage(r);
  assert.ok(L.items.length > 5);
  for (let i = 1; i < L.items.length; i++) {
    const a = L.items[i - 1];
    const b = L.items[i];
    assert.ok(a.plusMax.gain > b.plusMax.gain || (a.plusMax.gain === b.plusMax.gain && a.plusOne.gain >= b.plusOne.gain));
  }
  for (const x of L.items) {
    let first = null;
    for (let p = 1; p <= x.room && !first; p++) {
      const w = whatIf(r, x, p);
      if (w.passed && w.tenths < L.base.tenths) first = p;
    }
    assert.equal(x.better?.plus ?? null, first, x.label);
    if (first) assert.equal(x.better.grade, whatIf(r, x, first).grade);
  }
});

test('Nicht bestanden: die Prüfung, die das Bestehen sichert, wird erkannt', () => {
  const s = demoState();
  by(s, 'Biologie').points = [3, 4, 4, 3];
  s.exams[by(s, 'Englisch').id] = { written: 2, oral: null };
  s.exams[by(s, 'Deutsch').id] = { written: 2, oral: null };
  s.exams[by(s, 'Geschichte').id] = { written: 13, oral: null };
  delete s.exams[by(s, 'Biologie').id]; // geschätzt mit 4
  const L = leverage(evaluate(s));
  assert.equal(L.base.passed, false);
  const bio = find(L, 'Biologie mündl. Prüfung');
  assert.equal(bio.value, 4);
  assert.equal(bio.better.plus, 1);
  assert.equal(bio.better.passed, true);
});

test('Besondere Lernleistung ohne Punkte ist eine offene Stelle (vierfach)', () => {
  const s = demoState();
  s.bll = { subjectId: by(s, 'Mathematik').id, points: null };
  const L = leverage(evaluate(s));
  const x = find(L, 'Besondere Lernleistung (Mathematik)');
  assert.equal(x.kind, KIND.BLL);
  assert.equal(x.plusOne.gain, 4);
  assert.equal(x.plusOne.total, entered(s, (c) => { c.bll.points = x.value + 1; }));
});

test('Schon mit 15 geschätzt: nichts mehr zu holen', () => {
  const s = demoState();
  const sport = by(s, 'Sport');
  sport.points[3] = null;
  sport.details[3] = { exams: [], others: [15], kinds: ['misc'], examW: [], otherW: [1] };
  const L = leverage(evaluate(s));
  assert.deepEqual(L.maxed.map((x) => x.label), ['Sport 13']);
  assert.equal(L.items.length + L.idle.length, 0);
});

test('Höchstens bis 15: bei 14 nur +1', () => {
  const s = demoState();
  const sport = by(s, 'Sport');
  sport.points[3] = null;
  sport.details[3] = { exams: [], others: [14], kinds: ['misc'], examW: [], otherW: [1] };
  const r = evaluate(s);
  const x = [...leverage(r).items, ...leverage(r).idle].find((i) => i.label === 'Sport 13');
  assert.equal(x.room, 1);
  assert.equal(whatIf(r, x, 3).value, 15);
});

test('Ausprobieren ändert nichts am Zustand oder Ergebnis', () => {
  const s = demoState();
  s.exams = {};
  by(s, 'Englisch').points[3] = null;
  const before = structuredClone(s);
  const r = evaluate(s);
  const snapshot = JSON.stringify([r.profile, r.exams, r.blockOne.result, r.blockTwo.result]);
  const L = leverage(r);
  for (const x of L.items) for (let p = 1; p <= 3; p++) whatIf(r, x, p);
  assert.deepEqual(s, before);
  assert.equal(JSON.stringify([r.profile, r.exams, r.blockOne.result, r.blockTwo.result]), snapshot);
});

test('Zwischenspeicher: gleiches Ergebnis wird nicht neu gerechnet', () => {
  const s = demoState();
  s.exams = {};
  const a = cachedLeverage(evaluate(s));
  assert.equal(cachedLeverage(evaluate(s)), a);
  by(s, 'Mathematik').points[3] = null;
  const b = cachedLeverage(evaluate(s));
  assert.notEqual(b, a);
  assert.ok(find(b, 'Mathematik 13'));
});
