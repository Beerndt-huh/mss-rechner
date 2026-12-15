// Zielrechner: Wie viele Punkte braucht es in den noch offenen Prüfungen für eine Wunschnote?
// Block I gilt dabei als fest (mit den geschätzten Kursen, falls Punkte fehlen).

import { computeBlockTwo } from '../core/blockTwo.js';
import { minTotalFor } from '../core/grade.js';

/**
 * @param {object} r  Ergebnis von evaluate(state), mit Block I und Prüfungen
 * @param {number} tenths  Wunschnote in Zehnteln (10 = 1,0 … 40 = 4,0)
 * @returns {{ needTotal, needTwo, open, points: number|null, reached?: boolean }}
 *   points = kleinster gleicher Punktwert in allen offenen Prüfungen, der reicht (null: unerreichbar)
 */
export function targetNeeds(r, tenths) {
  const needTotal = minTotalFor(tenths);
  const needTwo = needTotal - r.blockOne.result;
  const { rows, bll } = r.exams;
  const open = rows.reduce((n, x) => n + (x.estimated.written ? 1 : 0) + (x.estimated.oral ? 1 : 0), 0)
    + (bll?.estimated ? 1 : 0);

  const blockTwoWith = (p) => computeBlockTwo({
    exams: rows.map((x) => ({
      no: x.no, subjectId: x.subjectId,
      written: x.estimated.written ? p : x.written,
      oral: x.estimated.oral ? p : x.oral,
    })),
    bll: bll ? { points: bll.estimated ? p : bll.points } : null,
  });
  const enough = (b) => b.ok && b.result >= needTwo;

  if (open === 0) {
    const b = blockTwoWith(0);
    return { needTotal, needTwo, open, points: enough(b) ? 0 : null, reached: enough(b) };
  }
  for (let p = 0; p <= 15; p++) {
    if (enough(blockTwoWith(p))) return { needTotal, needTwo, open, points: p };
  }
  return { needTotal, needTwo, open, points: null };
}
