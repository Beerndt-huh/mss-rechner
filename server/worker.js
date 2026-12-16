// Sync-Server des MSS-Rechners (Cloudflare Worker mit einem Durable Object je Sync-Code).
//
// Er speichert je Fach nur: verschlüsselte Daten, Versionszähler, Hash des Zugangsschlüssels und das
// Datum der letzten Nutzung. Code und AES-Schlüssel verlassen die Geräte nie (src/app/sync/code.js).
//
//   GET    /v1/box/:id                → 200 { rev, data } | 404
//   PUT    /v1/box/:id { rev, data }  → 200 { rev } | 409 { rev, data } | 404
//          rev = Stand, auf dem die Änderung beruht; 0 legt das Fach an
//   DELETE /v1/box/:id                → 204
// Alle mit „Authorization: Bearer <64 Hex-Zeichen>“; falscher Schlüssel → 403.

const MAX_DATA = 256 * 1024;
const DAY = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 550; // ungenutzte Fächer werden nach rund 18 Monaten gelöscht (nicht exportieren: workerd erlaubt nur Klassen und Handler)
const TOUCH_DAYS = 7; // beim reinen Lesen höchstens einmal je Woche schreiben

const json = (status, body, headers = {}) => new Response(body === null ? null : JSON.stringify(body), {
  status, headers: { ...(body === null ? {} : { 'content-type': 'application/json' }), 'cache-control': 'no-store', ...headers },
});

function corsHeaders(request, env) {
  const origin = request.headers.get('origin');
  const allowed = String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return { vary: 'Origin' };
  return {
    vary: 'Origin',
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, PUT, DELETE',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '86400',
  };
}

async function sha256(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Liest den Text höchstens bis zur Grenze; null, wenn er länger ist. */
async function readLimited(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) return null;
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

async function handle(request, env) {
  const match = /^\/v1\/box\/([0-9a-f]{32})$/.exec(new URL(request.url).pathname);
  if (!match) return json(404, { error: 'not found' });
  if (!['GET', 'PUT', 'DELETE'].includes(request.method)) return json(405, { error: 'method' });
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return json(401, { error: 'token' });

  if (env.LIMITER) {
    const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
    if (!success) return json(429, { error: 'rate' });
  }

  let body = null;
  if (request.method === 'PUT') {
    const text = await readLimited(request, MAX_DATA + 1024);
    if (text === null) return json(413, { error: 'size' });
    try { body = JSON.parse(text); } catch { return json(400, { error: 'json' }); }
    if (!Number.isInteger(body?.rev) || body.rev < 0 || typeof body.data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(body.data)) {
      return json(400, { error: 'body' });
    }
    if (body.data.length > MAX_DATA) return json(413, { error: 'size' });
  }

  const boxes = env.JURISDICTION ? env.BOXES.jurisdiction(env.JURISDICTION) : env.BOXES;
  const answer = await boxes.get(boxes.idFromName(match[1])).fetch('https://box/', {
    method: 'POST',
    body: JSON.stringify({ method: request.method, tokenHash: await sha256(token), rev: body?.rev, data: body?.data }),
  });
  return json(answer.status, answer.status === 204 ? null : await answer.json());
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let response;
    try {
      response = await handle(request, env);
    } catch (e) {
      console.error(e?.message ?? 'error');
      response = json(503, { error: 'unavailable' });
    }
    for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
    return response;
  },
};

/** Ein Fach. Durable Objects arbeiten Anfragen an dasselbe Fach der Reihe nach ab. */
export class Box {
  constructor(ctx) {
    this.storage = ctx.storage;
  }

  async fetch(request) {
    const { method, tokenHash, rev, data } = await request.json();
    const box = await this.storage.get('box');
    // Beim Lesen eines unbekannten Fachs nichts schreiben: Sonst entstünden leere Fächer.
    if (!box && !(method === 'PUT' && rev === 0)) return json(method === 'DELETE' ? 204 : 404, method === 'DELETE' ? null : { error: 'missing' });
    if (box && box.tokenHash !== tokenHash) return json(403, { error: 'token' });

    if (method === 'DELETE') {
      await this.clear();
      return json(204, null);
    }
    const now = Date.now();
    if (method === 'GET') {
      if (now - box.used > TOUCH_DAYS * DAY) await this.write({ ...box, used: now });
      return json(200, { rev: box.rev, data: box.data });
    }
    if ((box?.rev ?? 0) !== rev) return json(409, { rev: box.rev, data: box.data });
    await this.write({ rev: rev + 1, data, tokenHash, used: now }, !box);
    return json(200, { rev: rev + 1 });
  }

  async write(box, isNew = false) {
    await this.storage.put('box', box);
    if (isNew) await this.storage.setAlarm(box.used + KEEP_DAYS * DAY);
  }

  async clear() {
    await this.storage.deleteAlarm();
    await this.storage.deleteAll();
  }

  /** Läuft nach Ablauf der Frist: löscht das Fach oder wartet weiter, wenn es inzwischen genutzt wurde. */
  async alarm() {
    const box = await this.storage.get('box');
    const until = box ? box.used + KEEP_DAYS * DAY : 0;
    if (until > Date.now()) await this.storage.setAlarm(until);
    else await this.clear();
  }
}
