// Block II (Prüfungsbereich).
//
// exams: [{ no: 1..5, subjectId, written: null|0..15, oral: null|0..15 }]
//   PF 1–3 sind die Leistungsfächer (schriftlich, mündlich freiwillig),
//   PF 4 (und 5) werden mündlich geprüft.
// bll: null | { points }   Besondere Lernleistung, zählt wie ein 5. Prüfungsfach.

import { BLOCK_TWO_MIN, LOW_BELOW, roundHalfUp } from './rules.js';

const has = (p) => p !== null && p !== undefined;

/** Ergebnis eines Prüfungsfachs in der Wertung `factor` (5 bei vier, 4 bei fünf Fächern). */
export function examValue({ written, oral }, factor) {
  if (has(written) && has(oral)) return roundHalfUp((2 * written + oral) * factor, 3);
  if (has(written)) return written * factor;
  if (has(oral)) return oral * factor;
  return null;
}

export function computeBlockTwo({ exams, bll = null }) {
  const errors = [];
  const sorted = [...exams].sort((a, b) => a.no - b.no);
  for (const no of [1, 2, 3, 4]) {
    if (!sorted.some((e) => e.no === no)) errors.push(`Das ${no}. Prüfungsfach fehlt.`);
  }
  for (const e of sorted) {
    if (e.no <= 3 && has(e.written) === false && has(e.oral)) {
      errors.push(`${e.no}. Prüfungsfach: Die schriftliche Prüfung fehlt.`);
    }
    if (e.no >= 4 && has(e.written)) errors.push(`${e.no}. Prüfungsfach wird nur mündlich geprüft.`);
  }
  if (bll && sorted.some((e) => e.no === 5)) {
    errors.push('Eine Besondere Lernleistung ersetzt das 5. Prüfungsfach; beides geht nicht.');
  }
  if (errors.length) return { ok: false, complete: false, errors, rows: [], result: null };

  const count = sorted.length + (bll ? 1 : 0);
  const factor = count === 4 ? 5 : 4;
  const rows = sorted.map((e) => ({ ...e, value: examValue(e, factor) }));
  if (bll) rows.push({ no: 5, subjectId: null, bll: true, written: null, oral: null, value: bll.points * factor });

  const complete = rows.every((r) => r.value !== null);
  const result = complete ? rows.reduce((a, r) => a + r.value, 0) : null;

  const needPassed = count === 4 ? 2 : 3;
  const passed = rows.filter((r) => r.value !== null && r.value >= LOW_BELOW * factor).length;

  const problems = [];
  if (complete && result < BLOCK_TWO_MIN) problems.push(`Block II braucht mindestens ${BLOCK_TWO_MIN} Punkte.`);
  if (complete && passed < needPassed) {
    problems.push(`In mindestens ${needPassed} Prüfungsfächern sind je ${LOW_BELOW * factor} Punkte (${factor}-fach) nötig.`);
  }

  return {
    ok: complete && problems.length === 0,
    complete,
    errors: problems,
    factor,
    rows,
    result,
    passedSubjects: passed,
    neededPassedSubjects: needPassed,
  };
}
