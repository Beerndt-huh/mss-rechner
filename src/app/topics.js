// Lernplan: Themen je Prüfungsfach (reine Funktionen, ohne DOM, testbar).
//
// subject.topics = [{ id, name, status: 'open'|'started'|'done' }]
//   Die Themen liegen im Fach, damit der Sync sie mit dem Fach zusammenführt (neuere Änderung gewinnt).

export const MAX_TOPICS = 60;
export const TOPIC_NAME_MAX = 80;

export const STATUS = { OPEN: 'open', STARTED: 'started', DONE: 'done' };
const ORDER = [STATUS.OPEN, STATUS.STARTED, STATUS.DONE];
export const STATUS_LABEL = { open: 'offen', started: 'angefangen', done: 'sitzt' };

/** Leerzeichen zusammenfassen, kürzen; leer bleibt leer. */
export const topicName = (t) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, TOPIC_NAME_MAX) : '');

/** offen → angefangen → sitzt → offen */
export function nextStatus(status) {
  const i = ORDER.indexOf(status);
  return ORDER[(i + 1) % ORDER.length];
}

/**
 * Prüft gespeicherte Themen: ohne Namen fallen sie weg, unbekannter Status wird „offen“,
 * doppelte oder fehlende IDs bekommen eine neue, höchstens MAX_TOPICS.
 */
export function normalizeTopics(raw, newId) {
  const out = [];
  const ids = new Set();
  for (const t of Array.isArray(raw) ? raw : []) {
    if (out.length >= MAX_TOPICS) break;
    if (!t || typeof t !== 'object') continue;
    const name = topicName(t.name);
    if (!name) continue;
    let id = typeof t.id === 'string' && t.id && t.id.length <= 64 ? t.id : null;
    if (!id || ids.has(id)) id = newId();
    ids.add(id);
    out.push({ id, name, status: ORDER.includes(t.status) ? t.status : STATUS.OPEN });
  }
  return out;
}

/** { total, done, started, open } eines Fachs. */
export function progress(subject) {
  const list = subject?.topics ?? [];
  const done = list.filter((t) => t.status === STATUS.DONE).length;
  const started = list.filter((t) => t.status === STATUS.STARTED).length;
  return { total: list.length, done, started, open: list.length - done - started };
}

/** „7 von 12 Themen sitzen“, „1 von 1 Thema sitzt“, „Noch keine Themen“ */
export function progressText({ total, done }) {
  if (!total) return 'Noch keine Themen';
  return `${done} von ${total} ${total === 1 ? 'Thema' : 'Themen'} ${done === 1 ? 'sitzt' : 'sitzen'}`;
}

/** Kurz für den Countdown: „7/12 Themen“, ohne Themen null. */
export const progressShort = ({ total, done }) => (total ? `${done}/${total} ${total === 1 ? 'Thema' : 'Themen'}` : null);

/**
 * Prüfungsfächer für den Lernplan, nach Prüfungsnummer: [{ subject, no }]. numbers aus examNumbers(state).
 */
export function studySubjects(state, numbers) {
  return state.subjects.filter((s) => numbers.has(s.id))
    .map((subject) => ({ subject, no: numbers.get(subject.id) }))
    .sort((a, b) => a.no - b.no);
}

/** Fügt ein Thema hinzu; false, wenn der Name leer ist oder das Fach voll. */
export function addTopic(subject, name, id) {
  const n = topicName(name);
  subject.topics ??= [];
  if (!n || subject.topics.length >= MAX_TOPICS) return false;
  subject.topics.push({ id, name: n, status: STATUS.OPEN });
  return true;
}
