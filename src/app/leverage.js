// „Wo lohnt sich Lernen?“: Was bringt ein Punkt mehr in einer noch offenen Note?
//
// Offen sind belegte Kurse ohne Zeugnispunkte (geschätzt) und Prüfungen ohne Ergebnis (geschätzt).
// Für jede offene Stelle rechnet die App mit dem echten Rechenweg neu: Block I mit neuer Kurswahl und
// Verdopplung der Leistungsfächer, Block II mit Wertung und Rundung, dann Gesamtpunkte und Note.
// Jede Stelle wird einzeln betrachtet; alle anderen Werte (auch die übrigen Schätzungen) bleiben, wie
// sie sind. Nichts davon wird gespeichert.

import { computeBlockOne, computeBlockTwo, abiResult, STATUS } from '../core/index.js';
import { SEMESTERS, BLOCK_ONE_MIN, LEVEL } from '../core/rules.js';

export const KIND = Object.freeze({ COURSE: 'course', WRITTEN: 'written', ORAL: 'oral', BLL: 'bll' });
export const MAX_PLUS = 3;

/** Alle offenen Stellen in einem Ergebnis von evaluate(state), mit ihrem geschätzten Wert. */
export function openItems(r) {
  const items = [];
  const doubled = new Set(r.blockOne.doubled ?? []);
  for (const s of r.profile.subjects) {
    s.courses.forEach((value, i) => {
      if (value === null || !r.estimated.has(`${s.id}:${i}`)) return;
      items.push({
        key: `${s.id}:${i}`, kind: KIND.COURSE, subjectId: s.id, semester: i, value,
        label: `${s.name} ${SEMESTERS[i]}`,
        counted: (r.blockOne.selection?.[s.id]?.[i] ?? STATUS.OUT) !== STATUS.OUT,
        doubled: doubled.has(s.id),
        lf: s.level === LEVEL.LF,
      });
    });
  }
  for (const row of r.exams.rows) {
    for (const kind of [KIND.WRITTEN, KIND.ORAL]) {
      if (!row.estimated[kind] || row[kind] === null) continue;
      items.push({
        key: `${row.subjectId}:${kind}`, kind, subjectId: row.subjectId, no: row.no, value: row[kind],
        label: `${row.name} ${kind === KIND.WRITTEN ? 'schriftl.' : 'mündl.'} Prüfung`,
      });
    }
  }
  const bll = r.exams.bll;
  if (bll?.estimated && bll.points !== null) {
    items.push({ key: 'bll', kind: KIND.BLL, value: bll.points, label: `Besondere Lernleistung${bll.name ? ` (${bll.name})` : ''}` });
  }
  return items;
}

const passed = (one, two) => one !== null && one >= BLOCK_ONE_MIN && !!two?.ok;

/** Stand ohne Änderung, in derselben Form wie whatIf. */
export function baseline(r) {
  return outcome(r.blockOne.result, r.blockTwo);
}

function outcome(one, b2) {
  const two = b2?.result ?? null;
  if (one === null || two === null) return null;
  const a = abiResult(one, two);
  return { blockOne: one, blockTwo: two, total: a.total, tenths: a.tenths, grade: a.grade, passed: passed(one, b2) };
}

/**
 * Ergebnis, wenn die offene Stelle `item` `plus` Punkte mehr hätte (höchstens 15).
 * @returns {{ value, blockOne, blockTwo, total, tenths, grade, passed } | null}
 */
export function whatIf(r, item, plus) {
  const value = Math.min(15, item.value + plus);
  if (item.kind === KIND.COURSE) {
    const profile = {
      ...r.profile,
      subjects: r.profile.subjects.map((s) => (s.id !== item.subjectId ? s
        : { ...s, courses: s.courses.map((p, i) => (i === item.semester ? value : p)) })),
    };
    const out = outcome(computeBlockOne(profile).result, r.blockTwo);
    return out && { value, ...out };
  }
  const { rows, bll } = r.exams;
  const b2 = computeBlockTwo({
    exams: rows.map((x) => ({
      no: x.no, subjectId: x.subjectId,
      written: item.kind === KIND.WRITTEN && x.subjectId === item.subjectId ? value : x.written,
      oral: item.kind === KIND.ORAL && x.subjectId === item.subjectId ? value : x.oral,
    })),
    bll: bll ? { points: item.kind === KIND.BLL ? value : bll.points } : null,
  });
  const out = outcome(r.blockOne.result, b2);
  return out && { value, ...out };
}

/**
 * Rangliste der offenen Stellen nach ihrer Wirkung auf die Gesamtpunkte.
 *
 * Je Stelle wird mit +1 und mit +3 Punkten (höchstens 15) neu gerechnet. Sortiert wird nach dem Gewinn
 * bei +3, weil +1 wegen der Rundung in Block I (· 40/44) mal 0 und mal 1 Punkt bringt; bei Gleichstand
 * entscheidet +1, dann die Reihenfolge der Fächer.
 *
 * @returns {{ base, items: object[], idle: object[], maxed: object[] } | null}
 *   items: Stellen, die etwas bringen; idle: bringen auch mit +3 nichts (ohne plusOne/plusMax);
 *   maxed: stehen schon auf 15.
 *   Jede Stelle hat `plusOne`/`plusMax` (= whatIf-Ergebnis mit gain = Punkte mehr als jetzt) und
 *   `better`: das Ergebnis mit dem kleinsten Plus (1–3), mit dem die Note besser wird oder das Abi
 *   bestanden ist, sonst null.
 */
export function leverage(r) {
  if (!r?.ready || r.blockOne?.result == null || !r.blockTwo || !r.abi) return null;
  const base = baseline(r);
  if (!base) return null;
  const items = [];
  const idle = [];
  const maxed = [];
  openItems(r).forEach((item, order) => {
    const room = Math.min(MAX_PLUS, 15 - item.value);
    if (room <= 0) { maxed.push(item); return; }
    const run = (plus) => {
      const x = whatIf(r, item, plus);
      return x && { plus, ...x, gain: x.total - base.total };
    };
    // Mehr Punkte senken nie das Ergebnis: Bringt das größte Plus nichts, bringt auch +1 nichts.
    const plusMax = run(room);
    if (!plusMax) return;
    if (plusMax.gain <= 0 && !improves(plusMax, base)) { idle.push({ ...item, order, room }); return; }
    const plusOne = room === 1 ? plusMax : run(1);
    if (!plusOne) return;
    const entry = { ...item, order, room, plusOne, plusMax, better: null };
    if (improves(plusOne, base)) entry.better = plusOne;
    else if (improves(plusMax, base)) {
      const two = room === 3 ? run(2) : null;
      entry.better = improves(two, base) ? two : plusMax;
    }
    items.push(entry);
  });
  items.sort((a, b) => (b.plusMax.gain - a.plusMax.gain) || (b.plusOne.gain - a.plusOne.gain) || (a.order - b.order));
  return { base, items, idle, maxed };
}

/** Bessere Note oder erst damit bestanden. */
function improves(x, base) {
  if (!x) return false;
  if (x.passed && !base.passed) return true;
  return x.passed && base.tenths !== null && x.tenths !== null && x.tenths < base.tenths;
}

/** Merkt sich das letzte Ergebnis, damit Neuzeichnen ohne Änderung nicht neu rechnet. */
let memo = { key: null, value: null };
export function cachedLeverage(r) {
  if (!r?.ready) return null;
  const key = JSON.stringify([r.profile, [...r.estimated], r.exams]);
  if (memo.key !== key) memo = { key, value: leverage(r) };
  return memo.value;
}
