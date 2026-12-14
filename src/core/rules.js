// Feste Werte der Mainzer Studienstufe (G9, ab Abitur 2027). Quellen: docs/REGELN.md

/** Aufgabenfeld bzw. Art eines Fachs; entscheidet über die Pflichtkurse in Block I. */
export const AREA = Object.freeze({
  GERMAN: 'deutsch',
  LANGUAGE: 'fremdsprache',
  MATH: 'mathematik',
  SCIENCE: 'naturwissenschaft',
  SOCIAL: 'gesellschaft',
  RELIGION: 'religion',
  ARTS: 'kunst',
  SPORT: 'sport',
  CS: 'informatik',
  OTHER: 'sonstiges',
});

export const LEVEL = Object.freeze({ LF: 'LF', GF: 'GF' });

/** G9: Q1 = 11/2, Q2 = 12/1, Q3 = 12/2, Q4 = 13. */
export const SEMESTERS = Object.freeze(['11/2', '12/1', '12/2', '13']);
export const LAST = 3;

export const COURSES_TO_COUNT = 36;
export const MAX_LOW_COURSES = 7;
export const LOW_BELOW = 5;
export const BLOCK_ONE_MIN = 200;
export const BLOCK_TWO_MIN = 100;
export const TOTAL_MIN = 300;

/** Halb aufrunden für nicht negative Brüche num/den. */
export function roundHalfUp(num, den) {
  return Math.floor((2 * num + den) / (2 * den));
}
