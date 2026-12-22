// Zustand der App: reine Funktionen ohne DOM und ohne Speicher, damit sie testbar sind.
//
// state = {
//   version: 1,
//   subjects: [{ id, name, area, level: 'LF'|'GF', exam: null|4|5,
//                outsideHours, newLanguage, singleOnly,
//                taken: [bool x4], points: [null|0..15 x4],          // Zeugnispunkte
//                details: [{ exams: [0..15], others: [0..15], kinds: [Teil je others],      // Einzelnoten
//                            examW: [Gewicht je Kursarbeit], otherW: [Gewicht je anderer Note] } x4],
//                otherParts: [{ id, name }],            // eigene Teile der anderen Leistungen
//                otherWeights: { [Teil]: 0..100 },     // Gewichte; fehlen sie, zählt jede Note gleich
//                topics: [{ id, name, status: 'open'|'started'|'done' }] }],  // Lernplan, siehe topics.js
//   facharbeit: null | { subjectId, points },
//   bll: null | { subjectId, points },
//   exams: { [subjectId]: { written, oral } },   // Block II, ab Phase 4
//   settings: { onlyCounted: false, target: null|10..40 },   // target: Wunschnote in Zehnteln
//   dates: { [Schlüssel]: { date, time, note, name? } },      // Prüfungstermine, siehe dates.js
// }

import { AREA, LEVEL } from '../core/rules.js';
import { estimateSemester, othersAverage } from '../core/singleGrades.js';
import { normalizeDates, todayIso, addDays } from './dates.js';
import { normalizeTopics } from './topics.js';

// Neue Felder hier? Dann auch DOC_VERSION in sync/engine.js erhöhen (zuletzt auf 5 für die Themen im Lernplan), sonst verwerfen ältere Apps sie beim Sync.
export const VERSION = 1;

export function emptyState() {
  return { version: VERSION, subjects: [], facharbeit: null, bll: null, exams: {}, settings: { onlyCounted: false, target: null }, dates: {} };
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function makeSubject({ name, area, level = LEVEL.GF }) {
  return {
    id: newId(), name, area, level, exam: null,
    outsideHours: false, newLanguage: false, singleOnly: false,
    taken: [true, true, true, true], points: [null, null, null, null],
    details: emptyDetails(), otherParts: [], otherWeights: {}, topics: [],
  };
}

export const emptyDetail = () => ({ exams: [], others: [], kinds: [], examW: [], otherW: [] });
export const emptyDetails = () => [0, 1, 2, 3].map(emptyDetail);

/** Gewicht einer Einzelnote: 0,1 bis 10, sonst 1. */
export const gradeWeight = (w) => (typeof w === 'number' && w >= 0.1 && w <= 10 ? Math.round(w * 100) / 100 : 1);
export const GRADE_WEIGHTS = [0.25, 0.5, 1, 1.5, 2, 3];
const MAX_SINGLE_GRADES = 30;
const MAX_OTHER_GRADES = 60;
const MAX_PARTS = 10;

/** Feste Teile der anderen Leistungen; dazu kommen eigene Teile je Fach. */
export const OTHER_PARTS = [
  { id: 'oral', name: 'mündlich' },
  { id: 'hue', name: 'HÜ' },
  { id: 'test', name: 'Test' },
  { id: 'talk', name: 'Referat' },
  { id: 'misc', name: 'Sonstiges' },
];
export const DEFAULT_PART = 'misc'; // für Noten ohne Teil, z. B. aus älteren Versionen
export const partsOf = (s) => [...OTHER_PARTS, ...s.otherParts];

const isPoint = (p) => Number.isInteger(p) && p >= 0 && p <= 15;
const pointList = (xs) => (Array.isArray(xs) ? xs.filter(isPoint).slice(0, MAX_SINGLE_GRADES) : []);
function otherSetup(x) {
  const otherParts = [];
  const ids = new Set(OTHER_PARTS.map((p) => p.id));
  for (const p of Array.isArray(x.otherParts) ? x.otherParts : []) {
    if (otherParts.length >= MAX_PARTS || typeof p?.id !== 'string' || typeof p.name !== 'string') continue;
    const name = p.name.trim().slice(0, 30);
    if (!name || ids.has(p.id)) continue;
    ids.add(p.id);
    otherParts.push({ id: p.id, name });
  }
  const otherWeights = {};
  for (const [id, w] of Object.entries(x.otherWeights ?? {})) {
    if (ids.has(id) && Number.isInteger(w) && w >= 0 && w <= 100) otherWeights[id] = w;
  }
  return { otherParts, otherWeights };
}

function details(d, known) {
  const out = emptyDetail();
  const at = (xs, k) => (Array.isArray(xs) ? xs[k] : undefined);
  (Array.isArray(d?.exams) ? d.exams : []).forEach((p, k) => {
    if (!isPoint(p) || out.exams.length >= MAX_SINGLE_GRADES) return;
    out.exams.push(p);
    out.examW.push(gradeWeight(at(d.examW, k)));
  });
  (Array.isArray(d?.others) ? d.others : []).forEach((p, k) => {
    if (!isPoint(p) || out.others.length >= MAX_OTHER_GRADES) return;
    out.others.push(p);
    const kind = at(d.kinds, k);
    out.kinds.push(known.has(kind) ? kind : DEFAULT_PART);
    out.otherW.push(gradeWeight(at(d.otherW, k)));
  });
  return out;
}

const four = (xs, fn, fallback) => [0, 1, 2, 3].map((i) => (Array.isArray(xs) ? fn(xs[i]) : fallback));

/** Liest gespeicherte Daten tolerant ein; Unbekanntes oder Kaputtes wird verworfen. */
export function normalize(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  const areas = new Set(Object.values(AREA));
  for (const x of Array.isArray(raw.subjects) ? raw.subjects : []) {
    if (!x || typeof x.name !== 'string' || !areas.has(x.area)) continue;
    s.subjects.push({
      id: typeof x.id === 'string' ? x.id : newId(),
      name: x.name.slice(0, 40),
      area: x.area,
      level: x.level === LEVEL.LF ? LEVEL.LF : LEVEL.GF,
      exam: x.exam === 4 || x.exam === 5 ? x.exam : null,
      outsideHours: !!x.outsideHours,
      newLanguage: !!x.newLanguage,
      singleOnly: !!x.singleOnly,
      taken: four(x.taken, (t) => t !== false, true),
      points: four(x.points, (p) => (isPoint(p) ? p : null), null),
      ...otherSetup(x),
      topics: normalizeTopics(x.topics, newId),
    });
    const last = s.subjects.at(-1);
    const known = new Set(partsOf(last).map((p) => p.id));
    last.details = four(x.details, (d) => details(d, known), null).map((d) => d ?? emptyDetail());
  }
  const ids = new Set(s.subjects.map((x) => x.id));
  const work = (w) => (w && ids.has(w.subjectId) ? { subjectId: w.subjectId, points: isPoint(w.points) ? w.points : null } : null);
  s.facharbeit = work(raw.facharbeit);
  s.bll = work(raw.bll);
  if (raw.exams && typeof raw.exams === 'object') {
    for (const [id, e] of Object.entries(raw.exams)) {
      if (!ids.has(id) || !e) continue;
      s.exams[id] = { written: isPoint(e.written) ? e.written : null, oral: isPoint(e.oral) ? e.oral : null };
    }
  }
  s.settings.onlyCounted = !!raw.settings?.onlyCounted;
  const t = raw.settings?.target;
  s.settings.target = Number.isInteger(t) && t >= 10 && t <= 40 ? t : null;
  s.dates = normalizeDates(raw.dates, ids);
  return s;
}

/** Leistungsfächer bekommen die Prüfungsnummern 1–3 in ihrer Reihenfolge. */
export function examNumbers(state) {
  const map = new Map();
  let n = 0;
  for (const s of state.subjects) {
    if (s.level === LEVEL.LF && n < 3) map.set(s.id, ++n);
    else if (s.level === LEVEL.GF && s.exam) map.set(s.id, s.exam);
  }
  return map;
}

/** Hinweise zur Einrichtung, die vor jeder Rechnung erfüllt sein müssen. */
export function setupProblems(state) {
  const problems = [];
  const lf = state.subjects.filter((s) => s.level === LEVEL.LF).length;
  if (lf !== 3) problems.push(`Wähle genau 3 Leistungsfächer (jetzt ${lf}).`);
  for (const no of [4, 5]) {
    const n = state.subjects.filter((s) => s.level === LEVEL.GF && s.exam === no).length;
    if (n > 1) problems.push(`Das ${no}. Prüfungsfach ist mehrfach vergeben.`);
  }
  if (state.bll && state.subjects.some((s) => s.exam === 5)) {
    problems.push('Die Besondere Lernleistung ersetzt das 5. Prüfungsfach. Wähle nur eins von beiden.');
  }
  return problems;
}

/** Ganzzahliger Fachschnitt aus den eingetragenen Punkten, halb aufgerundet. */
function roundedMean(xs) {
  if (!xs.length) return null;
  const sum = xs.reduce((a, x) => a + x, 0);
  return Math.floor((2 * sum + xs.length) / (2 * xs.length));
}

/** Geschätzte Halbjahrespunkte aus den Einzelnoten eines Halbjahrs, oder null. */
export function detailEstimate(s, i) {
  const d = s.details[i];
  const others = othersAverage(d.others, d.kinds, s.otherWeights, d.otherW);
  const e = estimateSemester({
    level: s.level, newLanguage: s.newLanguage, exams: d.exams, examWeights: d.examW, others: d.others, othersValue: others?.value,
  });
  return e && { ...e, others };
}

/**
 * Wandelt den Zustand in das Profil des Rechenkerns um. Belegte Kurse ohne Zeugnispunkte werden
 * geschätzt: zuerst aus den Einzelnoten des Halbjahrs, sonst mit dem Fachschnitt, sonst mit dem
 * Schnitt aller Kurse. Geschätzte Kurse stehen in `estimated`, die aus Einzelnoten zusätzlich in
 * `fromDetails`.
 */
export function toCoreProfile(state) {
  const numbers = examNumbers(state);
  const estimated = new Set();
  const fromDetails = new Set();
  // Erst Zeugnispunkte und Einzelnoten, dann Lücken mit Schnitten füllen.
  const known = state.subjects.map((s) => s.points.map((p, i) => {
    if (!s.taken[i]) return null;
    if (p !== null) return p;
    const e = detailEstimate(s, i);
    if (e === null) return null;
    estimated.add(`${s.id}:${i}`);
    fromDetails.add(`${s.id}:${i}`);
    return e.points;
  }));
  const overall = roundedMean(known.flat().filter((p) => p !== null));
  const subjects = state.subjects.map((s, k) => {
    const guess = roundedMean(known[k].filter((p) => p !== null)) ?? overall;
    const courses = known[k].map((p, i) => {
      if (!s.taken[i]) return null;
      if (p !== null) return p;
      estimated.add(`${s.id}:${i}`);
      return guess;
    });
    return {
      id: s.id, name: s.name, area: s.area, level: s.level,
      examNo: numbers.get(s.id) ?? null,
      mandatoryHours: !s.outsideHours, newLanguage: s.newLanguage, singleOnly: s.singleOnly,
      courses,
    };
  });
  const fa = state.facharbeit && state.facharbeit.points !== null ? state.facharbeit : null;
  return { profile: { subjects, facharbeit: fa }, estimated, fromDetails, hasPoints: overall !== null };
}

/** Beispiel 1 aus der MSS-Broschüre, zum Ausprobieren. */
export function demoState() {
  const s = emptyState();
  const add = (name, area, level, points, extra = {}) => {
    s.subjects.push({ ...makeSubject({ name, area, level }), points, ...extra });
  };
  add('Englisch', AREA.LANGUAGE, LEVEL.LF, [8, 6, 10, 10]);
  add('Deutsch', AREA.GERMAN, LEVEL.LF, [11, 8, 10, 9]);
  add('Geschichte', AREA.SOCIAL, LEVEL.LF, [10, 6, 7, 7]);
  add('Biologie', AREA.SCIENCE, LEVEL.GF, [5, 8, 6, 11], { exam: 4 });
  add('Mathematik', AREA.MATH, LEVEL.GF, [8, 11, 7, 7]);
  add('Latein', AREA.LANGUAGE, LEVEL.GF, [10, 8, 9, 11]);
  add('Sozialkunde/Erdkunde', AREA.SOCIAL, LEVEL.GF, [5, 5, 5, 8]);
  add('Ev. Religion', AREA.RELIGION, LEVEL.GF, [12, 10, 10, 8]);
  add('Musik', AREA.ARTS, LEVEL.GF, [6, 7, 6, 6]);
  add('Informatik', AREA.CS, LEVEL.GF, [3, 6, 5, 3]);
  add('Sport', AREA.SPORT, LEVEL.GF, [13, 10, 12, 13]);
  const by = (name) => s.subjects.find((x) => x.name === name).id;
  s.facharbeit = { subjectId: by('Deutsch'), points: 13 };
  s.exams[by('Englisch')] = { written: 9, oral: null };
  s.exams[by('Deutsch')] = { written: 10, oral: null };
  s.exams[by('Geschichte')] = { written: 3, oral: 8 };
  s.exams[by('Biologie')] = { written: null, oral: 7 };
  // Termine relativ zu heute, damit der Countdown im Beispiel immer etwas zeigt.
  const day = (n) => addDays(todayIso(), n);
  s.dates[`w:${by('Deutsch')}`] = { date: day(23), time: '08:00', note: 'Aula' };
  s.dates[`w:${by('Englisch')}`] = { date: day(27), time: '08:00', note: '' };
  s.dates[`w:${by('Geschichte')}`] = { date: day(31), time: null, note: '' };
  s.dates[`o:${by('Biologie')}`] = { date: day(80), time: '10:30', note: 'Raum 204' };
  s.dates['x:facharbeit'] = { date: day(-12), time: null, note: '', name: 'Facharbeit abgeben' };
  // Lernplan: ein paar Themen, teils schon gelernt.
  const topics = (name, list) => {
    s.subjects.find((x) => x.name === name).topics = list.map(([t, status]) => ({ id: newId(), name: t, status }));
  };
  topics('Deutsch', [['Faust I', 'done'], ['Lyrik der Romantik', 'done'], ['Erörterung', 'started'],
    ['Dramenanalyse', 'started'], ['Sprachwandel', 'open'], ['Der Prozess (Kafka)', 'open']]);
  topics('Englisch', [['Globalisation', 'done'], ['The American Dream', 'started'], ['Mediation', 'open'], ['Shakespeare', 'open']]);
  topics('Geschichte', [['Weimarer Republik', 'done'], ['Kalter Krieg', 'open']]);
  return s;
}
