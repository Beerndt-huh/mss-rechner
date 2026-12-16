// Prüft einen laufenden Sync-Server: node server/check.mjs https://mss-sync.<name>.workers.dev
// Legt ein zufälliges Fach an und löscht es wieder.
import assert from 'node:assert/strict';
import { createCode, deriveKeys, encrypt, decrypt } from '../src/app/sync/code.js';

const url = process.argv[2].replace(/\/$/, '');
const origin = 'https://beerndt-huh.github.io';

// Ein frisch veröffentlichter Server braucht manchmal ein paar Minuten, bis seine Adresse antwortet.
for (let i = 0; ; i++) {
  try {
    const r = await fetch(`${url}/`);
    if (r.status === 404 && (await r.json()).error === 'not found') break;
    throw new Error(`Status ${r.status}`);
  } catch (e) {
    if (i >= 60) throw e;
    await new Promise((ok) => setTimeout(ok, 5000));
  }
}

const k = await deriveKeys(await createCode());
const box = async (method, body, token = k.token) => {
  const r = await fetch(`${url}/v1/box/${k.id}`, {
    method, headers: { origin, authorization: `Bearer ${token}` }, body: body && JSON.stringify(body),
  });
  return { status: r.status, cors: r.headers.get('access-control-allow-origin'), body: r.status === 204 ? null : await r.json() };
};

const missing = await box('GET');
assert.equal(missing.status, 404, JSON.stringify(missing));
assert.equal(missing.cors, origin);
const data = await encrypt(k, { probe: 'ä'.repeat(50000) });
assert.deepEqual(await box('PUT', { rev: 0, data }), { status: 200, cors: origin, body: { rev: 1 } });
try {
  const got = await box('GET');
  assert.equal(got.body.rev, 1);
  assert.equal((await decrypt(k, got.body.data)).probe.length, 50000);
  assert.equal((await box('GET', null, 'f'.repeat(64))).status, 403);
  // Zwei Geräte gleichzeitig: genau eines gewinnt.
  const both = await Promise.all([box('PUT', { rev: 1, data }), box('PUT', { rev: 1, data })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await box('PUT', { rev: 2, data: 'A'.repeat(300 * 1024) })).status, 413);
} finally {
  assert.equal((await box('DELETE')).status, 204);
}
assert.equal((await box('GET')).status, 404);
console.log(`Server in Ordnung: ${url}`);
