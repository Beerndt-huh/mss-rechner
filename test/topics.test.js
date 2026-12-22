import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUS, MAX_TOPICS, TOPIC_NAME_MAX, topicName, nextStatus, normalizeTopics, progress, progressText, progressShort,
  studySubjects, addTopic,
} from '../src/app/topics.js';
import { demoState, emptyState, normalize, examNumbers, makeSubject } from '../src/app/state.js';
import { makeBackup, readBackup } from '../src/app/backup.js';
import { emptyStamps, stampChanges, merge, cleanDoc } from '../src/app/sync/merge.js';
import { DOC_VERSION } from '../src/app/sync/engine.js';
import { AREA, LEVEL } from '../src/core/rules.js';

const byName = (s, name) => s.subjects.find((x) => x.name === name);
let n = 0;
const ids = () => `t${++n}`;

// ---------- reine Funktionen ----------

test('Lernplan: Status geht reihum offen → angefangen → sitzt → offen', () => {
  assert.equal(nextStatus(STATUS.OPEN), STATUS.STARTED);
  assert.equal(nextStatus(STATUS.STARTED), STATUS.DONE);
  assert.equal(nextStatus(STATUS.DONE), STATUS.OPEN);
  assert.equal(nextStatus('quatsch'), STATUS.OPEN);
});

test('Lernplan: Namen werden bereinigt und gekürzt', () => {
  assert.equal(topicName('  Faust   I \n'), 'Faust I');
  assert.equal(topicName('   '), '');
  assert.equal(topicName(42), '');
  assert.equal(topicName('x'.repeat(200)).length, TOPIC_NAME_MAX);
});

test('Lernplan: gespeicherte Themen werden geprüft', () => {
  assert.deepEqual(normalizeTopics(undefined, ids), []);
  assert.deepEqual(normalizeTopics('kaputt', ids), []);
  assert.deepEqual(normalizeTopics({ 0: { name: 'x' } }, ids), []);
  const out = normalizeTopics([
    { id: 'a', name: ' Lyrik ', status: 'done' },
    { id: 'b', name: 'Erörterung', status: 'fertig' }, // unbekannter Status
    { id: 'a', name: 'Doppelte ID', status: 'started' },
    { name: 'Ohne ID' },
    { id: 7, name: 'Zahl als ID', status: 'open' },
    { id: 'c', name: '   ' }, // ohne Namen
    null, 'text', 3,
    { id: 'd', name: 'Ö'.repeat(100), status: 'started' },
  ], ids);
  assert.deepEqual(out.map((t) => t.name), ['Lyrik', 'Erörterung', 'Doppelte ID', 'Ohne ID', 'Zahl als ID', 'Ö'.repeat(80)]);
  assert.deepEqual(out.map((t) => t.status), ['done', 'open', 'started', 'open', 'open', 'started']);
  assert.equal(out[0].id, 'a');
  assert.equal(out[1].id, 'b');
  assert.equal(new Set(out.map((t) => t.id)).size, out.length, 'IDs eindeutig');
  for (const t of out) assert.deepEqual(Object.keys(t).sort(), ['id', 'name', 'status'], 'nichts Fremdes');
  const many = Array.from({ length: 100 }, (_, i) => ({ id: `x${i}`, name: `Thema ${i}`, status: 'open' }));
  assert.equal(normalizeTopics(many, ids).length, MAX_TOPICS);
  assert.equal(normalizeTopics([{ id: 'x'.repeat(100), name: 'lange ID' }], ids)[0].id.length < 100, true);
});

test('Lernplan: Fortschritt und Texte', () => {
  const s = { topics: [
    { id: '1', name: 'a', status: 'done' }, { id: '2', name: 'b', status: 'done' },
    { id: '3', name: 'c', status: 'started' }, { id: '4', name: 'd', status: 'open' },
  ] };
  assert.deepEqual(progress(s), { total: 4, done: 2, started: 1, open: 1 });
  assert.deepEqual(progress({}), { total: 0, done: 0, started: 0, open: 0 });
  assert.deepEqual(progress(undefined), { total: 0, done: 0, started: 0, open: 0 });
  assert.equal(progressText(progress(s)), '2 von 4 Themen sitzen');
  assert.equal(progressText({ total: 12, done: 7 }), '7 von 12 Themen sitzen');
  assert.equal(progressText({ total: 3, done: 1 }), '1 von 3 Themen sitzt');
  assert.equal(progressText({ total: 1, done: 0 }), '0 von 1 Thema sitzen');
  assert.equal(progressText({ total: 1, done: 1 }), '1 von 1 Thema sitzt');
  assert.equal(progressText({ total: 0, done: 0 }), 'Noch keine Themen');
  assert.equal(progressShort({ total: 12, done: 7 }), '7/12 Themen');
  assert.equal(progressShort({ total: 1, done: 0 }), '0/1 Thema');
  assert.equal(progressShort({ total: 0, done: 0 }), null);
});

test('Lernplan: Themen hinzufügen mit Grenzen', () => {
  const s = { name: 'Deutsch' }; // ältere Fächer ohne Liste
  assert.equal(addTopic(s, '  Faust  I ', 'a'), true);
  assert.deepEqual(s.topics, [{ id: 'a', name: 'Faust I', status: 'open' }]);
  assert.equal(addTopic(s, '   ', 'b'), false);
  assert.equal(s.topics.length, 1);
  while (s.topics.length < MAX_TOPICS) addTopic(s, 'x', `id${s.topics.length}`);
  assert.equal(addTopic(s, 'eins zu viel', 'z'), false);
  assert.equal(s.topics.length, MAX_TOPICS);
});

test('Lernplan: nur Prüfungsfächer, nach Prüfungsnummer', () => {
  const s = demoState();
  const list = studySubjects(s, examNumbers(s));
  assert.deepEqual(list.map((x) => [x.no, x.subject.name]), [[1, 'Englisch'], [2, 'Deutsch'], [3, 'Geschichte'], [4, 'Biologie']]);
  byName(s, 'Latein').exam = 5;
  assert.deepEqual(studySubjects(s, examNumbers(s)).map((x) => x.no), [1, 2, 3, 4, 5]);
  assert.deepEqual(studySubjects(emptyState(), new Map()), []);
});

// ---------- Speichern, Laden, Sicherung ----------

test('Lernplan: neue Fächer haben eine leere Themenliste', () => {
  assert.deepEqual(makeSubject({ name: 'Physik', area: AREA.SCIENCE, level: LEVEL.GF }).topics, []);
});

test('Lernplan: ältere gespeicherte Daten ohne Themen laden mit leerer Liste', () => {
  const old = JSON.parse(JSON.stringify(demoState()));
  for (const s of old.subjects) delete s.topics;
  const s = normalize(old);
  assert.equal(s.subjects.length, 11);
  for (const x of s.subjects) assert.deepEqual(x.topics, []);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))), s);
});

test('Lernplan: Themen überstehen Speichern, Laden und Sicherung', () => {
  const s = demoState();
  const deutsch = byName(s, 'Deutsch');
  assert.ok(deutsch.topics.length > 0, 'Beispiel hat Themen');
  assert.ok(deutsch.topics.some((t) => t.status === 'done') && deutsch.topics.some((t) => t.status === 'started'));
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))), s);
  assert.deepEqual(readBackup(makeBackup(s)), s);
});

test('Lernplan: kaputte Themen in gespeicherten Daten werden repariert, das Fach bleibt', () => {
  const raw = JSON.parse(JSON.stringify(demoState()));
  byName(raw, 'Deutsch').topics = [{ id: 'a', name: 'ok', status: 'done' }, { name: '' }, 'x'];
  byName(raw, 'Englisch').topics = { kaputt: true };
  const s = normalize(raw);
  assert.deepEqual(byName(s, 'Deutsch').topics, [{ id: 'a', name: 'ok', status: 'done' }]);
  assert.deepEqual(byName(s, 'Englisch').topics, []);
  assert.equal(s.subjects.length, 11);
});

// ---------- Sync ----------

test('Sync: Format 5 wegen der Themen im Lernplan', () => {
  assert.ok(DOC_VERSION >= 5);
});

const doc = (state, t) => ({ state, stamps: stampChanges(emptyState(), state, emptyStamps(), t) });
const edit = (d, t, fn) => {
  const state = structuredClone(d.state);
  fn(state);
  const next = normalize(state);
  return { state: next, stamps: stampChanges(d.state, next, d.stamps, t) };
};

test('Sync: eine Themenänderung gilt als Änderung des Fachs', () => {
  const base = doc(demoState(), 100);
  const id = byName(base.state, 'Deutsch').id;
  const a = edit(base, 200, (s) => { byName(s, 'Deutsch').topics[4].status = 'done'; });
  assert.equal(a.stamps.subjects[id], 200);
  assert.equal(a.stamps.subjects[byName(base.state, 'Englisch').id], base.stamps.subjects[byName(base.state, 'Englisch').id]);
  const same = edit(a, 300, () => {});
  assert.equal(same.stamps.subjects[id], 200, 'ohne Änderung keine neue Marke');
});

test('Sync: Themen in verschiedenen Fächern auf zwei Geräten bleiben beide erhalten', () => {
  const base = doc(demoState(), 100);
  const a = edit(base, 200, (s) => { addTopic(byName(s, 'Deutsch'), 'Nathan der Weise', 'neu-a'); });
  const b = edit(base, 300, (s) => {
    byName(s, 'Englisch').topics[2].status = 'started';
    byName(s, 'Biologie').topics = [{ id: 'bio', name: 'Genetik', status: 'open' }];
    s.settings.target = 20;
  });
  for (const m of [merge(a, b), merge(b, a)]) {
    assert.equal(byName(m.state, 'Deutsch').topics.at(-1).name, 'Nathan der Weise');
    assert.equal(byName(m.state, 'Englisch').topics[2].status, 'started');
    assert.deepEqual(byName(m.state, 'Biologie').topics, [{ id: 'bio', name: 'Genetik', status: 'open' }]);
    assert.equal(m.state.settings.target, 20);
  }
  assert.deepEqual(merge(a, b), merge(b, a), 'auf allen Geräten gleich');
});

test('Sync: dasselbe Fach auf zwei Geräten: die neuere Änderung gewinnt', () => {
  const base = doc(demoState(), 100);
  const a = edit(base, 200, (s) => { byName(s, 'Deutsch').topics = []; });
  const b = edit(base, 300, (s) => { byName(s, 'Deutsch').topics[0].name = 'Faust I und II'; });
  for (const m of [merge(a, b), merge(b, a)]) {
    assert.equal(byName(m.state, 'Deutsch').topics[0].name, 'Faust I und II');
    assert.equal(byName(m.state, 'Deutsch').topics.length, 6);
  }
});

test('Sync: ein älteres Dokument ohne Themen wird geladen und zusammengeführt', () => {
  const raw = JSON.parse(JSON.stringify(doc(demoState(), 100)));
  for (const s of raw.state.subjects) delete s.topics;
  const old = cleanDoc(raw);
  for (const s of old.state.subjects) assert.deepEqual(s.topics, []);
  const mine = edit(old, 200, (s) => { addTopic(byName(s, 'Geschichte'), 'Reformation', 'r'); });
  const m = merge(old, mine);
  assert.equal(byName(m.state, 'Geschichte').topics[0].name, 'Reformation');
  const back = cleanDoc(JSON.parse(JSON.stringify(m)));
  assert.deepEqual(back, m, 'übersteht den Weg über JSON');
});
