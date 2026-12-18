// Baut eine PDF wie die Notenübersicht von Notan (dart_pdf): Type0-Schrift mit ToUnicode,
// Text als Hex-Codes, jede Tabellenzelle als Ausschnitt. Die Noten sind ausgedacht.
import { deflateSync } from 'node:zlib';

const ROW = 21.7;
const COLS = [103.1, 77.8, 77.8, 77.8, 77.8, 67.5];

export function notanPdf({ sections, block1, block2, columns = ['KL', 'SO', 'GE', 'ER'], rowsPerPage = 28 }) {
  const codes = new Map(); // Zeichen -> Code
  const code = (ch) => { if (!codes.has(ch)) codes.set(ch, codes.size + 1); return codes.get(ch); };
  const hex = (t) => [...t].map((c) => code(c).toString(16).padStart(4, '0')).join('');
  const word = (x, y, t, size = 10, font = 'F5') => `BT /${font} ${size} Tf 0 Tc ${x} ${y} Td [<${hex(t)}>]TJ ET `;
  const words = (x, y, t, size) => t.split(' ').map((w, k) => word(x + k * 20, y, w, size)).join('');

  // Zeilen als Zellen: [[text, ...]]; mehrzeilige Zellen mit „\n“.
  const rows = [];
  for (const s of sections) {
    rows.push({ cells: [`${s.hj}. Halbjahr`, ...columns, 'Durchschnitt'], widths: COLS });
    s.rows.forEach((r, k) => rows.push({ cells: [`${k + 1}|${r[0]}`, ...r.slice(1)], widths: COLS }));
  }
  const pages = [];
  for (let i = 0; i < rows.length; i += rowsPerPage) pages.push(rows.slice(i, i + rowsPerPage));
  pages.push([
    { cells: ['Block 1', ...block1.header], widths: [103.1, 80, 80, 80, 80, 80].slice(0, block1.header.length + 1) },
    ...block1.rows.map((r, k) => ({ cells: [`${k + 1}|${r[0]}`, ...r.slice(1)], widths: [103.1, 80, 80, 80, 80, 80].slice(0, r.length) })),
    { cells: ['Block 2', 'Schriftlich', 'Mündlich'], widths: [80, 180, 180] },
    ...block2.map((r) => ({ cells: [`P${r[0]}|${r[1]}`, r[2], r[3]], widths: [80, 180, 180] })),
    { cells: ['Block 1', 'Block 2', 'Insgesamt', 'Abitur'], widths: [110, 110, 110, 110] },
    { cells: ['500 / 600', '200 / 300', '700 / 900', '1,9'], widths: [110, 110, 110, 110] },
  ]);

  const contents = pages.map((page, p) => {
    let s = `0 Tr q 1 0 0 1 56.69291 750.0406 cm ${word(0, 25.9, 'Notenübersicht')}${word(0, 4.9, 'Abitur', 20)}Q `;
    s += `q 1 0 0 1 56.69291 56.69291 cm ${word(0, 2.4, '18.12.2026')}${words(205, 2.4, 'erstellt mit Notan')}${words(437, 2.4, `Seite ${p + 1} / ${pages.length}`)}Q `;
    let top = 730;
    for (const row of page) {
      const lines = Math.max(...row.cells.map((c) => String(c).split('\n').length));
      const h = ROW * (lines === 1 ? 1 : 1.55);
      let x = 56.69;
      row.cells.forEach((cell, k) => {
        const w = row.widths[k];
        const [num, text] = String(cell).includes('|') ? String(cell).split('|') : [null, String(cell)];
        s += `q ${x} ${top - h} ${w} ${h} re W n q 1 0 0 1 ${x} ${top - h} cm `;
        if (num) s += word(5, h - 13, num, 8);
        text.split('\n').forEach((line, l) => { s += words(num ? 25 : 10, h - 13 - l * 12, line); });
        s += 'Q Q ';
        x += w;
      });
      top -= h;
    }
    return s;
  });

  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const fontNum = objects.length + 1;
  add(null); // Schrift, unten gefüllt
  const pageNums = [];
  const pagesNum = add(null);
  for (const c of contents) {
    const data = deflateSync(Buffer.from(c, 'latin1'));
    const cNum = add({ dict: `<</Filter/FlateDecode/Length ${data.length}>>`, data });
    pageNums.push(add({ dict: `<</Type/Page/Resources<</Font<</F5 ${fontNum} 0 R>>>>/Parent ${pagesNum} 0 R/MediaBox[0 0 595 842]/Contents ${cNum} 0 R>>` }));
  }
  const cmap = `begincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${codes.size} beginbfchar\n${[...codes]
    .map(([ch, c]) => `<${c.toString(16).padStart(4, '0')}> <${ch.codePointAt(0).toString(16).padStart(4, '0').toUpperCase()}>`).join('\n')}\nendbfchar\nendcmap`;
  const cmapData = deflateSync(Buffer.from(cmap, 'latin1'));
  const cmapNum = add({ dict: `<</Filter/FlateDecode/Length ${cmapData.length}>>`, data: cmapData });
  objects[fontNum - 1] = { dict: `<</Type/Font/Subtype/Type0/Encoding/Identity-H/BaseFont/Roboto-Regular/ToUnicode ${cmapNum} 0 R>>` };
  objects[pagesNum - 1] = { dict: `<</Type/Pages/Kids[${pageNums.map((n) => `${n} 0 R`).join(' ')}]/Count ${pageNums.length}>>` };
  const catalog = add({ dict: `<</Type/Catalog/Pages ${pagesNum} 0 R>>` });

  const parts = [Buffer.from('%PDF-1.5\n% https://github.com/DavBfr/dart_pdf\n', 'latin1')];
  objects.forEach((o, k) => {
    parts.push(Buffer.from(`${k + 1} 0 obj\n${o.dict}`, 'latin1'));
    if (o.data) parts.push(Buffer.from('stream\n', 'latin1'), o.data, Buffer.from('\nendstream', 'latin1'));
    parts.push(Buffer.from('\nendobj\n', 'latin1'));
  });
  parts.push(Buffer.from(`trailer\n<</Root ${catalog} 0 R>>\n%%EOF\n`, 'latin1'));
  return new Uint8Array(Buffer.concat(parts));
}

/** Ausgedachte Noten in der Form der Notan-Tabellen (5 Halbjahre, das erste ist 11/1). */
export function sampleNotan() {
  const none = ['-', '-', '-', '-'];
  return {
    sections: [
      { hj: 1, rows: [['Mathematik (2x)', ...none, '11 (-)'], ['Deutsch (2x)', ...none, '10 (-)'], ['Biologie', ...none, '9 (-)'], ['Sport', ...none, '12 (-)'], ['Sozialkunde', ...none, '8 (-)']] },
      { hj: 2, rows: [
        ['Mathematik (2x)', '10 / 12', '11 / 13 / 9 /\n14 / 12', '-', '-', '11 (11,40)'],
        ['Deutsch (2x)', '9', '8 / 12', '-', '-', '9 (9,33)'],
        ['Biologie', '7', '6 / 10 (0,5x) / 8', '-', '-', '8 (7,58)'],
        ['Sport', '12 / 14', '-', '-', '-', '13 (13,00)'],
        ['Sozialkunde', '-', '-', '-', '-', '10 (-)'],
      ] },
      { hj: 3, rows: [
        ['Mathematik (2x)', '13', '12 / 14', '-', '-', '13 (12,89)'],
        ['Deutsch (2x)', '11', '10 / 9', '-', '-', '10 (10,33)'],
        ['Biologie', '8', '9', '-', '-', '9 (8,67)'],
        ['Sport', '11', '-', '-', '-', '11 (11,00)'],
        ['Sozialkunde', '-', '-', '7', '9', '8 (8,00)'],
      ] },
      { hj: 4, rows: [
        ['Mathematik (2x)', '14', '13', '-', '-', '14 (13,33)'],
        ['Deutsch (2x)', '10', '11', '-', '-', '11 (10,67)'],
        ['Biologie', '9', '8', '-', '-', '8 (8,33)'],
        ['Sozialkunde', '-', '-', '-', '-', '9 (-)'],
      ] },
      { hj: 5, rows: [
        ['Mathematik (2x)', '12', '14', '-', '-', '13,33'],
        ['Deutsch (2x)', '-', '-', '-', '-', '-'],
        ['Biologie', '10', '-', '-', '-', '10,00'],
        ['Sozialkunde', '-', '-', '-', '11', '11,00'],
      ] },
    ],
    block1: { header: ['1. HJ', '2. HJ', '3. HJ', '4. HJ', '5. HJ'], rows: [['Mathematik (2x)', '(11)', '11', '13', '14', '13']] },
    block2: [[1, 'Mathematik', '12', '-'], [2, 'Deutsch', '-', '-'], [3, 'Englisch', '-', '-'], [4, 'Sozialkunde', '-', '10']],
  };
}
