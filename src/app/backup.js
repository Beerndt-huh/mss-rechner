// Datensicherung als JSON-Datei (ohne DOM, testbar).

import { normalize } from './state.js';

export function backupFileName(date = new Date()) {
  const d = date.toISOString().slice(0, 10);
  return `mss-rechner-${d}.json`;
}

export function makeBackup(state, date = new Date()) {
  return JSON.stringify({ app: 'mss-rechner', version: state.version, exported: date.toISOString(), data: state }, null, 1);
}

/** Liest eine Sicherung; wirft einen Fehler mit verständlicher Meldung, wenn es keine ist. */
export function readBackup(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Die Datei ist keine Sicherung des MSS-Rechners.');
  }
  const data = raw?.app === 'mss-rechner' ? raw.data : raw;
  if (!data || !Array.isArray(data.subjects)) throw new Error('Die Datei ist keine Sicherung des MSS-Rechners.');
  const state = normalize(data);
  if (data.subjects.length && !state.subjects.length) throw new Error('In der Sicherung sind keine lesbaren Fächer.');
  return state;
}
