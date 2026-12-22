// Ablauf des Abgleichs: holen, zusammenführen, hochladen. Ohne DOM; alles von außen wird übergeben,
// damit die Tests zwei Geräte gegen den echten Server-Code laufen lassen können.

import { createCode, parseCode, deriveKeys, encrypt, decrypt } from './code.js';
import { stampChanges, merge, cleanDoc, emptyStamps, same } from './merge.js';
import { emptyState } from '../state.js';

// Erhöhen, sobald der Zustand neue Felder bekommt: Ältere Apps würden sie sonst beim Abgleich verwerfen.
export const DOC_VERSION = 5; // 2: Teile und Gewichte der anderen Leistungen; 3: Gewicht je Einzelnote; 4: Prüfungstermine; 5: Themen im Lernplan
const ATTEMPTS = 6;

export class SyncError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}
const TEXT = {
  offline: 'Keine Verbindung zum Sync-Server.',
  server: 'Der Sync-Server antwortet gerade nicht. Die App versucht es später wieder.',
  limit: 'Der Sync-Server ist gerade ausgelastet. Die App versucht es später wieder.',
  size: 'Deine Daten sind zu groß für den Sync.',
  key: 'Die Daten auf dem Server passen nicht zu diesem Code.',
  version: 'Auf einem anderen Gerät läuft eine neuere Version. Aktualisiere hier die App, dann geht der Sync weiter.',
  code: 'Der Code stimmt nicht. Vergleich ihn noch einmal mit dem anderen Gerät.',
  missing: 'Unter diesem Code liegt nichts auf dem Server. Vielleicht wurde der Sync beendet.',
  cancelled: 'Abgebrochen.',
  busy: 'Das hat nicht geklappt. Versuch es noch einmal.',
};
const fail = (kind) => new SyncError(kind, TEXT[kind]);

/**
 * @param url       Adresse des Servers
 * @param getState  liefert den aktuellen Zustand der App
 * @param setState  übernimmt einen zusammengeführten Zustand
 * @param canApply  false, solange jemand tippt; dann wartet die Übernahme bis zum nächsten applyPending()
 * @param load/save lesen und schreiben die Sync-Daten dieses Geräts (Objekt oder null)
 */
export function createEngine({ url, getState, setState, canApply = () => true, load, save, fetch = globalThis.fetch, now = Date.now }) {
  let meta = null; // { code, rev, stamps, shadow, lastSync } oder { ended: true } oder null
  let keys = null;
  let pending = null; // fremder Stand, der noch auf die Übernahme wartet
  let running = null;
  let epoch = 0; // steigt beim Verbinden und Trennen, damit laufende Anfragen nichts mehr ändern

  const active = () => !!meta?.code;
  const copy = () => structuredClone(getState());

  function reload() {
    const raw = load();
    const before = meta?.code;
    if (raw?.ended) meta = { ended: true };
    else if (typeof raw?.code === 'string') {
      const { state, stamps } = cleanDoc({ state: raw.shadow, stamps: raw.stamps });
      meta = { code: raw.code, rev: raw.rev || 0, lastSync: raw.lastSync || 0, shadow: state, stamps };
    } else meta = null;
    if (meta?.code !== before) { keys = null; pending = null; epoch++; }
  }

  /** Nach jeder Änderung aufrufen: merkt sich, was sich seit dem letzten Aufruf geändert hat. */
  function noteChanges() {
    if (!active()) return false;
    const state = copy();
    if (same(state, meta.shadow)) return false;
    meta.stamps = stampChanges(meta.shadow, state, meta.stamps, now());
    meta.shadow = state;
    save(meta);
    return true;
  }

  async function request(k, method, body) {
    let res;
    try {
      res = await fetch(`${url}/v1/box/${k.id}`, {
        method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { authorization: `Bearer ${k.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 204 || res.status === 404) return { status: res.status };
      if ([200, 409].includes(res.status)) return { status: res.status, ...(await res.json()) };
    } catch {
      throw fail('offline');
    }
    throw fail({ 403: 'key', 413: 'size', 429: 'limit' }[res.status] ?? 'server');
  }

  async function open(k, data) {
    let raw;
    try { raw = await decrypt(k, data); } catch { throw fail('key'); }
    if (!(raw?.v <= DOC_VERSION)) throw fail('version');
    return cleanDoc(raw);
  }
  const seal = (k, doc) => encrypt(k, { v: DOC_VERSION, state: doc.state, stamps: doc.stamps });

  function adopt(doc) {
    meta.stamps = doc.stamps;
    if (!same(doc.state, meta.shadow)) {
      meta.shadow = structuredClone(doc.state);
      // Erst der Zustand, dann die Marken: Endet die App dazwischen, gilt schlimmstenfalls der neue Stand
      // als hier geändert. Andersherum würde der alte Stand als Änderung den neuen überschreiben.
      setState(structuredClone(doc.state));
    }
    save(meta);
  }

  /** Übernimmt einen wartenden Stand, sobald niemand mehr tippt; false, wenn weiter gewartet wird. */
  function applyPending() {
    if (!pending || !active()) return true;
    if (!canApply()) return false;
    noteChanges();
    const remote = pending;
    pending = null;
    adopt(merge({ state: meta.shadow, stamps: meta.stamps }, remote));
    return true;
  }

  async function run() {
    const mine = epoch;
    const stale = () => mine !== epoch || !active();
    keys ??= await deriveKeys(meta.code);
    const k = keys;
    let answer = await request(k, 'GET');
    for (let i = 0; i < ATTEMPTS; i++) {
      if (stale()) return;
      if (answer.status === 404) {
        // Auf einem anderen Gerät beendet (oder nach langer Zeit abgelaufen): nicht neu anlegen.
        epoch++;
        meta = { ended: true }; keys = null; pending = null;
        save(meta);
        return;
      }
      const remote = await open(k, answer.data);
      if (stale()) return;
      noteChanges();
      const local = { state: meta.shadow, stamps: meta.stamps };
      const merged = merge(local, remote);
      pending = same(merged, local) ? null : remote;
      applyPending();
      if (same(merged, remote)) return done(answer.rev);
      answer = await request(k, 'PUT', { rev: answer.rev, data: await seal(k, merged) });
      if (stale()) return;
      if (answer.status === 200) return done(answer.rev);
      // 409: ein anderes Gerät war schneller; die Antwort enthält dessen Stand.
    }
    throw fail('busy');
  }

  function done(rev) {
    meta.rev = rev;
    meta.lastSync = now();
    save(meta);
  }

  /** Gleicht einmal ab. Läuft schon ein Abgleich, wird auf ihn gewartet. */
  function sync() {
    if (!active()) return Promise.resolve();
    if (!running) {
      const mine = run().finally(() => { if (running === mine) running = null; });
      running = mine;
    }
    return running;
  }

  /** Richtet den Sync neu ein und lädt die Daten dieses Geräts hoch. */
  async function start() {
    const mine = ++epoch;
    const code = await createCode();
    const k = await deriveKeys(code);
    const state = copy();
    const stamps = stampChanges(emptyState(), state, emptyStamps(), now());
    const answer = await request(k, 'PUT', { rev: 0, data: await seal(k, { state, stamps }) });
    if (answer.status !== 200) throw fail('server');
    if (mine !== epoch) throw fail('busy');
    connect(code, k, { state, stamps }, answer.rev);
    noteChanges(); // falls währenddessen etwas eingetragen wurde
  }

  /** Verbindet dieses Gerät mit einem Code. confirm(state) entscheidet, ob die Daten hier ersetzt werden. */
  async function join(text, confirm = () => true) {
    const code = await parseCode(text);
    if (!code) throw fail('code');
    const mine = ++epoch;
    const k = await deriveKeys(code);
    const answer = await request(k, 'GET');
    if (answer.status === 404) throw fail('missing');
    const doc = await open(k, answer.data);
    if (mine !== epoch) throw fail('busy');
    if (!confirm(doc.state)) throw fail('cancelled');
    connect(code, k, doc, answer.rev);
    setState(structuredClone(doc.state));
  }

  function connect(code, k, doc, rev) {
    epoch++;
    keys = k;
    pending = null;
    running = null;
    meta = { code, rev, lastSync: now(), shadow: structuredClone(doc.state), stamps: doc.stamps };
    save(meta);
  }

  /** Trennt nur dieses Gerät; Daten hier und auf dem Server bleiben. */
  function disconnect() {
    epoch++;
    meta = null; keys = null; pending = null; running = null;
    save(null);
  }

  /** Löscht die Kopie auf dem Server und trennt dieses Gerät; die Daten hier bleiben. */
  async function destroy() {
    if (!active()) return;
    await request(keys ?? await deriveKeys(meta.code), 'DELETE');
    disconnect();
  }

  reload();
  noteChanges();

  return {
    sync, start, join, disconnect, destroy, noteChanges, applyPending, reload,
    get active() { return active(); },
    get ended() { return !!meta?.ended; },
    get waiting() { return !!pending; },
    get code() { return meta?.code ?? null; },
    get lastSync() { return meta?.lastSync ?? 0; },
    get rev() { return meta?.rev ?? 0; },
  };
}
