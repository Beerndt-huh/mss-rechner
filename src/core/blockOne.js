// Block I (Qualifikationsbereich): wählt die 36 einzubringenden Kurse so, dass die Punktsumme
// unter allen Pflichtregeln am höchsten ist, und rechnet E I = P · 40/44.
//
// Ein Fach (subject):
//   { id, name, area: AREA.*, level: 'LF'|'GF',
//     examNo: null|1..5,            // Prüfungsfach
//     mandatoryHours: true,          // innerhalb der Pflichtstundenzahl belegt (Standard)
//     newLanguage: false,            // erst ab der Einführungsphase begonnene Pflichtfremdsprache
//     singleOnly: false,             // LF Sport, das nur einfach gewertet werden darf
//     courses: [q1, q2, q3, q4] }    // Punkte 0..15, null = nicht belegt
// Facharbeit: null | { subjectId, points }

import {
  AREA, LEVEL, LAST, COURSES_TO_COUNT, MAX_LOW_COURSES, LOW_BELOW, BLOCK_ONE_MIN, roundHalfUp,
} from './rules.js';

export const STATUS = Object.freeze({ REQUIRED: 'pflicht', CHOSEN: 'gewaehlt', OUT: 'nicht' });

const isTaken = (p) => p !== null && p !== undefined;

/**
 * @param {{subjects: object[], facharbeit?: {subjectId: string, points: number}|null}} profile
 */
export function computeBlockOne(profile) {
  const subjects = profile.subjects;
  const errors = [];

  const lfs = subjects.filter((s) => s.level === LEVEL.LF);
  if (lfs.length !== 3) errors.push(`Es müssen genau 3 Leistungsfächer angelegt sein (jetzt ${lfs.length}).`);
  const choices = requirementChoices(subjects, errors);
  if (errors.length) return failure(errors);

  let best = null;
  let lastError = null;
  for (const assignment of combinations(choices)) {
    const mins = minimumCounts(subjects, assignment);
    const attempt = optimise(subjects, mins, profile.facharbeit ?? null);
    if (attempt.error) { lastError ??= attempt.error; continue; }
    if (!best || attempt.sum > best.sum || (attempt.sum === best.sum && attempt.low < best.low)) {
      best = { ...attempt, mins };
    }
  }
  if (!best) return failure([lastError]);

  // Die zwei Leistungsfächer mit der höchsten Punktsumme zählen doppelt.
  const lfSums = lfs
    .map((s) => ({ id: s.id, sum: s.courses.reduce((a, p) => a + p, 0), singleOnly: !!s.singleOnly }))
    .sort((a, b) => (a.singleOnly - b.singleOnly) || (b.sum - a.sum));
  const doubled = lfSums.slice(0, 2).filter((x) => !x.singleOnly);
  const points = best.sum + doubled.reduce((a, x) => a + x.sum, 0);
  const result = roundHalfUp(points * 40, 44);

  const selection = {};
  for (const s of subjects) selection[s.id] = labels(s, best.masks[s.id], best.mins.get(s.id) ?? 0);

  const warnings = [];
  if (!subjects.some((s) => s.examNo === 4)) {
    warnings.push('Das 4. Prüfungsfach ist noch nicht gewählt. Seine 4 Kurse müssen später alle eingebracht werden.');
  }
  if (best.low === MAX_LOW_COURSES) warnings.push('Alle 7 erlaubten Unterkurse sind schon eingebracht.');
  if (result < BLOCK_ONE_MIN) warnings.push(`Block I liegt unter ${BLOCK_ONE_MIN} Punkten.`);

  return {
    ok: result >= BLOCK_ONE_MIN,
    errors: result >= BLOCK_ONE_MIN ? [] : [`Block I braucht mindestens ${BLOCK_ONE_MIN} Punkte.`],
    warnings,
    points,
    result,
    courseCount: COURSES_TO_COUNT,
    lowCount: best.low,
    doubled: doubled.map((x) => x.id),
    facharbeit: { used: best.facharbeitUsed, points: profile.facharbeit?.points ?? null },
    selection,
  };
}

function failure(errors) {
  return { ok: false, errors, warnings: [], points: null, result: null, selection: {} };
}

/** Welche Fächer eine Wahlpflicht erfüllen können (z. B. „vier Kurse in einer Naturwissenschaft“). */
function requirementChoices(subjects, errors) {
  const ids = (area) => subjects.filter((s) => s.area === area).map((s) => s.id);
  const need = (list, text) => { if (!list.length) errors.push(text); return list; };
  need(ids(AREA.GERMAN), 'Deutsch fehlt.');
  need(ids(AREA.MATH), 'Mathematik fehlt.');
  return {
    language: need(ids(AREA.LANGUAGE), 'Es fehlt eine Fremdsprache.'),
    science: need(ids(AREA.SCIENCE), 'Es fehlt eine Naturwissenschaft.'),
    social: need(ids(AREA.SOCIAL), 'Es fehlt ein gesellschaftswissenschaftliches Fach.'),
    arts: need(ids(AREA.ARTS), 'Es fehlt ein künstlerisches Fach (Bildende Kunst, Musik oder Darstellendes Spiel).'),
    second: [...ids(AREA.LANGUAGE), ...ids(AREA.SCIENCE), ...ids(AREA.CS)],
  };
}

function* combinations(c) {
  for (const language of c.language) for (const science of c.science) for (const social of c.social)
    for (const arts of c.arts) {
      const seconds = c.second.filter((id) => id !== language && id !== science);
      if (!seconds.length) continue;
      for (const second of seconds) yield { language, science, social, arts, second };
    }
}

/** Mindestzahl einzubringender Kurse je Fach für eine Zuordnung der Wahlpflichten. */
function minimumCounts(subjects, a) {
  const mins = new Map();
  const raise = (id, n) => mins.set(id, Math.max(mins.get(id) ?? 0, n));
  for (const s of subjects) {
    if (s.level === LEVEL.LF || s.examNo === 4 || s.examNo === 5) raise(s.id, 4);
    if (s.area === AREA.GERMAN || s.area === AREA.MATH) raise(s.id, 4);
    if (s.newLanguage) raise(s.id, 2);
  }
  raise(a.language, 4);
  raise(a.science, 4);
  raise(a.social, 4);
  raise(a.arts, 2);
  raise(a.second, 1);
  return mins;
}

/** Ein Pflicht-Grundfach: wird ein Kurs eingebracht, muss der aus 13 dabei sein. */
function lastSemesterRule(s) {
  return s.level === LEVEL.GF && s.mandatoryHours !== false && isTaken(s.courses[LAST]);
}

/** G9-Sonderfall: künstlerisches Fach nicht durchgehend belegt -> 12/1 und 12/2 sind einzubringen. */
function artsOnlyYear12(s) {
  return s.area === AREA.ARTS && s.level === LEVEL.GF && !isTaken(s.courses[0]);
}

function subjectOptions(s, min) {
  const options = [];
  for (let mask = 0; mask < 16; mask++) {
    let count = 0, sum = 0, low = 0, valid = true;
    for (let i = 0; i < 4; i++) {
      if (!(mask & (1 << i))) continue;
      const p = s.courses[i];
      if (!isTaken(p) || p === 0) { valid = false; break; }
      count++; sum += p; if (p < LOW_BELOW) low++;
    }
    if (!valid || count < min) continue;
    if (count > 0) {
      if (artsOnlyYear12(s)) {
        if (min > 0 && (mask & 0b0110) !== 0b0110) continue;
      } else if (lastSemesterRule(s) && !(mask & (1 << LAST))) continue;
    }
    options.push({ mask, count, sum, low });
  }
  return options;
}

function optimise(subjects, mins, facharbeit) {
  const groups = [];
  for (const s of subjects) {
    const min = mins.get(s.id) ?? 0;
    const options = subjectOptions(s, min);
    if (!options.length) return { error: explainImpossible(s, min) };
    groups.push({ id: s.id, options });
  }
  if (facharbeit && facharbeit.points > 0) {
    const p = facharbeit.points, low = p < LOW_BELOW ? 1 : 0;
    groups.push({ id: '#facharbeit', options: [
      { mask: 0, count: 0, sum: 0, low: 0 },
      { mask: 1, count: 1, sum: p, low },
      { mask: 2, count: 2, sum: 2 * p, low: 2 * low },
    ] });
  }

  // Rucksack über (Kursanzahl, Unterkurse) -> beste Summe.
  const W = MAX_LOW_COURSES + 1;
  const key = (c, u) => c * W + u;
  let dp = new Map([[key(0, 0), { sum: 0, picks: [] }]]);
  for (const g of groups) {
    const next = new Map();
    for (const [k, v] of dp) {
      const c = Math.floor(k / W), u = k % W;
      for (const o of g.options) {
        const c2 = c + o.count, u2 = u + o.low;
        if (c2 > COURSES_TO_COUNT || u2 > MAX_LOW_COURSES) continue;
        const k2 = key(c2, u2);
        const cur = next.get(k2);
        if (!cur || v.sum + o.sum > cur.sum) next.set(k2, { sum: v.sum + o.sum, picks: [...v.picks, o.mask] });
      }
    }
    dp = next;
  }

  let best = null, bestLow = 0;
  for (let u = 0; u <= MAX_LOW_COURSES; u++) {
    const v = dp.get(key(COURSES_TO_COUNT, u));
    if (v && (!best || v.sum > best.sum)) { best = v; bestLow = u; }
  }
  if (!best) return { error: explainShortfall(groups) };

  const masks = {};
  groups.forEach((g, i) => { masks[g.id] = best.picks[i]; });
  const fa = masks['#facharbeit'] ?? 0;
  return { sum: best.sum, low: bestLow, masks, facharbeitUsed: fa };
}

function explainImpossible(s, min) {
  const missing = s.courses.findIndex((p) => !isTaken(p));
  const zero = s.courses.findIndex((p) => p === 0);
  if (min === 4 && zero >= 0) return `${s.name}: Ein Pflichtkurs hat 0 Punkte. Damit ist Block I nicht erreichbar.`;
  if (min === 4 && missing >= 0) return `${s.name}: Für die Pflicht fehlen Kurse (alle 4 Halbjahre nötig).`;
  return `${s.name}: Die Pflichtkurse lassen sich nicht einbringen (0 Punkte oder nicht belegt).`;
}

function explainShortfall(groups) {
  const available = groups.reduce((a, g) => a + Math.max(...g.options.map((o) => o.count)), 0);
  if (available < COURSES_TO_COUNT) {
    return `Es gibt nur ${available} einbringbare Kurse, nötig sind ${COURSES_TO_COUNT}.`;
  }
  return `Die ${COURSES_TO_COUNT} Kurse lassen sich nur mit mehr als ${MAX_LOW_COURSES} Unterkursen (unter 5 Punkten) füllen.`;
}

/** Status je Kurs wie in der Broschüre: Pflicht, frei gewählt oder nicht eingebracht. */
function labels(s, mask, min) {
  const picked = [0, 1, 2, 3].filter((i) => mask & (1 << i));
  const required = new Set();
  if (min > 0) {
    if (artsOnlyYear12(s)) { required.add(1); required.add(2); }
    else if (lastSemesterRule(s) && picked.includes(LAST)) required.add(LAST);
    const rest = picked.filter((i) => !required.has(i)).sort((a, b) => s.courses[b] - s.courses[a] || b - a);
    for (const i of rest) { if (required.size >= min) break; required.add(i); }
  }
  return s.courses.map((p, i) => {
    if (!isTaken(p)) return null;
    if (!(mask & (1 << i))) return STATUS.OUT;
    return required.has(i) ? STATUS.REQUIRED : STATUS.CHOSEN;
  });
}
