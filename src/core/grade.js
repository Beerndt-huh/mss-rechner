// Umrechnung von Punkten in Noten.

import { TOTAL_MIN } from './rules.js';

/** Abiturdurchschnittsnote in Zehnteln (10 = 1,0 … 40 = 4,0) oder null unter 300 Punkten. */
export function abiGradeTenths(total) {
  if (total < TOTAL_MIN) return null;
  return Math.max(10, Math.min(40, Math.floor((1020 - total) / 18)));
}

/** Kleinste Gesamtpunktzahl für eine Note in Zehnteln. */
export function minTotalFor(tenths) {
  if (tenths >= 40) return TOTAL_MIN;
  return 1003 - 18 * tenths;
}

export function formatGrade(tenths) {
  return tenths === null ? '–' : (tenths / 10).toFixed(1).replace('.', ',');
}

/** Gesamtergebnis aus Block I und Block II, mit Abstand zur nächstbesseren Note. */
export function abiResult(blockOne, blockTwo) {
  const total = blockOne + blockTwo;
  const tenths = abiGradeTenths(total);
  const next = tenths !== null && tenths > 10 ? minTotalFor(tenths - 1) - total : null;
  return { total, tenths, grade: formatGrade(tenths), pointsToNextGrade: next };
}

/** Notenwert einer Punktzahl oder eines Punkteschnitts (15 -> 0,67; 14 -> 1,0; 5 -> 4,0). */
export function pointsToGrade(points) {
  return (17 - points) / 3;
}
