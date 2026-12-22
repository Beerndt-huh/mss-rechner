// „Was brauche ich?“: Welche Punktzahl braucht die nächste Einzelnote, damit die geschätzten
// Halbjahrespunkte ein Ziel erreichen?
//
// Die nächste Note zählt einfach (Gewicht 1×) und kommt zu den Kursarbeiten oder zu einem Teil der anderen
// Leistungen. Gerechnet wird mit genau derselben Schätzung wie sonst (othersAverage, estimateSemester,
// halb aufgerundet auf ganze Punkte): Für jede mögliche Note 0–15 wird die Schätzung neu gebildet und die
// kleinste genommen, die das Ziel erreicht. Die Schätzung steigt mit der Note, daher ist das die Grenze.

import { estimateSemester, othersAverage } from './singleGrades.js';

const listOf = (xs) => (Array.isArray(xs) ? xs : []);
// Gewichte passend zur Notenliste; fehlende bleiben undefined und zählen wie sonst als 1.
const weightsFor = (xs, ws) => xs.map((_, k) => ws?.[k]);

/**
 * Geschätzte Halbjahrespunkte, wenn noch eine Note mit `x` Punkten (Gewicht 1×) dazukommt.
 * @param {{level: string, newLanguage?: boolean, exams?: number[], examWeights?: number[],
 *          others?: number[], kinds?: string[], gradeWeights?: number[], otherWeights?: Object<string, number>}} input
 * @param {{list: 'exams'|'others', kind?: string}} next
 * @param {number} x Punkte der nächsten Note
 * @returns {number} ganze Punkte
 */
export function estimateWith(input, next, x) {
  const exams = [...listOf(input.exams)];
  const examWeights = weightsFor(exams, input.examWeights);
  const others = [...listOf(input.others)];
  const kinds = others.map((_, k) => input.kinds?.[k] ?? '');
  const gradeWeights = weightsFor(others, input.gradeWeights);
  if (next.list === 'exams') { exams.push(x); examWeights.push(1); } else { others.push(x); kinds.push(next.kind ?? ''); gradeWeights.push(1); }
  const avg = othersAverage(others, kinds, input.otherWeights ?? {}, gradeWeights);
  return estimateSemester({
    level: input.level, newLanguage: input.newLanguage, exams, examWeights, others, othersValue: avg?.value,
  }).points;
}

/**
 * Kleinste Punktzahl der nächsten Note, mit der die Schätzung `target` erreicht.
 * @returns {{status: 'safe'|'need'|'unreachable', points: number|null, best: number}}
 *   safe: reicht auch mit 0 Punkten; need: ab `points`; unreachable: auch 15 reichen nicht.
 *   best: Schätzung mit 15 Punkten in der nächsten Note.
 */
export function neededGrade(input, next, target) {
  const best = estimateWith(input, next, 15);
  if (best < target) return { status: 'unreachable', points: null, best };
  let x = 0;
  while (x < 15 && estimateWith(input, next, x) < target) x++; // mit 15 reicht es (best >= target)
  return { status: x === 0 ? 'safe' : 'need', points: x, best };
}

/**
 * Was die nächste Note je Art bringen muss. Zählen die Teile der anderen Leistungen nach Gewicht
 * (alle Teile mit Noten haben ein Gewicht), gibt es eine Zeile je Teil mit Gewicht über 0; sonst zählt
 * jede andere Leistung gleich und es gibt eine Zeile für „andere Leistung“ (kind: null).
 * @param {object} input wie bei estimateWith
 * @param {number} target Zeugnispunkte 0–15
 * @param {{withExams?: boolean, parts?: string[]}} options parts: Teile in Anzeigereihenfolge
 * @returns {{list: 'exams'|'others', kind: string|null, status: string, points: number|null, best: number}[]}
 */
export function neededGrades(input, target, { withExams = true, parts = [] } = {}) {
  const rows = [];
  if (withExams) rows.push({ list: 'exams', kind: null, ...neededGrade(input, { list: 'exams' }, target) });
  const weights = input.otherWeights ?? {};
  const has = (kind) => Number.isFinite(weights[kind]);
  const used = new Set(listOf(input.others).map((_, k) => input.kinds?.[k] ?? ''));
  const byPart = Object.values(weights).some(Number.isFinite) && [...used].every(has);
  const weighted = byPart ? parts.filter((kind) => weights[kind] > 0) : [];
  if (weighted.length) {
    for (const kind of weighted) rows.push({ list: 'others', kind, ...neededGrade(input, { list: 'others', kind }, target) });
  } else {
    // Jede Note zählt gleich; der Teil spielt keine Rolle. Ein Teil ohne Gewicht hält es dabei.
    const kind = [...used][0] ?? parts.find((p) => !has(p)) ?? '';
    rows.push({ list: 'others', kind: null, ...neededGrade(input, { list: 'others', kind }, target) });
  }
  return rows;
}
