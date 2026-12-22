import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoState } from '../src/app/state.js';
import { evaluate } from '../src/app/evaluate.js';
import { oralExamAdvice, oralOptions, thresholds, EFFECT } from '../src/app/oral.js';

const by = (s, name) => s.subjects.find((x) => x.name === name);
const subj = (A, name) => A.subjects.find((x) => x.name === name);

/** Der Stand, wenn man die mündliche Prüfung wirklich einträgt, ganz normal über evaluate(). */
function entered(s, name, oral) {
  const copy = structuredClone(s);
  const id = by(copy, name).id;
  copy.exams[id] = { ...copy.exams[id], oral };
  const r = evaluate(copy);
  const passed = r.checks.every((c) => c.ok === true);
  return { total: r.abi.total, grade: r.abi.grade, passed, value: r.blockTwo.rows.find((x) => x.subjectId === id).value };
}

/** Prüft alle 16 Möglichkeiten eines Fachs gegen das echte Eintragen. */
function matchesEntering(s, A, name) {
  const x = subj(A, name);
  assert.ok(x, name);
  for (const o of x.options) {
    const e = entered(s, name, o.oral);
    assert.deepEqual({ total: o.total, grade: o.grade, passed: o.passed, value: o.value }, e, `${name} mündlich ${o.oral}`);
  }
}

/** Die Schwellen noch einmal ganz direkt aus der Definition. */
function bruteThresholds(options, base) {
  const better = options.filter((x) => x.total > base.total).map((x) => x.oral);
  const worse = options.filter((x) => x.total < base.total).map((x) => x.oral);
  return {
    betterFrom: better.length ? Math.min(...better) : null,
    worseBelow: worse.length ? Math.max(...worse) + 1 : null,
  };
}

/** Bestanden knapp: Englisch schriftlich 5, Block II nur mit 2 Fächern über 5 Punkten. */
function narrowPass() {
  const s = demoState();
  s.exams[by(s, 'Englisch').id] = { written: 5, oral: null };
  s.exams[by(s, 'Deutsch').id] = { written: 4, oral: null };
  s.exams[by(s, 'Geschichte').id] = { written: 4, oral: null };
  s.exams[by(s, 'Biologie').id] = { written: null, oral: 15 };
  return s;
}

/** Nicht bestanden in Block II. */
function failing() {
  const s = demoState();
  by(s, 'Biologie').points = [3, 4, 4, 3];
  s.exams[by(s, 'Englisch').id] = { written: 2, oral: null };
  s.exams[by(s, 'Deutsch').id] = { written: 9, oral: null };
  s.exams[by(s, 'Geschichte').id] = { written: 3, oral: null };
  s.exams[by(s, 'Biologie').id] = { written: null, oral: 4 };
  return s;
}

test('Mündlich: Beispieldaten – nur Fächer mit schriftlichem Ergebnis und ohne mündliches', () => {
  const A = oralExamAdvice(evaluate(demoState()));
  assert.deepEqual(A.base, { blockTwo: 153, total: 518, tenths: 27, grade: '2,7', passed: true });
  assert.equal(A.factor, 5);
  assert.deepEqual(A.subjects.map((x) => x.name), ['Englisch', 'Deutsch']);
  assert.deepEqual(A.taken.map((x) => x.name), ['Geschichte']);
  assert.deepEqual(A.waiting, []);
  const en = subj(A, 'Englisch');
  assert.equal(en.options.length, 16);
  assert.deepEqual([en.written, en.value, en.courseMean], [9, 45, 9]);
  // 518 liegt knapp über 517 (Grenze zu 2,8): schon 8 mündlich kostet die Note.
  assert.deepEqual([en.betterFrom, en.worseBelow], [10, 9]);
  assert.deepEqual(en.grades, []);
  assert.deepEqual(en.downBelow, { below: 9, tenths: 28, grade: '2,8', passed: true });
  assert.equal(en.failBelow, null);
  assert.equal(en.passFrom, null);
  const de = subj(A, 'Deutsch');
  assert.deepEqual([de.betterFrom, de.worseBelow], [11, 10]);
});

test('Mündlich: jede Punktzahl ergibt genau das, was beim Eintragen herauskommt', () => {
  const s = demoState();
  matchesEntering(s, oralExamAdvice(evaluate(s)), 'Englisch');
  matchesEntering(s, oralExamAdvice(evaluate(s)), 'Deutsch');
  const f = failing();
  for (const name of ['Englisch', 'Deutsch', 'Geschichte']) matchesEntering(f, oralExamAdvice(evaluate(f)), name);
});

test('Mündlich: Rundung je Fach (2 : 1), auch vierfach bei fünf Prüfungsfächern', () => {
  const s = demoState();
  by(s, 'Latein').exam = 5;
  s.exams[by(s, 'Latein').id] = { written: null, oral: 11 };
  s.exams[by(s, 'Englisch').id] = { written: 8, oral: null };
  const A = oralExamAdvice(evaluate(s));
  assert.equal(A.factor, 4);
  const en = subj(A, 'Englisch');
  // (2 · 8 + 9) · 4 / 3 = 33,3 -> 33; (2 · 8 + 10) · 4 / 3 = 34,7 -> 35; ohne mündlich 32
  assert.equal(en.value, 32);
  assert.equal(en.options[9].value, 33);
  assert.equal(en.options[10].value, 35);
  assert.equal(en.options[7].value, 31); // 30,7 -> 31: schon 1 unter schriftlich kostet
  matchesEntering(s, A, 'Englisch');
});

test('Mündlich: Schwellen stimmen mit der direkten Definition überein, Ergebnis steigt mit den Punkten', () => {
  for (const s of [demoState(), narrowPass(), failing()]) {
    const A = oralExamAdvice(evaluate(s));
    for (const x of A.subjects) {
      const b = bruteThresholds(x.options, A.base);
      assert.equal(x.betterFrom, b.betterFrom, x.name);
      assert.equal(x.worseBelow, b.worseBelow, x.name);
      for (let i = 1; i < 16; i++) {
        assert.ok(x.options[i].total >= x.options[i - 1].total, `${x.name} ${i}`);
        assert.ok(!x.options[i - 1].passed || x.options[i].passed, `${x.name} ${i}`);
      }
      // Mündlich so viel wie schriftlich ändert nichts.
      assert.equal(x.options[x.written].gain, 0, x.name);
      assert.equal(x.options[x.written].effect, EFFECT.SAME, x.name);
    }
  }
});

test('Mündlich: bessere Note ab einer Punktzahl, mit der Note dazu', () => {
  const s = demoState();
  s.exams[by(s, 'Deutsch').id] = { written: 12, oral: null };
  s.exams[by(s, 'Geschichte').id] = { written: null, oral: null }; // geschätzt mit 8
  const r = evaluate(s);
  assert.equal(r.abi.grade, '2,6');
  assert.equal(r.abi.total, 545);
  const en = subj(oralExamAdvice(r), 'Englisch');
  assert.deepEqual(en.grades, [{ from: 14, tenths: 25, grade: '2,5' }]);
  assert.equal(en.options[14].effect, EFFECT.UP);
  assert.equal(en.options[13].effect, EFFECT.PLUS);
  assert.equal(entered(s, 'Englisch', 14).grade, '2,5');
  assert.equal(entered(s, 'Englisch', 13).grade, '2,6');
  assert.equal(en.downBelow.below, 3);
  assert.equal(en.downBelow.grade, '2,7');
  assert.equal(entered(s, 'Englisch', 2).grade, '2,7');
  assert.equal(entered(s, 'Englisch', 3).grade, '2,6');
});

test('Mündlich: rettet das Bestehen – ab welcher Punktzahl', () => {
  const s = failing();
  const r = evaluate(s);
  const A = oralExamAdvice(r);
  assert.equal(A.base.passed, false);
  assert.ok(r.checks.some((c) => c.ok === false));
  const en = subj(A, 'Englisch');
  assert.equal(en.passFrom, 11);
  assert.equal(entered(s, 'Englisch', 10).passed, false);
  assert.equal(entered(s, 'Englisch', 11).passed, true);
  assert.equal(en.options[11].effect, EFFECT.RESCUE);
  assert.equal(en.options[10].effect, EFFECT.PLUS);
  assert.equal(en.options[0].effect, EFFECT.MINUS);
  assert.deepEqual(en.grades, []);
  assert.equal(en.downBelow, null);
  assert.equal(en.failBelow, null);
  assert.equal(subj(A, 'Geschichte').passFrom, 9);
  assert.equal(subj(A, 'Deutsch').passFrom, null, 'Deutsch allein reicht nicht');
  assert.equal(entered(s, 'Deutsch', 15).passed, false);
});

test('Mündlich: zu wenig mündlich kann das Bestehen kosten', () => {
  const s = narrowPass();
  const A = oralExamAdvice(evaluate(s));
  assert.equal(A.base.passed, true);
  const en = subj(A, 'Englisch');
  // 5 schriftlich = 25 (genau die Grenze); (2 · 5 + 4) · 5 / 3 = 23,3 -> 23 < 25
  assert.equal(en.failBelow, 5);
  assert.equal(en.options[4].effect, EFFECT.FAIL);
  assert.equal(entered(s, 'Englisch', 4).passed, false);
  assert.equal(entered(s, 'Englisch', 5).passed, true);
  assert.equal(en.downBelow.below, 5);
  assert.equal(en.downBelow.passed, false);
  assert.equal(subj(A, 'Deutsch').failBelow, null, 'Deutsch zählt für die Bedingung ohnehin nicht');
});

test('Mündlich: Ränder – schriftlich 15 und schriftlich 0', () => {
  const s = demoState();
  s.exams[by(s, 'Englisch').id] = { written: 15, oral: null };
  s.exams[by(s, 'Deutsch').id] = { written: 0, oral: null };
  const A = oralExamAdvice(evaluate(s));
  const en = subj(A, 'Englisch');
  assert.equal(en.betterFrom, null);
  assert.equal(en.worseBelow, 15);
  const de = subj(A, 'Deutsch');
  assert.equal(de.worseBelow, null);
  assert.equal(de.betterFrom, 1); // (0 + 1) · 5 / 3 = 1,7 -> 2
  assert.equal(de.options[1].value, 2);
});

test('Mündlich: ohne schriftliche Ergebnisse nur „wartet“, mit eingetragener mündlicher nichts zu tun', () => {
  const s = demoState();
  s.exams = { [by(s, 'Biologie').id]: { written: null, oral: 7 } };
  let A = oralExamAdvice(evaluate(s));
  assert.deepEqual(A.subjects, []);
  assert.deepEqual(A.waiting.map((x) => x.name), ['Englisch', 'Deutsch', 'Geschichte']);

  s.exams[by(s, 'Deutsch').id] = { written: 11, oral: null };
  A = oralExamAdvice(evaluate(s));
  assert.deepEqual(A.subjects.map((x) => x.name), ['Deutsch']);
  assert.deepEqual(A.waiting.map((x) => x.name), ['Englisch', 'Geschichte']);
  // Die geschätzten Prüfungen bleiben, wie sie sind (Englisch 9 aus dem Kursschnitt).
  matchesEntering(s, A, 'Deutsch');

  for (const name of ['Englisch', 'Deutsch', 'Geschichte']) s.exams[by(s, name).id] = { written: 8, oral: 8 };
  A = oralExamAdvice(evaluate(s));
  assert.deepEqual(A.subjects, []);
  assert.equal(A.taken.length, 3);
});

test('Mündlich: ohne Abischnitt gibt es nichts zu rechnen', () => {
  const s = demoState();
  by(s, 'Biologie').exam = null;
  assert.equal(oralExamAdvice(evaluate(s)), null);
  assert.equal(oralExamAdvice({ ready: false, problems: ['x'] }), null);
  assert.equal(oralExamAdvice(null), null);
});

test('Mündlich: Durchrechnen ändert nichts am Zustand oder Ergebnis', () => {
  const s = failing();
  const before = structuredClone(s);
  const r = evaluate(s);
  const snapshot = JSON.stringify([r.exams, r.blockTwo, r.abi]);
  const A = oralExamAdvice(r);
  for (const row of r.exams.rows.filter((x) => x.no <= 3)) oralOptions(r, row);
  assert.ok(A.subjects.length);
  assert.deepEqual(s, before);
  assert.equal(JSON.stringify([r.exams, r.blockTwo, r.abi]), snapshot);
});

test('Mündlich: Schwellen aus einer gebauten Reihe', () => {
  const base = { total: 500, tenths: 29, passed: true };
  const mk = (oral, total, tenths, passed = true) => ({ oral, total, tenths, passed, grade: String(tenths) });
  const options = Array.from({ length: 16 }, (_, o) => {
    if (o < 2) return mk(o, 480, 30, false);
    if (o < 6) return mk(o, 495, 30);
    if (o < 8) return mk(o, 497, 29);
    if (o === 8) return mk(o, 500, 29);
    if (o < 12) return mk(o, 505, 29);
    if (o < 15) return mk(o, 512, 28);
    return mk(o, 520, 27);
  });
  assert.deepEqual(thresholds(options, base), {
    betterFrom: 9,
    worseBelow: 8,
    grades: [{ from: 12, tenths: 28, grade: '28' }, { from: 15, tenths: 27, grade: '27' }],
    downBelow: { below: 6, tenths: 30, grade: '30', passed: true },
    passFrom: null,
    failBelow: 2,
  });
});
