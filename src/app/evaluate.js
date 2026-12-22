// Rechnet alles, was die Ergebnis-Ansicht braucht (ohne DOM, testbar).

import { computeBlockOne, computeBlockTwo, semesterAverages, abiResult, minTotalFor } from '../core/index.js';
import { AREA, LEVEL, roundHalfUp, BLOCK_ONE_MIN, BLOCK_TWO_MIN, MAX_LOW_COURSES, LOW_BELOW } from '../core/rules.js';
import { setupProblems, toCoreProfile, examNumbers } from './state.js';

/** Checkliste der Pflichtfächer für Block I. */
export function checklist(state) {
  const count = (area) => state.subjects.filter((s) => s.area === area).length;
  return [
    { text: 'Deutsch', done: count(AREA.GERMAN) > 0 },
    { text: 'Mathematik', done: count(AREA.MATH) > 0 },
    { text: 'eine Fremdsprache', done: count(AREA.LANGUAGE) > 0 },
    { text: 'eine Naturwissenschaft', done: count(AREA.SCIENCE) > 0 },
    { text: 'ein gesellschaftswissenschaftliches Fach', done: count(AREA.SOCIAL) > 0 },
    { text: 'Bildende Kunst, Musik oder Darstellendes Spiel', done: count(AREA.ARTS) > 0 },
    { text: 'eine 2. Fremdsprache, eine 2. Naturwissenschaft oder Informatik',
      done: count(AREA.LANGUAGE) > 1 || count(AREA.SCIENCE) > 1 || count(AREA.CS) > 0 },
    { text: '3 Leistungsfächer', done: state.subjects.filter((s) => s.level === LEVEL.LF).length === 3 },
    { text: 'das 4. Prüfungsfach (mündlich)', done: state.subjects.some((s) => s.level === LEVEL.GF && s.exam === 4) },
  ];
}

export function evaluate(state) {
  const problems = setupProblems(state);
  const { profile, estimated, hasPoints } = toCoreProfile(state);
  const missing = checklist(state).filter((c) => !c.done && !c.text.startsWith('das 4.') && !c.text.startsWith('3 '));
  if (missing.length) problems.push(`Es fehlt noch: ${missing.map((m) => m.text).join(', ')}.`);
  if (!hasPoints) problems.push('Trag in „Noten“ deine ersten Punkte ein.');
  if (problems.length) return { ready: false, problems };

  const blockOne = computeBlockOne(profile);
  const onlyCounted = state.settings.onlyCounted && blockOne.result !== null;
  const semesters = semesterAverages(
    state.subjects.map((s) => ({ id: s.id, courses: s.points.map((p, i) => (s.taken[i] ? p : null)) })),
    { onlyCounted, selection: blockOne.selection },
  );
  // Dieselben Kurse samt Schätzungen, für den Notenverlauf.
  const projected = semesterAverages(profile.subjects, { onlyCounted, selection: blockOne.selection });
  const exams = examRows(state, profile);
  const blockTwo = exams.missingFourth ? null : computeBlockTwo({
    exams: exams.rows.map((r) => ({ no: r.no, subjectId: r.subjectId, written: r.written, oral: r.oral })),
    bll: exams.bll ? { points: exams.bll.points } : null,
  });
  const abi = blockOne.result !== null && blockTwo?.result != null
    ? { ...abiResult(blockOne.result, blockTwo.result), ...gradeRange(blockOne.result + blockTwo.result) }
    : null;
  const prognosis = estimated.size > 0 || exams.anyEstimated;
  return {
    ready: true, problems: [], profile, estimated, blockOne, semesters, projected, onlyCounted,
    exams, blockTwo, abi, prognosis, checks: passChecks(blockOne, blockTwo),
  };
}

const subjectMean = (courses) => {
  const xs = courses.filter((p) => p !== null);
  return xs.length ? roundHalfUp(xs.reduce((a, p) => a + p, 0), xs.length) : null;
};

/**
 * Prüfungsfächer mit ihren Ergebnissen. Fehlende Pflichtergebnisse (schriftlich in PF 1–3, mündlich in
 * PF 4/5) werden mit dem Schnitt der Kurse des Fachs geschätzt; die freiwillige mündliche Prüfung in
 * PF 1–3 zählt nur, wenn sie eingetragen ist.
 */
export function examRows(state, profile) {
  const numbers = examNumbers(state);
  const courses = new Map(profile.subjects.map((s) => [s.id, s.courses]));
  const rows = [];
  let anyEstimated = false;
  for (const s of state.subjects) {
    const no = numbers.get(s.id);
    if (!no) continue;
    const entered = state.exams[s.id] ?? { written: null, oral: null };
    const guess = subjectMean(courses.get(s.id) ?? []);
    const row = { no, subjectId: s.id, name: s.name, written: null, oral: null, estimated: { written: false, oral: false } };
    if (no <= 3) {
      row.written = entered.written ?? guess;
      row.estimated.written = entered.written === null;
      row.oral = entered.oral;
    } else {
      row.oral = entered.oral ?? guess;
      row.estimated.oral = entered.oral === null;
    }
    anyEstimated ||= row.estimated.written || row.estimated.oral;
    rows.push(row);
  }
  rows.sort((a, b) => a.no - b.no);
  let bll = null;
  if (state.bll) {
    const s = state.subjects.find((x) => x.id === state.bll.subjectId);
    const guess = subjectMean(courses.get(state.bll.subjectId) ?? []);
    bll = { name: s?.name ?? '', points: state.bll.points ?? guess, estimated: state.bll.points === null };
    anyEstimated ||= bll.estimated;
  }
  return { rows, bll, anyEstimated, missingFourth: !rows.some((r) => r.no === 4) };
}

/** Punktbereich der erreichten Note laut Tabelle, z. B. 517–534 für 2,7. */
function gradeRange(total) {
  const r = abiResult(0, total);
  if (r.tenths === null) return { rangeFrom: null, rangeTo: null };
  const to = r.tenths === 10 ? 900 : minTotalFor(r.tenths - 1) - 1;
  return { rangeFrom: minTotalFor(r.tenths), rangeTo: to };
}

/** Bedingungen fürs Bestehen, jeweils mit erfüllt / nicht erfüllt / noch offen (null). */
function passChecks(b1, b2) {
  const checks = [];
  checks.push({ text: `Block I: mindestens ${BLOCK_ONE_MIN} Punkte`, ok: b1.result === null ? false : b1.result >= BLOCK_ONE_MIN });
  checks.push({ text: `Block I: höchstens ${MAX_LOW_COURSES} Unterkurse`, ok: b1.result !== null });
  if (b2) {
    checks.push({ text: `Block II: mindestens ${BLOCK_TWO_MIN} Punkte`, ok: b2.result === null ? null : b2.result >= BLOCK_TWO_MIN });
    checks.push({
      text: `Block II: in ${b2.neededPassedSubjects} Prüfungsfächern je ${LOW_BELOW} Punkte`,
      ok: b2.result === null ? null : b2.passedSubjects >= b2.neededPassedSubjects,
    });
  }
  return checks;
}
