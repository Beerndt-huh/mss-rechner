// Rechnet alles, was die Ergebnis-Ansicht braucht (ohne DOM, testbar).

import { computeBlockOne, semesterAverages } from '../core/index.js';
import { AREA, LEVEL } from '../core/rules.js';
import { setupProblems, toCoreProfile } from './state.js';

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
  return { ready: true, problems: [], profile, estimated, blockOne, semesters, onlyCounted };
}
