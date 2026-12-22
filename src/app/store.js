// Hält den Zustand, speichert ihn im Browser und meldet Änderungen.
// Mit ?demo in der Adresse läuft die App mit Beispieldaten, ohne etwas zu speichern.

import { emptyState, normalize, demoState } from './state.js';
import { createHistory } from './undo.js';

export const STATE_KEY = 'mss-rechner';
const listeners = new Set(); // zeichnen neu
const watchers = new Set(); // erfahren jede Änderung, auch die stillen
const undoListeners = new Set(); // erfahren, was sich gerade rückgängig machen lässt
const history = createHistory();
let offered = null; // Eintrag, der gerade angeboten wird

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

/**
 * Ändert den Zustand mit fn. Mit undo: 'Note entfernt' lässt sich die Änderung danach rückgängig machen
 * (siehe undo.js); ohne Namen bleibt sie unauffällig, etwa beim Tippen von Punkten.
 */
export function update(fn, { silent = false, undo = null } = {}) {
  const before = undo ? JSON.stringify(state) : null;
  fn(state);
  if (undo) history.record(undo, before, JSON.stringify(state));
  commit(silent);
}

/**
 * Ersetzt den ganzen Zustand. Mit undo ist es eine Aktion hier (Sicherung, Notan, alles löschen).
 * Ohne Namen kommt der Stand von außen, vom Sync: Das beendet den Verlauf, denn ein Rückgängig würde
 * sonst die Änderungen der anderen Geräte überschreiben.
 */
export function replace(next, { undo = null } = {}) {
  const before = undo ? JSON.stringify(state) : null;
  state = normalize(next);
  if (undo) history.record(undo, before, JSON.stringify(state));
  else history.clear();
  commit(false);
}

/** Liest den gespeicherten Stand neu ein, ohne ihn als Änderung zu melden. */
export function reload() {
  state = load();
  history.clear(); // ein anderer Tab hat gespeichert
  for (const l of listeners) l();
  settle();
}

/**
 * Macht die letzte benannte Änderung rückgängig, solange seitdem nichts anderes geändert wurde.
 * Das zählt wie eine normale Änderung: Es wird gespeichert und mit den anderen Geräten abgeglichen.
 * Gibt den Namen der Änderung zurück oder null.
 */
export function undo() {
  const entry = history.take(JSON.stringify(state));
  if (!entry) { settle(); return null; }
  state = JSON.parse(entry.before);
  commit(false, entry);
  return entry.label;
}

/**
 * Ruft fn({ entry, undone }) auf, wenn sich das Angebot ändert: nach einer benannten Änderung
 * (entry = sie), nach dem Rückgängigmachen (undone = true) und wenn es verfällt (entry = null).
 */
export function onUndo(fn) {
  undoListeners.add(fn);
}

function commit(silent, undone = null) {
  if (!demo) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* Speicher voll oder gesperrt */ }
  }
  for (const w of watchers) w();
  if (!silent) for (const l of listeners) l();
  settle(undone);
}

function settle(undone = null) {
  const next = history.size ? history.current(JSON.stringify(state)) : null;
  if (next === offered && !undone) return;
  offered = next;
  const event = undone ? { entry: undone, undone: true } : { entry: next, undone: false };
  for (const fn of undoListeners) fn(event);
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
