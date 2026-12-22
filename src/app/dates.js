// Prüfungstermine: Prüfen, Countdown und Kalenderdatei (reine Funktionen, ohne DOM, testbar).
//
// state.dates = { [Schlüssel]: { date: 'JJJJ-MM-TT', time: null|'HH:MM', note: '', name?: '' } }
//   Schlüssel 'w:<Fach-ID>' schriftliche, 'o:<Fach-ID>' mündliche Prüfung, 'x:<ID>' eigener Termin (mit name).
//
// Daten sind Kalendertage ohne Zeitzone. Sie werden nie über Date-Objekte in UTC umgerechnet, sonst
// rutscht „2027-01-18“ je nach Zeitzone auf den Vortag; Abstände zählen ganze Kalendertage.

export const MAX_DATES = 40;
const NAME_MAX = 40;
const NOTE_MAX = 40;

export const KIND = { WRITTEN: 'w', ORAL: 'o', OWN: 'x' };
const KIND_LABEL = { w: 'schriftlich', o: 'mündlich' };

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** 'JJJJ-MM-TT' -> [j, m, t], wenn es den Tag gibt, sonst null. */
export function parseDate(text) {
  const m = typeof text === 'string' ? DATE_RE.exec(text) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return [y, mo, d];
}

export const isTime = (t) => typeof t === 'string' && TIME_RE.test(t);

/** Heutiger Tag in der Zeitzone des Geräts als 'JJJJ-MM-TT'. */
export function todayIso(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Tage von a bis b (beide 'JJJJ-MM-TT'), nach Kalendertagen; Sommerzeit spielt keine Rolle. */
export function daysBetween(a, b) {
  const day = (s) => { const [y, m, d] = parseDate(s); return Date.UTC(y, m - 1, d) / 86400000; };
  return day(b) - day(a);
}

/** Verschiebt einen Tag um n Kalendertage. */
export function addDays(iso, n) {
  const [y, m, d] = parseDate(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

/** „Mo, 18. Jan.“ */
export function formatDate(iso) {
  const [y, m, d] = parseDate(iso);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]}, ${d}. ${MONTHS[m - 1]}`;
}

/** „8:00 Uhr“ */
export const formatTime = (t) => `${Number(t.slice(0, 2))}:${t.slice(3)} Uhr`;

/** „heute“, „morgen“, „in 23 Tagen“, „gestern“, „vor 3 Tagen“ */
export function relativeDays(n) {
  if (n === 0) return 'heute';
  if (n === 1) return 'morgen';
  if (n === -1) return 'gestern';
  return n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
}

const text = (t, max) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * Prüft gespeicherte Termine. Termine zu Fächern, die es nicht (mehr) gibt, und eigene ohne Namen
 * fallen weg, ebenso alles ohne gültiges Datum.
 */
export function normalizeDates(raw, subjectIds) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, e] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_DATES) break;
    if (!e || typeof e !== 'object' || !parseDate(e.date)) continue;
    const kind = key.slice(0, 2);
    const id = key.slice(2);
    const entry = { date: e.date, time: isTime(e.time) ? e.time : null, note: text(e.note, NOTE_MAX) };
    if (kind === 'w:' || kind === 'o:') {
      if (!subjectIds.has(id)) continue;
    } else if (kind === 'x:' && id) {
      entry.name = text(e.name, NAME_MAX);
      if (!entry.name) continue;
    } else continue;
    out[key] = entry;
  }
  return out;
}

/** Entfernt die Termine eines gelöschten Fachs. */
export function dropSubjectDates(dates, subjectId) {
  delete dates[`w:${subjectId}`];
  delete dates[`o:${subjectId}`];
}

/**
 * Die Prüfungen, für die es einen Termin geben kann, nach Prüfungsnummer: schriftlich und mündlich
 * (freiwillig) in PF 1–3, mündlich in PF 4 und 5. numbers kommt aus examNumbers(state).
 */
export function examSlots(state, numbers) {
  const slots = [];
  for (const s of state.subjects) {
    const no = numbers.get(s.id);
    if (!no) continue;
    if (no <= 3) slots.push({ key: `w:${s.id}`, no, kind: KIND.WRITTEN, name: s.name, label: `${s.name} schriftlich` });
    slots.push({ key: `o:${s.id}`, no, kind: KIND.ORAL, name: s.name, label: `${s.name} mündlich`, optional: no <= 3 });
  }
  return slots.sort((a, b) => a.no - b.no || (a.kind === b.kind ? 0 : a.kind === KIND.WRITTEN ? -1 : 1));
}

/**
 * Alle eingetragenen Termine, die gerade gelten (Prüfungen nur, solange das Fach Prüfungsfach ist),
 * nach Datum und Uhrzeit sortiert: [{ key, kind, label, date, time, note, days, exam }].
 */
export function datedEntries(state, numbers, today) {
  const dates = state.dates ?? {};
  const list = [];
  for (const slot of examSlots(state, numbers)) {
    const e = dates[slot.key];
    if (e) list.push({ key: slot.key, kind: slot.kind, label: slot.label, exam: true, ...e });
  }
  for (const [key, e] of Object.entries(dates)) {
    if (key.startsWith('x:')) list.push({ key, kind: KIND.OWN, label: e.name, exam: false, ...e });
  }
  for (const x of list) x.days = daysBetween(today, x.date);
  return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    || (a.time ?? '').localeCompare(b.time ?? '') || a.label.localeCompare(b.label, 'de'));
}

/** Teilt in kommende (ab heute) und vergangene Termine; vergangene neueste zuerst. */
export function splitEntries(entries) {
  return {
    upcoming: entries.filter((x) => x.days >= 0),
    past: entries.filter((x) => x.days < 0).reverse(),
  };
}

/** „(Mo, 18. Jan., 8:00 Uhr)“ ohne Klammern */
export const whenText = (x) => `${formatDate(x.date)}${x.time ? `, ${formatTime(x.time)}` : ''}`;

/** „Nächste Prüfung: Deutsch schriftlich in 23 Tagen (Mo, 18. Jan.)“ */
export function countdownText(x) {
  return `${x.exam ? 'Nächste Prüfung' : 'Nächster Termin'}: ${x.label} ${relativeDays(x.days)} (${whenText(x)})`;
}

// ---------- Kalenderdatei (RFC 5545) ----------

export const ICS_NAME = 'abitur-termine.ics';

/** Escape für Textwerte. */
const icsText = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Zeilen über 75 Byte werden umgebrochen, ohne ein UTF-8-Zeichen zu zerteilen. */
function fold(line) {
  const enc = new TextEncoder();
  const parts = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; size = 0; }
    cur += ch;
    size += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const compact = (iso) => iso.replaceAll('-', '');
const stampUtc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Ungefähre Dauer, damit der Kalender einen Block zeigt: schriftlich Leistungsfach rund 4–5 Stunden.
const DURATION = { w: 'PT4H', o: 'PT30M', x: 'PT1H' };

/**
 * Baut eine .ics-Datei aus datedEntries(...). Termine ohne Uhrzeit werden ganztägig; mit Uhrzeit gilt
 * die Ortszeit des Geräts, das die Datei öffnet (keine Zeitzone), was für Schulen in Deutschland passt.
 */
export function buildIcs(entries, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MSS-Rechner//Pruefungstermine//DE', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', 'X-WR-CALNAME:Abitur',
  ];
  for (const x of entries) {
    const uid = `${x.key.replace(/[^\w-]/g, '-')}@mss-rechner`;
    lines.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stampUtc(now)}`);
    if (x.time) {
      lines.push(`DTSTART:${compact(x.date)}T${x.time.replace(':', '')}00`, `DURATION:${DURATION[x.kind]}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(x.date)}`, `DTEND;VALUE=DATE:${compact(addDays(x.date, 1))}`,
        'TRANSP:TRANSPARENT');
    }
    lines.push(`SUMMARY:${icsText(x.exam ? `Abitur: ${x.label}` : x.label)}`);
    if (x.note) lines.push(`DESCRIPTION:${icsText(x.note)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
