// Hält den Zustand, speichert ihn im Browser und meldet Änderungen.
// Mit ?demo in der Adresse läuft die App mit Beispieldaten, ohne etwas zu speichern.

import { emptyState, normalize, demoState } from './state.js';

const KEY = 'mss-rechner';
const listeners = new Set();

export const demo = new URLSearchParams(location.search).has('demo');

function load() {
  if (demo) return demoState();
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return emptyState();
  }
}

export let state = load();

export function update(fn, { silent = false } = {}) {
  fn(state);
  if (!demo) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Speicher voll oder gesperrt */ }
  }
  if (!silent) for (const l of listeners) l();
}

export function replace(next) {
  state = normalize(next);
  update(() => {});
}

export function subscribe(fn) {
  listeners.add(fn);
}

/** Bittet den Browser, die Daten nicht automatisch zu löschen. */
export function askPersistence() {
  navigator.storage?.persist?.().catch(() => {});
}
