// Sync-Code und Verschlüsselung (WebCrypto, ohne DOM, testbar).
//
// Der Code ist das einzige Geheimnis: 26 zufällige Zeichen (130 Bit) plus 2 Prüfzeichen. Daraus leitet
// jedes Gerät per HKDF drei Werte ab: die Nummer des Fachs auf dem Server (id), den Zugangsschlüssel
// (token) und den Schlüssel für AES-GCM. Der Server bekommt nur id und token zu sehen, nie den Code
// oder den AES-Schlüssel; aus id und token lässt sich beides nicht berechnen.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford Base32: ohne I, L, O, U
const SECRET_LENGTH = 26;
const CODE_LENGTH = SECRET_LENGTH + 2;
const PAD = 2048; // Klartext auf Vielfache auffüllen, damit die Länge wenig verrät

const utf8 = new TextEncoder();

async function checksum(secret) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(`mss-rechner code ${secret}`)));
  return ALPHABET[hash[0] & 31] + ALPHABET[hash[1] & 31];
}

export async function createCode() {
  const secret = [...crypto.getRandomValues(new Uint8Array(SECRET_LENGTH))].map((b) => ALPHABET[b & 31]).join('');
  return secret + await checksum(secret);
}

/** Vierergruppen zum Ablesen: „ABCD-EFGH-…“ */
export const formatCode = (code) => code.match(/.{1,4}/g).join('-');

/** Liest einen eingetippten Code (Groß/klein, Leerzeichen, O statt 0 sind egal); null, wenn er nicht stimmt. */
export async function parseCode(text) {
  const code = String(text).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== CODE_LENGTH || [...code].some((c) => !ALPHABET.includes(c))) return null;
  const secret = code.slice(0, SECRET_LENGTH);
  return code.slice(SECRET_LENGTH) === await checksum(secret) ? code : null;
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function deriveKeys(code) {
  const base = await crypto.subtle.importKey('raw', utf8.encode(code.slice(0, SECRET_LENGTH)), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const params = (purpose) => ({
    name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8.encode(`mss-rechner sync v1 ${purpose}`),
  });
  const bits = async (purpose, n) => new Uint8Array(await crypto.subtle.deriveBits(params(purpose), base, n));
  return {
    id: hex(await bits('id', 128)),
    token: hex(await bits('token', 256)),
    key: await crypto.subtle.deriveKey(params('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  };
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function encrypt(keys, value) {
  const plain = utf8.encode(JSON.stringify(value));
  const padded = new Uint8Array(Math.ceil(plain.length / PAD) * PAD).fill(32); // Leerzeichen stören JSON nicht
  padded.set(plain);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(keys.id) }, keys.key, padded));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64(out);
}

/** Wirft einen Fehler, wenn die Daten verändert wurden oder nicht zum Code gehören. */
export async function decrypt(keys, text) {
  const bytes = fromBase64(text);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: utf8.encode(keys.id) }, keys.key, bytes.subarray(12));
  return JSON.parse(new TextDecoder().decode(plain));
}
