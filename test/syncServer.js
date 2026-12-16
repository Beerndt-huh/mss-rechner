// Der echte Worker mit nachgebautem Speicher, für die Tests in Node.
import worker, { Box } from '../server/worker.js';

export const ORIGIN = 'https://beerndt-huh.github.io';

export function fakeServer(extra = {}) {
  const boxes = new Map(); // id -> { data: Map, alarm, object }
  const env = {
    ALLOWED_ORIGINS: `${ORIGIN},https://appassets.androidplatform.net`,
    BOXES: {
      idFromName: (name) => name,
      get(id) {
        if (!boxes.has(id)) {
          const slot = { data: new Map(), alarm: null };
          slot.object = new Box({
            storage: {
              get: async (k) => structuredClone(slot.data.get(k)),
              put: async (k, v) => { slot.data.set(k, structuredClone(v)); },
              deleteAll: async () => { slot.data.clear(); },
              setAlarm: async (t) => { slot.alarm = t; },
              deleteAlarm: async () => { slot.alarm = null; },
            },
          });
          boxes.set(id, slot);
        }
        const slot = boxes.get(id);
        // Wie bei Cloudflare: Anfragen an dasselbe Objekt überholen sich nicht.
        return { fetch: (url, init) => (slot.queue = (slot.queue ?? Promise.resolve()).then(() => slot.object.fetch(new Request(url, init)))) };
      },
    },
    ...extra,
  };
  const server = {
    boxes,
    requests: 0,
    offline: false,
    before: null, // wird vor jeder Anfrage aufgerufen
    fetch: async (url, init = {}) => {
      server.requests++;
      if (server.offline) throw new TypeError('offline');
      await server.before?.(url, init);
      const { cache, credentials, referrerPolicy, ...rest } = init;
      return worker.fetch(new Request(url, { ...rest, headers: { origin: ORIGIN, ...rest.headers } }), env);
    },
  };
  return server;
}
