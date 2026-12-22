// „Freiwillige mündliche Prüfung – lohnt sie sich?“
//
// In den Prüfungsfächern 1–3 (schriftlich) kann man nach den schriftlichen Ergebnissen zusätzlich eine
// mündliche Prüfung beantragen. Sie zählt 2 : 1 mit der schriftlichen (Rundung je Fach) und zählt auch,
// wenn sie schlechter ausfällt. Für jedes Fach mit schriftlichem Ergebnis und ohne mündliches rechnet die
// App Block II mit jeder möglichen mündlichen Punktzahl 0–15 neu (echter Rechenweg aus src/core), dazu
// Gesamtpunkte, Note und ob bestanden ist. Jedes Fach wird für sich betrachtet; alle anderen Werte (auch
// Schätzungen) bleiben, wie sie sind. Nichts davon wird gespeichert.

import { computeBlockTwo, abiResult } from '../core/index.js';
import { BLOCK_ONE_MIN, roundHalfUp } from '../core/rules.js';

/** Wirkung einer mündlichen Punktzahl im Vergleich zum Stand ohne mündliche Prüfung. */
export const EFFECT = Object.freeze({
  RESCUE: 'rescue', // erst damit bestanden
  UP: 'up', // bessere Note
  PLUS: 'plus', // mehr Punkte, gleiche Note
  SAME: 'same', // gleich viele Punkte
  MINUS: 'minus', // weniger Punkte, gleiche Note
  DOWN: 'down', // schlechtere Note
  FAIL: 'fail', // damit nicht mehr bestanden
});

const passed = (one, b2) => one !== null && one >= BLOCK_ONE_MIN && !!b2?.ok;

function outcome(one, b2) {
  const a = abiResult(one, b2.result);
  return { blockTwo: b2.result, total: a.total, tenths: a.tenths, grade: a.grade, passed: passed(one, b2) };
}

function effectOf(x, base) {
  if (base.passed && !x.passed) return EFFECT.FAIL;
  if (!base.passed && x.passed) return EFFECT.RESCUE;
  if (x.passed && x.tenths < base.tenths) return EFFECT.UP;
  if (x.passed && x.tenths > base.tenths) return EFFECT.DOWN;
  if (x.total > base.total) return EFFECT.PLUS;
  if (x.total < base.total) return EFFECT.MINUS;
  return EFFECT.SAME;
}

const first = (options, fn) => options.find(fn)?.oral ?? null;

/**
 * Block II, Gesamt und Note für jede mündliche Punktzahl 0–15 in einem Fach.
 * @param {object} r  Ergebnis von evaluate(state)
 * @param {object} row  Zeile aus r.exams.rows (PF 1–3)
 */
export function oralOptions(r, row) {
  const { rows, bll } = r.exams;
  const base = baseline(r);
  const options = [];
  for (let oral = 0; oral <= 15; oral++) {
    const b2 = computeBlockTwo({
      exams: rows.map((x) => ({
        no: x.no, subjectId: x.subjectId, written: x.written, oral: x.subjectId === row.subjectId ? oral : x.oral,
      })),
      bll: bll ? { points: bll.points } : null,
    });
    const x = outcome(r.blockOne.result, b2);
    const value = b2.rows.find((y) => y.subjectId === row.subjectId).value;
    options.push({ oral, value, ...x, gain: x.total - base.total, effect: effectOf(x, base) });
  }
  return options;
}

/** Stand ohne (weitere) mündliche Prüfung. */
function baseline(r) {
  return outcome(r.blockOne.result, r.blockTwo);
}

/**
 * Schwellen eines Fachs aus den 16 Möglichkeiten. Mehr mündliche Punkte senken nie das Ergebnis, daher ist
 * jeweils die erste Punktzahl, ab der etwas gilt, die Grenze.
 *   betterFrom: ab hier mehr Gesamtpunkte (null: geht nicht besser)
 *   worseBelow: darunter weniger Gesamtpunkte (null: nie schlechter)
 *   grades: [{ from, tenths, grade }] je bessere Note die kleinste Punktzahl dafür, aufsteigend
 *   downBelow: { below, tenths, grade } darunter schlechtere Note (grade = Note knapp darunter), sonst null
 *   passFrom: nicht bestanden, ab hier bestanden (null: auch mit 15 nicht, oder schon bestanden)
 *   failBelow: bestanden, darunter nicht mehr (null: nie)
 */
export function thresholds(options, base) {
  const betterFrom = first(options, (x) => x.total > base.total);
  const notWorse = first(options, (x) => x.total >= base.total);
  const worseBelow = notWorse === null ? 16 : notWorse > 0 ? notWorse : null;

  const grades = [];
  if (base.passed) {
    for (const x of options) {
      const best = grades.length ? grades[grades.length - 1].tenths : base.tenths;
      if (x.passed && x.tenths < best) grades.push({ from: x.oral, tenths: x.tenths, grade: x.grade });
    }
  }
  let downBelow = null;
  if (base.passed) {
    const ok = first(options, (x) => x.passed && x.tenths <= base.tenths);
    if (ok !== null && ok > 0) {
      const below = options[ok - 1];
      downBelow = { below: ok, tenths: below.tenths, grade: below.grade, passed: below.passed };
    } else if (ok === null) {
      downBelow = { below: 16, tenths: options[15].tenths, grade: options[15].grade, passed: options[15].passed };
    }
  }
  const passOk = first(options, (x) => x.passed);
  const passFrom = base.passed ? null : passOk;
  let failBelow = null;
  if (base.passed && passOk !== 0) failBelow = passOk ?? 16;
  return { betterFrom, worseBelow, grades, downBelow, passFrom, failBelow };
}

const subjectMean = (courses) => {
  const xs = (courses ?? []).filter((p) => p !== null);
  return xs.length ? roundHalfUp(xs.reduce((a, p) => a + p, 0), xs.length) : null;
};

/**
 * Alles für die Karte.
 * @returns {null | { base, factor, subjects, waiting, taken }}
 *   subjects: Fächer mit schriftlichem Ergebnis und ohne mündliches, je mit options (16) und Schwellen;
 *   waiting: PF 1–3 ohne schriftliches Ergebnis (noch geschätzt); taken: PF 1–3 mit eingetragener mündlicher.
 *   null, wenn sich kein Abischnitt rechnen lässt.
 */
export function oralExamAdvice(r) {
  if (!r?.ready || r.blockOne?.result == null || !r.blockTwo || r.blockTwo.result == null || !r.abi) return null;
  const base = baseline(r);
  const courses = new Map(r.profile.subjects.map((s) => [s.id, s.courses]));
  const subjects = [];
  const waiting = [];
  const taken = [];
  for (const row of r.exams.rows) {
    if (row.no > 3) continue;
    if (row.oral !== null) { taken.push(row); continue; }
    if (row.estimated.written || row.written === null) { waiting.push(row); continue; }
    const options = oralOptions(r, row);
    const current = r.blockTwo.rows.find((y) => y.subjectId === row.subjectId).value;
    subjects.push({
      subjectId: row.subjectId, no: row.no, name: row.name, written: row.written, value: current,
      courseMean: subjectMean(courses.get(row.subjectId)),
      options, ...thresholds(options, base),
    });
  }
  return { base, factor: r.blockTwo.factor, subjects, waiting, taken };
}
