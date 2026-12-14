// Schnitt je Halbjahr der Qualifikationsphase.

import { SEMESTERS } from './rules.js';
import { STATUS } from './blockOne.js';
import { pointsToGrade } from './grade.js';

/**
 * @param {object[]} subjects   Fächer wie in blockOne.js
 * @param {object} [options]
 * @param {boolean} [options.onlyCounted]  nur eingebrachte Kurse (braucht `selection` aus Block I)
 * @param {object} [options.selection]     computeBlockOne(...).selection
 */
export function semesterAverages(subjects, { onlyCounted = false, selection = {} } = {}) {
  return SEMESTERS.map((label, i) => {
    const points = [];
    for (const s of subjects) {
      const p = s.courses[i];
      if (p === null || p === undefined) continue;
      if (onlyCounted) {
        const st = selection[s.id]?.[i];
        if (st !== STATUS.REQUIRED && st !== STATUS.CHOSEN) continue;
      }
      points.push(p);
    }
    const average = points.length ? points.reduce((a, p) => a + p, 0) / points.length : null;
    return {
      semester: label,
      courses: points.length,
      average,
      grade: average === null ? null : pointsToGrade(average),
    };
  });
}
