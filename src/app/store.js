// Hält den Zustand, speichert ihn im Browser und meldet Änderungen.
// Mit ?demo in der Adresse läuft die App mit Beispieldaten, ohne etwas zu speichern.

import { emptyState, normalize, demoState } from './state.js';

export const STATE_KEY = 'mss-rechner';
const listeners = new Set(); // zeichnen neu
const watchers = new Set(); // erfahren jede Änderung, auch die stillen

export const demo = new URLSearchParams(location.search).has('demo');

function load() {
  if (demo) return demoState();
  try {
    return normalize(JSON.parse(localStorage.getItem(STATE_KEY)));
  } catch {
    return emptyState();
  }
}

export let state = load();

export function update(fn, { silent = false } = {}) {
  fn(state);
  if (!demo) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* Speicher voll oder gesperrt */ }
  }
  for (const w of watchers) w();
  if (!silent) for (const l of listeners) l();
}

export function replace(next) {
  state = normalize(next);
  update(() => {});
}

/** Liest den gespeicherten Stand neu ein, ohne ihn als Änderung zu melden. */
export function reload() {
  state = load();
  for (const l of listeners) l();
}

/** Ruft fn auf, wenn die Ansicht neu gezeichnet werden muss. */
export function subscribe(fn) {
  listeners.add(fn);
}

/** Ruft fn nach jeder Änderung auf. */
export function onChange(fn) {
  watchers.add(fn);
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen. */
export function askPersistence() {
  navigator.storage?.persist?.().catch(() => {});
}
