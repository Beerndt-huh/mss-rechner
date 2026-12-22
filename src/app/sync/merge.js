// Zusammenführen zweier Stände (reine Funktionen). Ein Dokument ist { state, stamps }.
//
// stamps = { subjects: { [id]: Zeit }, deleted: { [id]: Zeit }, facharbeit, bll, settings, dates, order: Zeit }
//
// Je Fach (mit seinen Punkten, Einzelnoten, Prüfungen und Lernplan-Themen) gewinnt die neuere Änderung, ebenso je für
// Facharbeit, Besondere Lernleistung, Einstellungen, Prüfungstermine (alle zusammen) und die Reihenfolge der
// Fächer. Termine zu Fächern, die beim Zusammenführen wegfallen, verwirft normalize. Gelöschte Fächer
// bleiben als Vermerk stehen, damit ein anderes Gerät sie nicht zurückbringt.

import { normalize } from '../state.js';

const SINGLE = ['facharbeit', 'bll', 'settings', 'dates', 'order'];

export const emptyStamps = () => ({ subjects: {}, deleted: {}, facharbeit: 0, bll: 0, settings: 0, dates: 0, order: 0 });

/** JSON mit sortierten Schlüsseln: gleicher Inhalt ergibt gleichen Text. */
export function canon(value) {
  if (Array.isArray(value)) return `[${value.map(canon).join()}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canon(value[k])}`).join()}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
export const same = (a, b) => canon(a) === canon(b);

// Prüfungen ohne Punkte zählen wie keine, damit leere Einträge nicht als Änderung gelten.
const examOf = (state, id) => {
  const e = state.exams[id];
  return e && (e.written !== null || e.oral !== null) ? e : null;
};
const records = (state) => new Map(state.subjects.map((s) => [s.id, { subject: s, exam: examOf(state, s.id) }]));
const part = (state, key) => (key === 'order' ? state.subjects.map((s) => s.id) : state[key]);

/** Neue Zeitmarken nach einer Änderung von prev zu next; sie steigen immer, auch wenn die Uhr falsch geht. */
export function stampChanges(prev, next, stamps, now) {
  const out = { ...stamps, subjects: { ...stamps.subjects }, deleted: { ...stamps.deleted } };
  const later = (...known) => Math.max(now, ...known.map((t) => (t ?? 0) + 1));
  const before = records(prev);
  const after = records(next);
  for (const [id, record] of after) {
    if (before.has(id) && same(before.get(id), record) && out.subjects[id] !== undefined) continue;
    out.subjects[id] = later(out.subjects[id], out.deleted[id]);
    delete out.deleted[id];
  }
  for (const id of Object.keys(out.subjects)) {
    if (after.has(id)) continue;
    out.deleted[id] = later(out.subjects[id]);
    delete out.subjects[id];
  }
  for (const key of SINGLE) {
    if (!same(part(prev, key), part(next, key))) out[key] = later(out[key]);
  }
  return out;
}

/** Wählt die neuere Fassung; bei gleicher Zeit entscheidet der Inhalt, auf allen Geräten gleich. */
function newer(a, ta, b, tb) {
  if (ta !== tb) return ta > tb ? a : b;
  return canon(a) >= canon(b) ? a : b;
}

export function merge(a, b) {
  const ra = records(a.state);
  const rb = records(b.state);
  const stamps = emptyStamps();
  const kept = new Map();
  const ids = new Set([a, b].flatMap((d) => [...Object.keys(d.stamps.subjects), ...Object.keys(d.stamps.deleted)]));
  for (const id of ids) {
    const ta = ra.has(id) ? a.stamps.subjects[id] ?? 0 : -1;
    const tb = rb.has(id) ? b.stamps.subjects[id] ?? 0 : -1;
    const alive = Math.max(ta, tb);
    const deleted = Math.max(a.stamps.deleted[id] ?? -1, b.stamps.deleted[id] ?? -1);
    if (alive >= deleted && alive >= 0) {
      kept.set(id, ta < 0 ? rb.get(id) : tb < 0 ? ra.get(id) : newer(ra.get(id), ta, rb.get(id), tb));
      stamps.subjects[id] = alive;
    } else if (deleted >= 0) {
      stamps.deleted[id] = deleted;
    }
  }

  const raw = { exams: {} };
  for (const key of SINGLE) {
    raw[key] = newer(part(a.state, key), a.stamps[key], part(b.state, key), b.stamps[key]);
    stamps[key] = Math.max(a.stamps[key], b.stamps[key]);
  }
  // Fächer, die nur die andere Reihenfolge kennt, kommen nach ihrer Entstehung (ältere zuerst) ans Ende.
  const rest = [...kept.keys()].filter((id) => !raw.order.includes(id))
    .sort((x, y) => stamps.subjects[x] - stamps.subjects[y] || (x < y ? -1 : 1));
  const order = [...raw.order.filter((id) => kept.has(id)), ...rest];
  raw.subjects = order.map((id) => kept.get(id).subject);
  for (const id of order) if (kept.get(id).exam) raw.exams[id] = kept.get(id).exam;
  return { state: normalize(structuredClone(raw)), stamps };
}

const time = (t) => (Number.isFinite(t) && t >= 0 ? t : 0);

/** Prüft ein entschlüsseltes oder gespeichertes Dokument; Unbekanntes fällt weg. */
export function cleanDoc(raw) {
  const state = normalize(raw?.state);
  const stamps = emptyStamps();
  for (const s of state.subjects) stamps.subjects[s.id] = time(raw.stamps?.subjects?.[s.id]);
  for (const [id, t] of Object.entries(raw?.stamps?.deleted ?? {})) if (!(id in stamps.subjects)) stamps.deleted[id] = time(t);
  for (const key of SINGLE) stamps[key] = time(raw?.stamps?.[key]);
  return { state, stamps };
}
