import test from 'node:test';
import assert from 'node:assert/strict';
import { createCode, parseCode, formatCode, deriveKeys, encrypt, decrypt } from '../src/app/sync/code.js';
import { emptyStamps, stampChanges, merge, same, cleanDoc } from '../src/app/sync/merge.js';
import { createEngine, DOC_VERSION } from '../src/app/sync/engine.js';
import { demoState, emptyState, makeSubject, normalize } from '../src/app/state.js';
import { fakeServer, ORIGIN } from './syncServer.js';

const URL_ = 'https://sync.test';
const KEEP_DAYS = 550; // wie in server/worker.js, docs/SYNC.md und docs/DATENSCHUTZ.md

// ---------- Code und Verschlüsselung ----------

test('Sync-Code: lesen mit Trennzeichen, Kleinbuchstaben und verwechselten Zeichen', async () => {
  const code = await createCode();
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{28}$/);
  assert.equal(await parseCode(formatCode(code)), code);
  assert.equal(await parseCode(` ${formatCode(code).toLowerCase().replaceAll('-', ' ')}\n`), code);
  assert.equal(await parseCode(code.replaceAll('0', 'O').replaceAll('1', 'l')), code);
  assert.notEqual(await createCode(), code);
});

test('Sync-Code: Tippfehler und halbe Codes fallen auf', async () => {
  const code = '0123456789ABCDEFGHJKMNPQRS';
  assert.equal(await parseCode(code), null);
  assert.equal(await parseCode(''), null);
  let accepted = 0;
  for (let i = 0; i < 200; i++) {
    const c = await createCode();
    const k = i % 28;
    const wrong = c.slice(0, k) + (c[k] === 'A' ? 'B' : 'A') + c.slice(k + 1);
    if (await parseCode(wrong)) accepted++;
  }
  assert.ok(accepted <= 5, `${accepted} von 200 Tippfehlern nicht erkannt`); // erwartet rund 0,2
});

test('Verschlüsselung: nur mit demselben Code lesbar, Änderungen fallen auf, Länge ist aufgefüllt', async () => {
  const a = await deriveKeys(await createCode());
  const b = await deriveKeys(await createCode());
  const sealed = await encrypt(a, { name: 'Mathematik' });
  assert.deepEqual(await decrypt(a, sealed), { name: 'Mathematik' });
  assert.notEqual(await encrypt(a, { name: 'Mathematik' }), sealed);
  assert.equal((await encrypt(a, {})).length, sealed.length);
  await assert.rejects(decrypt(b, sealed));
  await assert.rejects(decrypt({ ...a, id: b.id }, sealed));
  const broken = sealed.slice(0, 40) + (sealed[40] === 'A' ? 'B' : 'A') + sealed.slice(41);
  await assert.rejects(decrypt(a, broken));
  assert.match(a.id, /^[0-9a-f]{32}$/);
  assert.match(a.token, /^[0-9a-f]{64}$/);
});

// ---------- Zusammenführen ----------

const doc = (state, t) => ({ state, stamps: stampChanges(emptyState(), state, emptyStamps(), t) });
const edit = (d, t, fn) => {
  const state = structuredClone(d.state);
  fn(state);
  const next = normalize(state);
  return { state: next, stamps: stampChanges(d.state, next, d.stamps, t) };
};
const named = (d, name) => d.state.subjects.find((s) => s.name === name);

test('Zusammenführen: Änderungen an verschiedenen Fächern bleiben beide', () => {
  const base = doc(demoState(), 100);
  const a = edit(base, 200, (s) => { s.subjects[0].points[0] = 15; });
  const b = edit(base, 300, (s) => { s.subjects[1].points[0] = 14; s.exams[s.subjects[2].id].oral = 12; });
  const m = merge(a, b);
  assert.equal(m.state.subjects[0].points[0], 15);
  assert.equal(m.state.subjects[1].points[0], 14);
  assert.equal(m.state.exams[m.state.subjects[2].id].oral, 12);
});

test('Zusammenführen: im selben Fach gewinnt die neuere Änderung', () => {
  const base = doc(demoState(), 100);
  const a = edit(base, 200, (s) => { s.subjects[0].points[0] = 15; });
  const b = edit(base, 300, (s) => { s.subjects[0].points[0] = 1; });
  assert.equal(merge(a, b).state.subjects[0].points[0], 1);
  assert.equal(merge(b, a).state.subjects[0].points[0], 1);
});

test('Zusammenführen: Gelöschtes bleibt gelöscht, außer es wurde danach geändert', () => {
  const base = doc(demoState(), 100);
  const remove = (s) => { s.subjects = s.subjects.filter((x) => x.name !== 'Musik'); };
  const gone = edit(base, 300, remove);
  assert.equal(named(merge(base, gone), 'Musik'), undefined);
  const before = edit(base, 200, (s) => { s.subjects.find((x) => x.name === 'Musik').points[0] = 9; });
  assert.equal(named(merge(before, gone), 'Musik'), undefined);
  const after = edit(base, 400, (s) => { s.subjects.find((x) => x.name === 'Musik').points[0] = 9; });
  assert.equal(named(merge(after, gone), 'Musik').points[0], 9);
});

test('Zusammenführen: Facharbeit in einem gelöschten Fach verschwindet', () => {
  const base = doc(demoState(), 100);
  const gone = edit(base, 300, (s) => { s.subjects = s.subjects.filter((x) => x.name !== 'Deutsch'); });
  const fa = edit(base, 400, (s) => { s.facharbeit.points = 15; });
  assert.equal(merge(gone, fa).state.facharbeit, null);
});

test('Zeitmarken steigen auch, wenn die Uhr nachgeht', () => {
  const base = doc(demoState(), 5000);
  const late = edit(base, 10, (s) => { s.subjects[0].points[0] = 3; });
  assert.equal(merge(base, late).state.subjects[0].points[0], 3);
});

test('Zusammenführen: Reihenfolge egal, wiederholbar, alle Geräte kommen zum selben Stand', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let round = 0; round < 60; round++) {
    const base = doc(demoState(), 100);
    const docs = [base, base, base];
    for (let step = 0; step < 12; step++) {
      const k = rnd(3);
      docs[k] = edit(docs[k], 100 + rnd(6), (s) => { // wenige Zeiten, damit Gleichstände vorkommen
        const x = s.subjects[rnd(s.subjects.length)];
        switch (rnd(6)) {
          case 0: x.points[rnd(4)] = rnd(16); break;
          case 1: if (s.subjects.length > 3) s.subjects = s.subjects.filter((y) => y !== x); break;
          case 2: s.subjects.push(makeSubject({ name: `Neu ${step}`, area: x.area })); break;
          case 3: s.settings.target = 10 + rnd(30); break;
          case 4: s.subjects.reverse(); break;
          default: s.exams[x.id] = { written: rnd(16), oral: null };
        }
      });
    }
    const [a, b, c] = docs;
    assert.ok(same(merge(a, b), merge(b, a)), 'vertauschbar');
    assert.ok(same(merge(a, a), a), 'wiederholbar');
    // Reihum über einen gemeinsamen Stand abgleichen, wie über den Server: Nach zwei Runden ruht alles.
    let shared = a;
    const local = [a, b, c];
    for (let turn = 0; turn < 6; turn++) { shared = merge(local[turn % 3], shared); local[turn % 3] = shared; }
    for (const d of local) assert.ok(same(merge(d, shared), shared), 'Geräte kommen zur Ruhe');
    assert.ok(same(cleanDoc(JSON.parse(JSON.stringify(shared))), shared));
  }
});

// ---------- Zwei Geräte und der Server ----------

const clock = { t: Date.UTC(2026, 11, 16) };
const device = (server, state = emptyState()) => {
  const d = { state, stored: null, busy: false, applied: 0 };
  const make = () => createEngine({
    url: URL_, fetch: server.fetch, now: () => (clock.t += 1000),
    getState: () => d.state, setState: (s) => { d.state = normalize(s); d.applied++; }, canApply: () => !d.busy,
    load: () => (d.stored === null ? null : JSON.parse(d.stored)), save: (m) => { d.stored = m && JSON.stringify(m); },
  });
  d.engine = make();
  d.restart = () => { d.engine = make(); };
  d.edit = (fn) => { fn(d.state); d.engine.noteChanges(); };
  return d;
};
const pair = async () => {
  const server = fakeServer();
  const a = device(server, demoState());
  const b = device(server);
  await a.engine.start();
  await b.engine.join(formatCode(a.engine.code));
  return { server, a, b };
};

test('Zwei Geräte: verbinden, ändern, abgleichen', async () => {
  const { a, b, server } = await pair();
  assert.ok(same(a.state, b.state));
  a.edit((s) => { s.subjects[0].points[0] = 15; });
  b.edit((s) => { s.subjects[1].points[0] = 14; });
  await a.engine.sync();
  await b.engine.sync();
  await a.engine.sync();
  assert.ok(same(a.state, b.state));
  assert.equal(a.state.subjects[0].points[0], 15);
  assert.equal(a.state.subjects[1].points[0], 14);
  // Ohne Änderung wird nur gelesen.
  const n = server.requests;
  const rev = a.engine.rev;
  await a.engine.sync();
  assert.equal(server.requests, n + 1);
  assert.equal(a.engine.rev, rev);
});

test('Der Server sieht weder Code noch Fächer noch Schlüssel', async () => {
  const server = fakeServer();
  const seen = [];
  server.before = (url, init) => { seen.push(url, JSON.stringify(init)); };
  const a = device(server, demoState());
  await a.engine.start();
  await a.engine.sync();
  const all = seen.join('\n') + JSON.stringify([...server.boxes.values()].map((x) => [...x.data]));
  for (const word of ['Mathematik', 'subjects', 'points', a.engine.code, formatCode(a.engine.code)]) assert.ok(!all.includes(word), word);
  const { token } = await deriveKeys(a.engine.code);
  assert.ok(!JSON.stringify([...server.boxes.values()].map((x) => [...x.data])).includes(token), 'Zugangsschlüssel nur als Hash');
});

test('Offline ändern, App neu starten, später abgleichen', async () => {
  const { a, b, server } = await pair();
  server.offline = true;
  a.edit((s) => { s.subjects[0].points[0] = 1; });
  await assert.rejects(a.engine.sync(), { kind: 'offline' });
  a.state.subjects[0].points[1] = 2; // ohne noteChanges, z. B. App beendet
  a.restart();
  server.offline = false;
  await a.engine.sync();
  await b.engine.sync();
  assert.deepEqual(b.state.subjects[0].points.slice(0, 2), [1, 2]);
});

test('Gleichzeitig hochladen: Der Zweite führt zusammen, nichts geht verloren', async () => {
  const { a, b, server } = await pair();
  a.edit((s) => { s.subjects[0].points[0] = 15; });
  b.edit((s) => { s.subjects[1].points[0] = 14; });
  let hit = false;
  server.before = async (url, init) => {
    if (init.method !== 'PUT' || hit) return;
    hit = true;
    await b.engine.sync(); // kommt zwischen Lesen und Schreiben von a
  };
  await a.engine.sync();
  await b.engine.sync();
  assert.ok(hit);
  assert.ok(same(a.state, b.state));
  assert.equal(a.state.subjects[0].points[0], 15);
  assert.equal(a.state.subjects[1].points[0], 14);
});

test('Änderung während des Abgleichs geht nicht verloren', async () => {
  const { a, b, server } = await pair();
  b.edit((s) => { s.subjects[1].points[0] = 14; });
  await b.engine.sync();
  server.before = () => { server.before = null; a.state.subjects[0].points[0] = 15; a.engine.noteChanges(); };
  await a.engine.sync();
  await a.engine.sync();
  await b.engine.sync();
  assert.equal(b.state.subjects[0].points[0], 15);
  assert.equal(a.state.subjects[1].points[0], 14);
});

test('Solange jemand tippt, wartet der fremde Stand', async () => {
  const { a, b } = await pair();
  b.edit((s) => { s.subjects[1].points[0] = 14; });
  await b.engine.sync();
  const reference = a.state;
  a.busy = true;
  a.edit((s) => { s.subjects[0].points[0] = 15; });
  await a.engine.sync();
  assert.equal(a.state, reference, 'Zustand nicht ausgetauscht');
  assert.equal(a.engine.waiting, true);
  assert.equal(a.engine.applyPending(), false);
  a.state.subjects[0].points[1] = 13; // weiter getippt, in das alte Objekt
  a.busy = false;
  assert.equal(a.engine.applyPending(), true);
  assert.equal(a.state.subjects[1].points[0], 14);
  assert.deepEqual(a.state.subjects[0].points.slice(0, 2), [15, 13]);
  await a.engine.sync();
  await b.engine.sync();
  assert.ok(same(a.state, b.state));
});

test('Falscher Code, unbekannter Code, abgelehnte Übernahme', async () => {
  const { a, server } = await pair();
  const c = device(server, demoState());
  const before = structuredClone(c.state);
  await assert.rejects(c.engine.join('abc'), { kind: 'code' });
  await assert.rejects(c.engine.join(await createCode()), { kind: 'missing' });
  await assert.rejects(c.engine.join(a.engine.code, () => false), { kind: 'cancelled' });
  assert.ok(same(c.state, before));
  assert.equal(c.engine.active, false);
});

test('Sync beenden löscht die Kopie; andere Geräte behalten ihre Daten und legen nichts neu an', async () => {
  const { a, b, server } = await pair();
  await a.engine.destroy();
  assert.equal(a.engine.active, false);
  assert.equal(a.state.subjects.length, 11);
  b.edit((s) => { s.subjects[0].points[0] = 15; });
  await b.engine.sync();
  assert.equal(b.engine.active, false);
  assert.equal(b.engine.ended, true);
  assert.equal(b.state.subjects[0].points[0], 15);
  for (const box of server.boxes.values()) assert.equal(box.data.size, 0);
});

test('Trennen während einer laufenden Anfrage: Danach ändert sich hier nichts mehr', async () => {
  const { a, b, server } = await pair();
  b.edit((s) => { s.subjects[1].points[0] = 14; });
  await b.engine.sync();
  server.before = () => { server.before = null; a.engine.disconnect(); };
  const n = a.applied;
  await a.engine.sync();
  assert.equal(a.applied, n);
  assert.equal(a.stored, null);
});

test('Neueres Datenformat: nichts überschreiben', async () => {
  const { a, server } = await pair();
  const k = await deriveKeys(a.engine.code);
  const res = await server.fetch(`${URL_}/v1/box/${k.id}`, {
    method: 'PUT', headers: { authorization: `Bearer ${k.token}` },
    body: JSON.stringify({ rev: a.engine.rev, data: await encrypt(k, { v: DOC_VERSION + 1, neu: true }) }),
  });
  assert.equal(res.status, 200);
  a.edit((s) => { s.subjects[0].points[0] = 15; });
  await assert.rejects(a.engine.sync(), { kind: 'version' });
});

// ---------- Server ----------

const H = (token) => ({ authorization: `Bearer ${token}` });
const ID = 'a'.repeat(32);
const T1 = '1'.repeat(64);
const put = (s, token, rev, data = 'QUJD', id = ID) => s.fetch(`${URL_}/v1/box/${id}`, { method: 'PUT', headers: H(token), body: JSON.stringify({ rev, data }) });

test('Server: Zugang, Versionen, Konflikt', async () => {
  const s = fakeServer();
  const get = (token) => s.fetch(`${URL_}/v1/box/${ID}`, { headers: H(token) });
  assert.equal((await get(T1)).status, 404);
  assert.equal(s.boxes.get(ID).data.size, 0, 'Lesen legt nichts an');
  assert.equal((await put(s, T1, 3)).status, 404);
  assert.deepEqual(await (await put(s, T1, 0)).json(), { rev: 1 });
  assert.equal((await put(s, T1, 0, 'WFla')).status, 409);
  assert.deepEqual(await (await put(s, T1, 0, 'WFla')).json(), { rev: 1, data: 'QUJD' });
  assert.deepEqual(await (await get(T1)).json(), { rev: 1, data: 'QUJD' });
  const other = '2'.repeat(64);
  assert.equal((await get(other)).status, 403);
  assert.equal((await put(s, other, 1)).status, 403);
  assert.equal((await s.fetch(`${URL_}/v1/box/${ID}`, { method: 'DELETE', headers: H(other) })).status, 403);
  assert.equal((await s.fetch(`${URL_}/v1/box/${ID}`)).status, 401);
  assert.equal((await s.fetch(`${URL_}/v1/box/${ID}`, { method: 'DELETE', headers: H(T1) })).status, 204);
  assert.equal((await get(T1)).status, 404);
});

test('Server: ungültige und zu große Anfragen', async () => {
  const s = fakeServer();
  assert.equal((await s.fetch(`${URL_}/`)).status, 404);
  assert.equal((await s.fetch(`${URL_}/v1/box/${ID}`, { method: 'POST', headers: H(T1), body: '{}' })).status, 405);
  assert.equal((await put(s, T1, -1)).status, 400);
  assert.equal((await put(s, T1, 0, '<script>')).status, 400);
  assert.equal((await put(s, T1, 0, 'A'.repeat(257 * 1024))).status, 413);
  assert.equal((await put(s, T1, 0, 'A'.repeat(300 * 1024))).status, 413);
  assert.equal((await put(s, T1, 0, 'A'.repeat(256 * 1024))).status, 200);
});

test('Server: CORS nur für die eigenen Adressen, Drosselung', async () => {
  const s = fakeServer();
  const pre = await s.fetch(`${URL_}/v1/box/${ID}`, { method: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
  const foreign = await s.fetch(`${URL_}/v1/box/${ID}`, { method: 'OPTIONS', headers: { origin: 'https://example.org' } });
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  const full = fakeServer({ LIMITER: { limit: async () => ({ success: false }) } });
  const res = await put(full, T1, 0);
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN, 'sonst sähe die App nur „offline“');
});

test('Server: Ungenutzte Fächer verschwinden, genutzte bleiben', async (t) => {
  const start = Date.UTC(2026, 11, 16);
  const day = 24 * 60 * 60 * 1000;
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const s = fakeServer();
  await put(s, T1, 0);
  const box = s.boxes.get(ID);
  assert.equal(box.alarm, start + KEEP_DAYS * day);
  t.mock.timers.setTime(start + 100 * day);
  await s.fetch(`${URL_}/v1/box/${ID}`, { headers: H(T1) }); // Lesen zählt als Nutzung
  t.mock.timers.setTime(start + KEEP_DAYS * day);
  await box.object.alarm();
  assert.equal(box.data.size, 1);
  assert.equal(box.alarm, start + (100 + KEEP_DAYS) * day);
  t.mock.timers.setTime(box.alarm);
  await box.object.alarm();
  assert.equal(box.data.size, 0);
});
