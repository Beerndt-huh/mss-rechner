// Schätzung der Halbjahrespunkte aus Einzelnoten (G9, Qualifikationsphase).
// Kursarbeiten : andere Leistungsnachweise
//   Leistungsfach und neu einsetzende Fremdsprache: 1 : 1
//   Grundfach: 1 : 2
// Jede Einzelnote kann ein eigenes Gewicht haben (z. B. 0,5); es gilt innerhalb ihrer Liste bzw. ihres Teils.
// Die anderen Leistungen lassen sich in Teile (mündlich, HÜ, …) mit eigenen Gewichten unterteilen.
// Die Lehrkraft setzt die Zeugnisnote fest; das hier ist nur eine Schätzung.

import { LEVEL, roundHalfUp } from './rules.js';

const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
const weight = (ws, k) => (Number.isFinite(ws?.[k]) && ws[k] > 0 ? ws[k] : 1);
/** Gewichteter Schnitt; ohne Gewichte der einfache. */
export function weightedMean(xs, ws = []) {
  let sum = 0;
  let total = 0;
  xs.forEach((x, k) => { const w = weight(ws, k); sum += w * x; total += w; });
  return sum / total;
}

/**
 * Schnitt der anderen Leistungen. Ohne Gewichte zählt jede Note gleich. Haben alle Teile mit Noten ein
 * Gewicht, zählt jeder Teil mit seinem Schnitt nach Gewicht; Teile ohne Noten fallen heraus, die übrigen
 * Gewichte gelten im Verhältnis. Fehlt für einen Teil mit Noten das Gewicht, zählt jede Note gleich.
 * @param {number[]} others Punkte
 * @param {string[]} kinds  Teil je Note, gleich lang wie others
 * @param {Object<string, number>} weights Gewicht je Teil (0 = zählt nicht)
 * @param {number[]} gradeWeights Gewicht je Note (fehlt: 1)
 * @returns {{value: number, weighted: boolean, missing: string[], groups: Map<string, {points: number[], mean: number}>}|null}
 */
export function othersAverage(others, kinds = [], weights = {}, gradeWeights = []) {
  if (!others.length) return null;
  const groups = new Map();
  others.forEach((p, k) => {
    const kind = kinds[k] ?? '';
    if (!groups.has(kind)) groups.set(kind, { points: [], weights: [] });
    groups.get(kind).points.push(p);
    groups.get(kind).weights.push(weight(gradeWeights, k));
  });
  for (const g of groups.values()) g.mean = weightedMean(g.points, g.weights);
  const has = (kind) => Number.isFinite(weights[kind]);
  const used = [...groups.keys()];
  const missing = used.filter((kind) => !has(kind));
  const total = used.reduce((a, kind) => a + (weights[kind] ?? 0), 0);
  const anyWeight = Object.values(weights).some(Number.isFinite);
  if (!anyWeight || missing.length || total <= 0) {
    return { value: weightedMean(others, gradeWeights), weighted: false, missing: anyWeight ? missing : [], groups };
  }
  const value = used.reduce((a, kind) => a + weights[kind] * groups.get(kind).mean, 0) / total;
  return { value, weighted: true, missing: [], groups };
}

/**
 * @param {{level: string, newLanguage?: boolean, exams: number[], others: number[], othersValue?: number}} input
 *   othersValue: Schnitt der anderen Leistungen, falls er nicht einfach der Mittelwert ist (othersAverage)
 * @returns {{value: number, points: number, weights: [number, number]}|null}
 */
export function estimateSemester({ level, newLanguage = false, exams = [], others = [], othersValue = null, examWeights = [] }) {
  const weights = level === LEVEL.LF || newLanguage ? [1, 1] : [1, 2];
  if (!exams.length && !others.length) return null;
  const rest = others.length ? othersValue ?? mean(others) : null;
  const written = exams.length ? weightedMean(exams, examWeights) : null;
  let value;
  if (written === null) value = rest;
  else if (rest === null) value = written;
  else value = (weights[0] * written + weights[1] * rest) / (weights[0] + weights[1]);
  // Auf ganze Punkte halb aufrunden (mit Toleranz gegen Rundungsfehler bei Kommazahlen).
  const points = roundHalfUp(Math.round(value * 1e6), 1e6);
  return { value, points, weights };
}
