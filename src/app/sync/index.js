// Verbindet den Abgleich mit der App: wann abgeglichen wird und wann ein fremder Stand erscheinen darf.

import { SYNC_URL } from '../config.js';
import { state, demo, replace, reload, onChange, STATE_KEY } from '../store.js';
import { createEngine } from './engine.js';

const KEY = 'mss-rechner-sync';
const AFTER_CHANGE = 3000;
const POLL = 60000; // solange die App offen ist und benutzt wird
const POLL_IDLE = 10 * 60000; // so lange nach der letzten Berührung wird noch nachgesehen
const RETRY = [15000, 30000, 60000, 300000];

export const available = !!SYNC_URL && !demo;
export const status = { syncing: false, error: null }; // error: SyncError oder null

const listeners = new Set();
export const onStatus = (fn) => { listeners.add(fn); };
const report = (next) => { Object.assign(status, next); for (const l of listeners) l(); };

let touched = 0; // letzte Berührung oder Eingabe
let failures = 0;
let timer = null;
let due = Infinity;

/**
 * Ein fremder Stand ersetzt die Ansicht. Das darf weder einen Tipp noch eine halbe Eingabe treffen:
 * erst nach kurzer Ruhe und nicht, solange ein Feld offen ist (nach 20 Sekunden ohne Eingabe doch).
 */
function canApply() {
  const quiet = Date.now() - touched;
  if (quiet < 1500) return false;
  if ([...document.querySelectorAll('#view form input[type="text"]')].some((i) => i.value.trim())) return false;
  const el = document.activeElement;
  if (el?.matches?.('input[type="text"], input[type="date"], input[type="time"], select')) {
    if (document.hasFocus() && quiet < 20000) return false;
    el.blur(); // übernimmt eine getippte Zahl, bevor das Feld neu gebaut wird
  }
  return true;
}

export const engine = available ? createEngine({
  url: SYNC_URL,
  getState: () => state,
  setState: replace,
  canApply,
  fetch: (...args) => fetch(...args),
  load: () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  save: (meta) => {
    try {
      if (meta) localStorage.setItem(KEY, JSON.stringify(meta)); else localStorage.removeItem(KEY);
    } catch { /* Speicher voll oder gesperrt */ }
  },
}) : null;

export const isActive = () => !!engine?.active;

function schedule(ms) {
  if (Date.now() + ms >= due) return;
  clearTimeout(timer);
  due = Date.now() + ms;
  timer = setTimeout(() => syncNow(), ms);
}

export async function syncNow() {
  clearTimeout(timer);
  due = Infinity;
  if (!isActive()) return;
  report({ syncing: true });
  try {
    await engine.sync();
    failures = 0;
    report({ syncing: false, error: null });
  } catch (error) {
    report({ syncing: false, error });
    if (['offline', 'server', 'limit', 'busy'].includes(error.kind)) schedule(RETRY[Math.min(failures++, RETRY.length - 1)]);
  }
  waitToApply();
}

let waiting = null;
function waitToApply() {
  if (waiting || !engine.waiting) return;
  waiting = setInterval(() => {
    if (!engine.applyPending()) return;
    clearInterval(waiting);
    waiting = null;
  }, 500);
}

/** Einrichten, verbinden, trennen: danach ist der Fehler von vorher erledigt. */
export async function run(action) {
  await action(engine);
  failures = 0;
  report({ syncing: false, error: null });
}

export function startSync() {
  if (!available) return;
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'input']) {
    document.addEventListener(type, () => { touched = Date.now(); }, { capture: true, passive: true });
  }
  onChange(() => { if (engine.noteChanges()) schedule(AFTER_CHANGE); });
  document.addEventListener('visibilitychange', () => {
    // Beim Verlassen noch schnell hochladen, was wartet; beim Zurückkommen nachsehen.
    if (document.visibilityState === 'visible' || due < Infinity) syncNow();
  });
  window.addEventListener('online', () => syncNow());
  setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - touched < POLL_IDLE && !status.error) syncNow();
  }, POLL);
  // Ein zweiter Tab hat gespeichert: dessen Stand übernehmen, statt ihn später zu überschreiben.
  window.addEventListener('storage', (e) => {
    if (e.key !== STATE_KEY && e.key !== KEY && e.key !== null) return;
    engine.reload();
    reload();
  });
  syncNow();
}
