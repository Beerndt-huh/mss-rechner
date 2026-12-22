// Notenverlauf: Daten und Geometrie für die kleinen Liniendiagramme (ohne DOM, testbar).
//
// Eine Reihe ist eine Liste von Punkten je Halbjahr:
//   { label: '11/2', value: 0..15 | null, estimated: bool, note?: 'nicht belegt' | 'noch offen' }
// value null heißt Lücke (die Linie bricht dort ab). estimated heißt: der Wert enthält Schätzungen;
// solche Punkte zeichnen die Ansichten hohl, die Strecken zu ihnen gestrichelt.

import { SEMESTERS } from '../core/rules.js';

export const MAX_POINTS = 15;

const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const round1 = (x) => Math.round(x * 10) / 10;

/** „8“, „7,9“ – ganze Zahlen ohne Komma, sonst eine Nachkommastelle. */
export const fmtPoints = (v) => nf1.format(round1(v));

/**
 * Schnitt je Halbjahr fürs Ergebnis. `entered` zählt nur eingetragene Punkte (wie die Tabelle),
 * `projected` dieselben Kurse samt Schätzungen. Fehlt in einem Halbjahr etwas, zeigt das Diagramm
 * den Schnitt mit Schätzungen und markiert ihn; sonst den eingetragenen.
 */
export function semesterSeries(entered, projected) {
  return SEMESTERS.map((label, i) => {
    const e = entered[i];
    const p = projected?.[i];
    if (p && p.average !== null && p.courses > (e?.courses ?? 0)) {
      return { label, value: p.average, estimated: true };
    }
    if (e && e.average !== null) return { label, value: e.average, estimated: false };
    return { label, value: null, estimated: false, note: 'noch offen' };
  });
}

/**
 * Verlauf eines Fachs: `courses` sind die Kurse aus toCoreProfile (null = nicht belegt oder ohne
 * jeden Anhaltspunkt), `estimated` die Menge „id:i“ der geschätzten Kurse.
 */
export function subjectSeries(subject, courses, estimated) {
  return SEMESTERS.map((label, i) => {
    if (!subject.taken[i]) return { label, value: null, estimated: false, note: 'nicht belegt' };
    const value = courses?.[i] ?? null;
    if (value === null) return { label, value: null, estimated: false, note: 'noch offen' };
    return { label, value, estimated: estimated.has(`${subject.id}:${i}`) };
  });
}

/**
 * Zeichenfläche: x verteilt n Punkte gleichmäßig zwischen left und width - right (je `inset` Abstand zum Rand),
 * y bildet 0..15 Punkte auf height - bottom .. top ab (15 oben).
 */
export function frame({ width, height, top = 0, right = 0, bottom = 0, left = 0, n = 4, inset = 0 }) {
  const plotW = width - left - right - 2 * inset;
  const plotH = height - top - bottom;
  const x0 = left + inset;
  return {
    width, height, top, left, right: width - right, bottom: height - bottom,
    x: (i) => round1(n > 1 ? x0 + (i * plotW) / (n - 1) : x0 + plotW / 2),
    y: (v) => round1(top + (1 - Math.min(MAX_POINTS, Math.max(0, v)) / MAX_POINTS) * plotH),
  };
}

/**
 * Punkte und Linien einer Reihe. Strecken zwischen zwei eingetragenen Werten landen in `solid`,
 * Strecken mit mindestens einem geschätzten Ende in `dashed`; Lücken unterbrechen die Linie.
 */
export function plot(series, f) {
  const dots = [];
  const solid = [];
  const dashed = [];
  let prev = null;
  series.forEach((p, i) => {
    if (p.value === null) { prev = null; return; }
    const dot = { ...p, i, x: f.x(i), y: f.y(p.value) };
    dots.push(dot);
    if (prev) (prev.estimated || dot.estimated ? dashed : solid).push(`M${prev.x} ${prev.y}L${dot.x} ${dot.y}`);
    prev = dot;
  });
  return { dots, solid: solid.join(''), dashed: dashed.join('') };
}

/** Veränderung vom ersten bis zum letzten vorhandenen Wert, oder null bei weniger als zwei Werten. */
export function change(series) {
  const xs = series.filter((p) => p.value !== null);
  if (xs.length < 2) return null;
  const from = xs[0];
  const to = xs.at(-1);
  return { from, to, delta: round1(to.value - from.value) };
}

/** „+1,5“, „−2“, „±0“ */
export function fmtDelta(d) {
  if (d === 0) return '±0';
  return `${d > 0 ? '+' : '−'}${fmtPoints(Math.abs(d))}`;
}

const unit = (v) => (round1(v) === 1 ? 'Punkt' : 'Punkte');

/**
 * Text für Screenreader: „Verlauf: 11/2 8 Punkte, 12/1 6 Punkte, 12/2 etwa 7 Punkte (geschätzt),
 * 13 nicht belegt.“
 */
export function describe(series, { title = 'Verlauf', estimatedWord = 'geschätzt' } = {}) {
  const parts = series.map((p) => {
    if (p.value === null) return `${p.label} ${p.note ?? 'noch offen'}`;
    const text = `${fmtPoints(p.value)} ${unit(p.value)}`;
    return p.estimated ? `${p.label} etwa ${text} (${estimatedWord})` : `${p.label} ${text}`;
  });
  return `${title}: ${parts.join(', ')}.`;
}
