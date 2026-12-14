// Schätzung der Halbjahrespunkte aus Einzelnoten (G9, Qualifikationsphase).
// Kursarbeiten : andere Leistungsnachweise
//   Leistungsfach und neu einsetzende Fremdsprache: 1 : 1
//   Grundfach: 1 : 2
// Die Lehrkraft setzt die Zeugnisnote fest; das hier ist nur eine Schätzung.

import { LEVEL, roundHalfUp } from './rules.js';

const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;

/**
 * @param {{level: string, newLanguage?: boolean, exams: number[], others: number[]}} input
 * @returns {{value: number, points: number, weights: [number, number]}|null}
 */
export function estimateSemester({ level, newLanguage = false, exams = [], others = [] }) {
  const weights = level === LEVEL.LF || newLanguage ? [1, 1] : [1, 2];
  if (!exams.length && !others.length) return null;
  let value;
  if (!exams.length) value = mean(others);
  else if (!others.length) value = mean(exams);
  else value = (weights[0] * mean(exams) + weights[1] * mean(others)) / (weights[0] + weights[1]);
  // Auf ganze Punkte halb aufrunden (mit Toleranz gegen Rundungsfehler bei Kommazahlen).
  const points = roundHalfUp(Math.round(value * 1e6), 1e6);
  return { value, points, weights };
}
