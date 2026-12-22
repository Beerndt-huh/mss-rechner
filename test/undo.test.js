import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../src/app/undo.js';
import { demoState, normalize } from '../src/app/state.js';
import { createEngine } from '../src/app/sync/engine.js';
import { formatCode } from '../src/app/sync/code.js';
import { fakeServer } from './syncServer.js';

// ---------- Verlauf ohne Store ----------

test('Rückgängig: Verlauf gibt den Stand davor zurück, Schritt für Schritt', () => {
  const h = createHistory();
  assert.equal(h.record('A', '1', '2').label, 'A');
  h.record('B', '2', '3');
  assert.equal(h.current('3').label, 'B');
  assert.equal(h.take('3').before, '2');
  assert.equal(h.take('2').before, '1');
  assert.equal(h.take('1'), null);
  assert.equal(h.size, 0);
});

test('Rückgängig: eine andere Änderung dazwischen lässt den Verlauf verfallen', () => {
  const h = createHistory();
  h.record('A', '1', '2');
  assert.equal(h.current('2x'), null, 'Stand passt nicht mehr');
  assert.equal(h.size, 0);
  h.record('A', '1', '2');
  h.record('B', '2y', '3'); // dazwischen wurde 2 -> 2y getippt
  assert.equal(h.take('3').label, 'B');
  assert.equal(h.take('2y'), null, 'A würde das Getippte verwerfen');
});

test('Rückgängig: nichts geändert heißt nichts zu merken; Verlauf ist begrenzt', () => {
  const h = createHistory({ limit: 3 });
  assert.equal(h.record('leer', '1', '1'), null);
  for (let i = 1; i <= 5; i++) h.record(`#${i}`, String(i), String(i + 1));
  assert.equal(h.size, 3);
  assert.deepEqual([h.take('6'), h.take('5'), h.take('4')].map((e) => e.label), ['#5', '#4', '#3']);
  assert.equal(h.take('3'), null);
});

// ---------- Store (mit nachgebautem Browser) ----------

const stored = new Map();
globalThis.location = { search: '' };
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) },
});
stored.set('mss-rechner', JSON.stringify(demoState()));
const store = await import('../src/app/store.js');

const events = [];
store.onUndo((e) => events.push(e.entry ? `${e.undone ? 'undone' : 'offer'}:${e.entry.label}` : 'drop'));
const saved = () => normalize(JSON.parse(stored.get('mss-rechner')));
const fresh = () => { store.replace(demoState()); events.length = 0; };
const mathe = () => store.state.subjects.find((s) => s.name === 'Mathematik');

test('Store: Note entfernen, rückgängig machen, gespeichert ist wieder der alte Stand', () => {
  fresh();
  mathe().details[0].exams = [9, 12];
  store.update(() => {});
  const before = JSON.stringify(store.state);
  store.update(() => { mathe().details[0].exams.splice(0, 1); }, { undo: 'Note entfernt' });
  assert.deepEqual(mathe().details[0].exams, [12]);
  assert.deepEqual(events, ['offer:Note entfernt']);
  store.update(() => {}); // nur neu zeichnen: Angebot bleibt
  assert.equal(store.undo(), 'Note entfernt');
  assert.equal(JSON.stringify(store.state), before);
  assert.deepEqual(saved().subjects.find((s) => s.name === 'Mathematik').details[0].exams, [9, 12]);
  assert.deepEqual(events, ['offer:Note entfernt', 'undone:Note entfernt']);
  assert.equal(store.undo(), null, 'nur einmal');
});

test('Store: Tippen danach lässt das Angebot verfallen, statt das Getippte zu verwerfen', () => {
  fresh();
  store.update((st) => { st.subjects.splice(0, 1); }, { undo: 'Fach entfernt' });
  store.update(() => { mathe().points[0] = 3; }, { silent: true });
  assert.deepEqual(events, ['offer:Fach entfernt', 'drop']);
  assert.equal(store.undo(), null);
  assert.equal(mathe().points[0], 3);
  assert.equal(store.state.subjects.length, demoState().subjects.length - 1);
});

test('Store: zwei Aktionen nacheinander lassen sich nacheinander zurücknehmen', () => {
  fresh();
  const n = store.state.subjects.length;
  store.update((st) => { st.subjects.pop(); }, { undo: 'eins' });
  store.update((st) => { st.subjects.pop(); }, { undo: 'zwei' });
  assert.equal(store.undo(), 'zwei');
  assert.equal(store.state.subjects.length, n - 1);
  assert.equal(store.undo(), 'eins');
  assert.equal(store.state.subjects.length, n);
});

test('Store: ganzer Stand ersetzt – von hier rückgängig, vom Sync nicht', () => {
  fresh();
  store.replace({ subjects: [] }, { undo: 'Alle Daten gelöscht' });
  assert.equal(store.state.subjects.length, 0);
  assert.equal(store.undo(), 'Alle Daten gelöscht');
  assert.equal(store.state.subjects.length, demoState().subjects.length);
  assert.equal(saved().subjects.length, demoState().subjects.length);

  store.update((st) => { st.subjects.pop(); }, { undo: 'Fach entfernt' });
  events.length = 0;
  store.replace(demoState()); // so kommt ein Stand vom Sync an
  assert.deepEqual(events, ['drop']);
  assert.equal(store.undo(), null);
});

test('Store: Rückgängig wird abgeglichen; ein fremder Stand danach beendet das Angebot', async () => {
  fresh();
  const server = fakeServer();
  const clock = { t: Date.UTC(2026, 11, 22) };
  const meta = new Map();
  const engine = (name, getState, setState) => createEngine({
    url: 'https://sync.test', fetch: server.fetch, now: () => (clock.t += 1000), getState, setState,
    load: () => (meta.has(name) ? JSON.parse(meta.get(name)) : null), save: (m) => meta.set(name, m && JSON.stringify(m)),
  });
  // Gerät A ist die App mit dem Store, Gerät B ein zweites Handy.
  const a = engine('a', () => store.state, store.replace);
  store.onChange(() => a.noteChanges());
  const b = { state: null };
  b.engine = engine('b', () => b.state, (s) => { b.state = normalize(s); });
  await a.start();
  await b.engine.join(formatCode(a.code));
  const has = (st, name) => st.subjects.some((s) => s.name === name);

  store.update((st) => { st.subjects = st.subjects.filter((s) => s.name !== 'Mathematik'); }, { undo: 'Mathematik entfernt' });
  await a.sync();
  await b.engine.sync();
  assert.equal(has(b.state, 'Mathematik'), false);

  assert.equal(store.undo(), 'Mathematik entfernt');
  await a.sync();
  await b.engine.sync();
  assert.equal(has(b.state, 'Mathematik'), true, 'das Rückgängig kommt auf dem anderen Gerät an');
  assert.deepEqual(b.state.subjects.find((s) => s.name === 'Mathematik').points, mathe().points);

  // A entfernt ein Fach, B ändert gleichzeitig etwas: Nach dem Abgleich gibt es kein Rückgängig mehr,
  // das sonst die Änderung von B überschreiben würde.
  store.update((st) => { st.subjects = st.subjects.filter((s) => s.name !== 'Sport'); }, { undo: 'Sport entfernt' });
  b.state.subjects.find((s) => s.name === 'Mathematik').points[0] = 1;
  b.engine.noteChanges();
  await b.engine.sync();
  events.length = 0;
  await a.sync();
  assert.equal(mathe().points[0], 1);
  assert.deepEqual(events, ['drop']);
  assert.equal(store.undo(), null);
  assert.equal(has(store.state, 'Sport'), false);
});
