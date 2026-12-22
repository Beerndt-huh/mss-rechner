// Notenverlauf als kleines SVG-Liniendiagramm. Daten und Geometrie kommen aus chart.js.

import { h, svg, fmt1 } from '../dom.js';
import { frame, plot, describe, change, fmtDelta, fmtPoints } from '../chart.js';
import { LOW_BELOW } from '../../core/rules.js';

// Linien an den Notengrenzen: 5 = 4,0 … 14 = 1,0 (Note = (17 − Punkte) / 3).
const GRID = [0, 5, 8, 11, 14];
const gradeOf = (p) => fmt1((17 - p) / 3);

/**
 * Großes Diagramm mit Achsen (Punkte links, Noten rechts) und Unterkurs-Band.
 * options.values: Zahlen an die Punkte schreiben; options.title: Anfang des Screenreader-Texts.
 */
export function trendChart(series, { title = 'Verlauf', values = false, height = 150, estimatedWord } = {}) {
  const width = 320;
  const f = frame({ width, height, top: values ? 22 : 18, right: 30, bottom: 22, left: 28, inset: 16 });
  const { dots, solid, dashed } = plot(series, f);
  const low = f.y(LOW_BELOW);
  return svg('svg', {
    class: 'trend', viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': describe(series, { title, estimatedWord }),
  },
    svg('rect', { class: 'trend-low', x: f.left, y: low, width: f.right - f.left, height: f.bottom - low }),
    svg('text', { class: 'trend-low-label', x: f.right - 4, y: f.bottom - 4, 'text-anchor': 'end' }, 'Unterkurs'),
    GRID.map((p) => svg('line', { class: p === 0 ? 'trend-base' : 'trend-grid', x1: f.left, x2: f.right, y1: f.y(p), y2: f.y(p) })),
    GRID.map((p) => svg('text', { class: 'trend-tick', x: f.left - 6, y: f.y(p) + 3.5, 'text-anchor': 'end' }, String(p))),
    GRID.filter((p) => p > 0).map((p) => svg('text', { class: 'trend-tick', x: f.right + 5, y: f.y(p) + 3.5 }, gradeOf(p))),
    svg('text', { class: 'trend-head', x: f.left - 6, y: 9, 'text-anchor': 'end' }, 'Pkt.'),
    svg('text', { class: 'trend-head', x: f.right + 5, y: 9 }, 'Note'),
    series.map((p, i) => svg('text', { class: 'trend-tick', x: f.x(i), y: height - 6, 'text-anchor': 'middle' }, p.label)),
    marks(dots, solid, dashed, { r: 4.5, values, top: f.top }),
  );
}

/** Winziger Verlauf ohne Achsen, z. B. in einer Tabellenzeile. */
export function sparkline(series, { title = 'Verlauf' } = {}) {
  const width = 72;
  const height = 26;
  const f = frame({ width, height, top: 4, right: 4, bottom: 4, left: 4 });
  const { dots, solid, dashed } = plot(series, f);
  return svg('svg', {
    class: 'trend spark', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img',
    'aria-label': describe(series, { title }),
  },
    svg('line', { class: 'trend-grid', x1: f.left, x2: f.right, y1: f.y(LOW_BELOW), y2: f.y(LOW_BELOW) }),
    marks(dots, solid, dashed, { r: 2.5 }));
}

function marks(dots, solid, dashed, { r, values = false, top = 0 }) {
  return [
    solid ? svg('path', { class: 'trend-line', d: solid }) : null,
    dashed ? svg('path', { class: 'trend-line est', d: dashed }) : null,
    dots.map((d) => svg('g', { class: `trend-point${d.estimated ? ' est' : ''}` },
      svg('title', null, `${d.label}: ${d.estimated ? 'etwa ' : ''}${fmtPoints(d.value)} Punkte${d.estimated ? ' (geschätzt)' : ''}`),
      svg('circle', { class: 'trend-hit', cx: d.x, cy: d.y, r: r + 8 }),
      svg('circle', { class: 'trend-dot', cx: d.x, cy: d.y, r }),
      values ? svg('text', {
        class: 'trend-value', x: d.x, y: d.y - r - 5 < top - 6 ? d.y + r + 13 : d.y - r - 5, 'text-anchor': 'middle',
      }, fmtPoints(d.value)) : null)),
  ];
}

/** Legende für hohle Punkte, nur wenn es welche gibt. */
export function trendLegend(series, estimatedText = 'mit Schätzungen') {
  if (!series.some((p) => p.estimated && p.value !== null)) return null;
  const dot = (est) => svg('svg', { class: 'trend legend-dot', viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': 'true' },
    svg('g', { class: `trend-point${est ? ' est' : ''}` }, svg('circle', { class: 'trend-dot', cx: 6, cy: 6, r: 4 })));
  return h('p', { class: 'legend small trend-legend', 'aria-hidden': 'true' },
    h('span', null, dot(false), ' eingetragen'),
    h('span', null, dot(true), ` ${estimatedText}`));
}

/** „Von 11/2 bis 13: +1,5 Punkte“ oder null. */
export function trendChange(series) {
  const c = change(series);
  if (!c) return null;
  const est = c.from.estimated || c.to.estimated;
  return h('p', { class: 'small trend-change' },
    `Von ${c.from.label} bis ${c.to.label}: `,
    h('strong', null, `${fmtDelta(c.delta)} ${Math.abs(c.delta) === 1 ? 'Punkt' : 'Punkte'}`),
    est ? h('span', { class: 'muted' }, ' (mit Schätzungen)') : null);
}
