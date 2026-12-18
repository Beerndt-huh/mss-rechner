// Übernahme aus einer Notenübersicht von Notan (PDF). Ohne DOM, testbar.
//
// Notan druckt je Halbjahr eine Tabelle „n. Halbjahr | <Abkürzungen der Notenarten> | Durchschnitt“,
// dann „Block 1“ (Punkte je Halbjahr) und „Block 2“ (P1–P5 mit schriftlich und mündlich).
// Im Durchschnitt steht „14 (13,53)“ für 14 Zeugnispunkte bei einem Schnitt von 13,53 oder nur „14,33“,
// solange das Halbjahr offen ist. Die Abkürzungen legt man in Notan selbst fest.

import { readPdf } from './pdf.js';
import { emptyState, makeSubject, normalize, newId, OTHER_PARTS } from './state.js';
import { findInCatalog } from './catalog.js';
import { AREA, LEVEL, SEMESTERS } from '../core/rules.js';

const clean = (t) => t.replace(/\s+/g, ' ').trim();

/** Zellen einer Seite, nach Zeilen geordnet: [[{ x, text }]] von oben nach unten. */
function rowsOf(items) {
  const cells = new Map();
  for (const it of items) {
    if (!it.clip) continue;
    const c = it.clip;
    const key = `${c.x.toFixed(1)}|${c.y.toFixed(1)}|${c.w.toFixed(1)}|${c.h.toFixed(1)}`;
    if (!cells.has(key)) cells.set(key, { x: c.x, top: c.y + c.h, items: [] });
    cells.get(key).items.push(it);
  }
  const rows = new Map();
  for (const cell of cells.values()) {
    // Laufende Nummer der Zeile (kleinere Schrift) gehört nicht zum Namen.
    const main = Math.max(...cell.items.map((i) => i.size));
    const words = cell.items
      .filter((i, k) => !(k === 0 && i.size < main - 0.5 && /^\d+$/.test(i.text.trim())))
      .sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x));
    const top = Math.round(cell.top * 2) / 2;
    const key = [...rows.keys()].find((t) => Math.abs(t - top) < 1.5) ?? top;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ x: cell.x, text: clean(words.map((w) => w.text).join(' ')) });
  }
  return [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, cs]) => cs.sort((a, b) => a.x - b.x));
}

const point = (t) => (/^\d{1,2}$/.test(t) && Number(t) <= 15 ? Number(t) : null);
const decimal = (t) => (/^\d{1,2}(,\d+)?$/.test(t) ? Number(t.replace(',', '.')) : null);

/** „14 / 10 (0,5x) / 12“ -> [{ p: 14, w: 1 }, { p: 10, w: 0.5 }, { p: 12, w: 1 }] */
function grades(text) {
  if (!text || text === '-') return [];
  return text.split('/').map((t) => {
    const m = /^(\d{1,2})(?:\s*\((\d+(?:,\d+)?)x\))?$/.exec(t.trim());
    if (!m || Number(m[1]) > 15) return null;
    return { p: Number(m[1]), w: m[2] ? Number(m[2].replace(',', '.')) : 1 };
  }).filter(Boolean);
}

/**
 * Liest die Tabellen aus den Seiten (readPdf).
 * @returns {{ total, columns: string[], subjects: Map, exams: Array, sections: number[] }}
 */
export function parseNotanPages(pages) {
  const all = pages.flatMap((p) => p.map((i) => i.text)).join(' ');
  if (!/Notan/.test(all)) throw new Error('Die PDF kommt nicht aus Notan. Exportiere in Notan die Notenübersicht als PDF.');
  const subjects = new Map(); // Name -> { name, doubled, sems: Map<hj, { points, avg, cols }> }
  const exams = [];
  const columns = [];
  const sections = [];
  let total = 0;
  let mode = null; // { kind: 'hj', hj, cols } | { kind: 'block1' } | { kind: 'block2' } | null
  const subject = (raw) => {
    const doubled = /\(2x\)\s*$/.test(raw);
    const name = clean(raw.replace(/\(2x\)\s*$/, ''));
    if (!subjects.has(name)) subjects.set(name, { name, doubled: false, sems: new Map() });
    const s = subjects.get(name);
    s.doubled ||= doubled;
    return s;
  };
  for (const row of pages.flatMap(rowsOf)) {
    const first = row[0]?.text ?? '';
    const hj = /^(\d+)\. Halbjahr$/.exec(first);
    if (hj) {
      const cols = row.slice(1, -1).map((c) => c.text);
      for (const c of cols) if (!columns.includes(c)) columns.push(c);
      mode = { kind: 'hj', hj: Number(hj[1]), cols };
      sections.push(mode.hj);
      continue;
    }
    if (/^Block 1$/.test(first) && row.length > 1) {
      if (row.slice(1).every((c) => /^\d+\. HJ$/.test(c.text))) { total = row.length - 1; mode = { kind: 'block1' }; continue; }
      mode = null; // Zusammenfassung „Block 1 | Block 2 | Insgesamt | Abitur“
      continue;
    }
    if (/^Block 2$/.test(first)) { mode = { kind: 'block2' }; continue; }
    if (!mode) continue;
    if (mode.kind === 'hj' && row.length === mode.cols.length + 2) {
      const s = subject(first);
      const last = row.at(-1).text;
      const full = /^(\d{1,2}) \((?:[\d,]+|-)\)$/.exec(last);
      const cols = {};
      mode.cols.forEach((c, k) => { cols[c] = grades(row[k + 1].text); });
      s.sems.set(mode.hj, { points: full ? point(full[1]) : null, avg: full ? null : decimal(last), cols });
    } else if (mode.kind === 'block2') {
      const m = /^P(\d)\s+(.+)$/.exec(first);
      if (m && row.length >= 3) {
        exams.push({ no: Number(m[1]), name: clean(m[2]), written: point(row[1].text), oral: point(row[2].text) });
      }
    }
  }
  if (!subjects.size) throw new Error('In der PDF stehen keine Halbjahre. Exportiere in Notan die Notenübersicht.');
  return { total: Math.max(total, ...sections), columns, subjects, exams, sections: [...new Set(sections)] };
}

export async function readNotan(bytes) {
  return parseNotanPages(await readPdf(bytes));
}

// ---------- Zuordnung ----------

const ALIASES = {
  mathe: 'Mathematik', bio: 'Biologie', kunst: 'Bildende Kunst', bk: 'Bildende Kunst',
  'evangelische religion': 'Ev. Religion', 'ev. religion': 'Ev. Religion', 'ev religion': 'Ev. Religion',
  'katholische religion': 'Kath. Religion', 'kath. religion': 'Kath. Religion', 'kath religion': 'Kath. Religion',
  ds: 'Darstellendes Spiel', ek: 'Erdkunde', sk: 'Sozialkunde',
};
const KEYWORDS = [
  [/deutsch/i, AREA.GERMAN],
  [/englisch|franz|latein|spanisch|italien|russisch|griechisch|japanisch|chinesisch|türkisch|polnisch|hebräisch/i, AREA.LANGUAGE],
  [/mathe/i, AREA.MATH],
  [/informatik/i, AREA.CS],
  [/bio|chemie|physik|naturw/i, AREA.SCIENCE],
  [/geschichte|erdkunde|sozialkunde|gemeinschaftskunde|^gke?$|politik|wirtschaft|geo/i, AREA.SOCIAL],
  [/relig|ethik/i, AREA.RELIGION],
  [/kunst|musik|darstellend|theater/i, AREA.ARTS],
  [/sport/i, AREA.SPORT],
];

/** Fachname wie im Rechner und Art des Fachs; known: false, wenn die Art nur geraten ist. */
export function guessSubject(name) {
  const catalogName = ALIASES[name.toLowerCase()] ?? name;
  const item = findInCatalog(catalogName);
  if (item) return { name: item.name, area: item.area, known: true };
  const hit = KEYWORDS.find(([re]) => re.test(name));
  return { name, area: hit ? hit[1] : AREA.OTHER, known: false };
}

/** Wohin die Spalten gehören: 'exams', ein Teil der anderen Leistungen, 'new' (eigener Teil) oder 'skip'. */
export function defaultColumns(columns) {
  const map = {};
  const exam = columns.find((c) => /^K[LA]$/i.test(c)) ?? columns[0];
  for (const c of columns) {
    if (c === exam) map[c] = 'exams';
    else if (/^SO$/i.test(c)) map[c] = 'misc';
    else if (/^(MÜ|MU|MDL|M)$/i.test(c)) map[c] = 'oral';
    else if (/^HÜ$|^HU$/i.test(c)) map[c] = 'hue';
    else map[c] = 'new';
  }
  return map;
}

/** Welche Notan-Halbjahre zu welchen Halbjahren hier gehören: hj -> 0..3 (11/2 … 13). */
export function semesterMap(total) {
  const offset = Math.max(0, total - SEMESTERS.length); // bei 5 Halbjahren ist das erste 11/1
  const map = new Map();
  for (let hj = offset + 1; hj <= total; hj++) map.set(hj, hj - offset - 1);
  return map;
}

/**
 * Baut aus der gelesenen PDF Fächer für den Rechner.
 * @param choices { columns: { [Abk.]: Ziel }, areas: { [Name]: area } }
 * @returns {{ state, notes: string[] }}
 */
export function buildImport(parsed, choices = {}) {
  const columns = { ...defaultColumns(parsed.columns), ...choices.columns };
  const semesters = semesterMap(parsed.total);
  const examByName = new Map(parsed.exams.map((e) => [e.name.toLowerCase(), e]));
  const state = emptyState();
  const notes = [];
  let weighted = 0;
  let sportMoved = false;
  for (const raw of parsed.subjects.values()) {
    const g = guessSubject(raw.name);
    const area = choices.areas?.[raw.name] ?? g.area;
    const s = makeSubject({ name: g.name, area });
    const exam = examByName.get(raw.name.toLowerCase()) ?? examByName.get(g.name.toLowerCase());
    if (exam && exam.no <= 3) s.level = LEVEL.LF;
    else if (!parsed.exams.length && raw.doubled) s.level = LEVEL.LF;
    if (exam && exam.no >= 4) s.exam = exam.no;
    s.taken = [false, false, false, false];
    const newParts = new Map();
    for (const [hj, sem] of raw.sems) {
      const i = semesters.get(hj);
      if (i === undefined) continue;
      s.taken[i] = true;
      s.points[i] = sem.points;
      const d = s.details[i];
      for (const [col, list] of Object.entries(sem.cols)) {
        let target = columns[col] ?? 'skip';
        if (target === 'skip' || !list.length) continue;
        weighted += list.filter((x) => x.w !== 1).length;
        if (target === 'exams' && area === AREA.SPORT && s.level === LEVEL.GF) { target = 'misc'; sportMoved = true; }
        if (target === 'exams') { d.exams.push(...list.map((x) => x.p)); continue; }
        if (target === 'new') {
          if (!newParts.has(col)) newParts.set(col, { id: newId(), name: col });
          target = newParts.get(col).id;
        }
        for (const x of list) { d.others.push(x.p); d.kinds.push(target); }
      }
    }
    s.otherParts = [...newParts.values()];
    state.subjects.push(s);
    if (exam && (exam.written !== null || exam.oral !== null)) {
      state.exams[s.id] = { written: exam.no <= 3 ? exam.written : null, oral: exam.oral };
    }
  }
  // Leistungsfächer zuerst, in der Reihenfolge P1–P3; dann wie in Notan.
  const rank = (s) => parsed.exams.find((e) => guessSubject(e.name).name === s.name || e.name === s.name)?.no ?? 9;
  state.subjects.sort((a, b) => (a.level === b.level ? 0 : a.level === LEVEL.LF ? -1 : 1) || (a.level === LEVEL.LF ? rank(a) - rank(b) : 0));
  const skipped = [...semesters.keys()].length < parsed.total;
  if (skipped) notes.push(`Das 1. Halbjahr aus Notan (11/1) zählt nicht zur Qualifikationsphase und wird nicht übernommen.`);
  if (weighted) notes.push(`${weighted === 1 ? 'Eine Note hat' : `${weighted} Noten haben`} in Notan ein eigenes Gewicht (z. B. 0,5x). Hier zählt ${weighted === 1 ? 'sie' : 'jede'} wie eine normale Note.`);
  if (sportMoved) notes.push('Im Grundfach Sport gibt es keine Kursarbeiten; diese Noten kommen dort zu „Sonstiges“.');
  if (!parsed.exams.length) notes.push('Die PDF nennt keine Prüfungsfächer. Prüf unter „Fächer“ deine Leistungsfächer und dein 4. Prüfungsfach.');
  notes.push('Facharbeit und Besondere Lernleistung stehen nicht in der PDF; trag sie bei Bedarf unter „Fächer“ ein.');
  return { state: normalize(state), notes };
}

/** Übernimmt Punkte, Einzelnoten und Prüfungen in gleichnamige Fächer; neue Fächer kommen dazu. */
export function mergeImport(current, imported, parsed) {
  const next = structuredClone(current);
  const covered = new Set(semesterMap(parsed.total).values());
  for (const s of imported.subjects) {
    const mine = next.subjects.find((x) => x.name.toLowerCase() === s.name.toLowerCase());
    if (!mine) {
      next.subjects.push(s);
      if (imported.exams[s.id]) next.exams[s.id] = imported.exams[s.id];
      continue;
    }
    for (const p of s.otherParts) if (!mine.otherParts.some((x) => x.name === p.name)) mine.otherParts.push(p);
    const partId = (id) => {
      const p = s.otherParts.find((x) => x.id === id);
      return p ? mine.otherParts.find((x) => x.name === p.name).id : id;
    };
    for (const i of covered) {
      if (!s.taken[i]) continue;
      mine.taken[i] = true;
      if (s.points[i] !== null) mine.points[i] = s.points[i];
      const d = s.details[i];
      mine.details[i] = { exams: [...d.exams], others: [...d.others], kinds: d.kinds.map(partId) };
    }
    if (imported.exams[s.id]) next.exams[mine.id] = imported.exams[s.id];
  }
  return normalize(next);
}

export const PART_CHOICES = [
  { value: 'exams', label: 'Kursarbeiten' },
  ...OTHER_PARTS.map((p) => ({ value: p.id, label: `Andere: ${p.name}` })),
  { value: 'new', label: 'Andere: eigener Teil' },
  { value: 'skip', label: 'nicht übernehmen' },
];
