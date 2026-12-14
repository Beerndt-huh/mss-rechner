import { AREA } from '../src/core/rules.js';

const subject = (id, area, level, courses, extra = {}) => ({ id, name: id, area, level, examNo: null, courses, ...extra });

/** Beispiel 1 aus der MSS-Broschüre (Stand Februar 2025), Block I = 402 -> 365. */
export function brochureExample() {
  return {
    subjects: [
      subject('Englisch', AREA.LANGUAGE, 'LF', [8, 6, 10, 10], { examNo: 1 }),
      subject('Deutsch', AREA.GERMAN, 'LF', [11, 8, 10, 9], { examNo: 2 }),
      subject('Geschichte', AREA.SOCIAL, 'LF', [10, 6, 7, 7], { examNo: 3 }),
      subject('Biologie', AREA.SCIENCE, 'GF', [5, 8, 6, 11], { examNo: 4 }),
      subject('Musik', AREA.ARTS, 'GF', [6, 7, 6, 6]),
      subject('Mathematik', AREA.MATH, 'GF', [8, 11, 7, 7]),
      subject('Religion', AREA.RELIGION, 'GF', [12, 10, 10, 8]),
      subject('Sport', AREA.SPORT, 'GF', [13, 10, 12, 13]),
      subject('Informatik', AREA.CS, 'GF', [3, 6, 5, 3]),
      subject('Latein', AREA.LANGUAGE, 'GF', [10, 8, 9, 11]),
      subject('SkEk', AREA.SOCIAL, 'GF', [5, 5, 5, 8]),
    ],
    facharbeit: { subjectId: 'Deutsch', points: 13 },
  };
}

export { subject };
