// Schätzung der Halbjahrespunkte aus Einzelnoten (G9, Qualifikationsphase).
// Kursarbeiten : andere Leistungsnachweise
//   Leistungsfach und neu einsetzende Fremdsprache: 1 : 1
//   Grundfach: 1 : 2
// Die anderen Leistungen lassen sich in Teile (mündlich, HÜ, …) mit eigenen Gewichten unterteilen.
// Die Lehrkraft setzt die Zeugnisnote fest; das hier ist nur eine Schätzung.

import { LEVEL, roundHalfUp } from './rules.js';

const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;

/**
 * Schnitt der anderen Leistungen. Ohne Gewichte zählt jede Note gleich. Haben alle Teile mit Noten ein
 * Gewicht, zählt jeder Teil mit seinem Schnitt nach Gewicht; Teile ohne Noten fallen heraus, die übrigen
 * Gewichte gelten im Verhältnis. Fehlt für einen Teil mit Noten das Gewicht, zählt jede Note gleich.
 * @param {number[]} others Punkte
 * @param {string[]} kinds  Teil je Note, gleich lang wie others
 * @param {Object<string, number>} weights Gewicht je Teil (0 = zählt nicht)
 * @returns {{value: number, weighted: boolean, missing: string[], groups: Map<string, number[]>}|null}
 */
export function othersAverage(others, kinds = [], weights = {}) {
  if (!others.length) return null;
  const groups = new Map();
  others.forEach((p, k) => {
    const kind = kinds[k] ?? '';
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push(p);
  });
  const has = (kind) => Number.isFinite(weights[kind]);
  const used = [...groups.keys()];
  const missing = used.filter((kind) => !has(kind));
  const total = used.reduce((a, kind) => a + (weights[kind] ?? 0), 0);
  const anyWeight = Object.values(weights).some(Number.isFinite);
  if (!anyWeight || missing.length || total <= 0) {
    return { value: mean(others), weighted: false, missing: anyWeight ? missing : [], groups };
  }
  const value = used.reduce((a, kind) => a + weights[kind] * mean(groups.get(kind)), 0) / total;
  return { value, weighted: true, missing: [], groups };
}

/**
 * @param {{level: string, newLanguage?: boolean, exams: number[], others: number[], othersValue?: number}} input
 *   othersValue: Schnitt der anderen Leistungen, falls er nicht einfach der Mittelwert ist (othersAverage)
 * @returns {{value: number, points: number, weights: [number, number]}|null}
 */
export function estimateSemester({ level, newLanguage = false, exams = [], others = [], othersValue = null }) {
  const weights = level === LEVEL.LF || newLanguage ? [1, 1] : [1, 2];
  if (!exams.length && !others.length) return null;
  const rest = others.length ? othersValue ?? mean(others) : null;
  let value;
  if (!exams.length) value = rest;
  else if (rest === null) value = mean(exams);
  else value = (weights[0] * mean(exams) + weights[1] * rest) / (weights[0] + weights[1]);
  // Auf ganze Punkte halb aufrunden (mit Toleranz gegen Rundungsfehler bei Kommazahlen).
  const points = roundHalfUp(Math.round(value * 1e6), 1e6);
  return { value, points, weights };
}
