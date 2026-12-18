// Liest Text aus einfachen PDFs, wie sie Notan erzeugt (ohne DOM und ohne Bibliothek, testbar).
//
// Kann: Objekte ohne Objekt-Streams, FlateDecode, Schriften mit ToUnicode-Tabelle, Text- und
// Grafikbefehle für Position (cm, q/Q, BT/Td/Tm/TJ) und Ausschnitte (re W n). Jeder Text kommt mit
// Position und dem Ausschnitt, in dem er steht; in Tabellen ist das die Zelle.

const latin1 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return s;
};

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Alle Objekte: Nummer -> { dict, stream } (stream als Bytes, schon entpackt). */
async function readObjects(bytes) {
  const text = latin1(bytes);
  const objects = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length;
    const end = text.indexOf('endobj', start);
    if (end < 0) break;
    const body = text.slice(start, end);
    const s = body.search(/\bstream\r?\n/);
    let dict = body;
    let stream = null;
    if (s >= 0) {
      dict = body.slice(0, s);
      let from = start + s + body.slice(s).match(/^stream\r?\n/)[0].length;
      const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
      const to = length ? from + Number(length[1]) : start + body.lastIndexOf('endstream');
      let raw = bytes.subarray(from, to);
      if (/\/Filter\s*\/FlateDecode/.test(dict)) raw = await inflate(raw);
      else if (/\/Filter/.test(dict)) raw = null; // andere Filter braucht Notan nicht
      stream = raw;
    }
    objects.set(Number(m[1]), { dict, stream });
    re.lastIndex = end;
  }
  return objects;
}

const ref = (dict, key) => {
  const m = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict);
  return m ? Number(m[1]) : null;
};

/** ToUnicode-Tabelle: Code (als Hex-Text) -> Zeichen. */
function readCMap(text) {
  const map = new Map();
  const hex = (h) => String.fromCodePoint(...(h.match(/.{4}/g) ?? []).map((x) => parseInt(x, 16)));
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, code, uni] of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(code.toUpperCase(), hex(uni));
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, a, b, uni] of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const from = parseInt(a, 16);
      const base = parseInt(uni, 16);
      for (let c = from; c <= parseInt(b, 16); c++) map.set(c.toString(16).toUpperCase().padStart(a.length, '0'), String.fromCodePoint(base + c - from));
    }
  }
  return map;
}

function fontsOf(pageDict, objects) {
  const fonts = new Map();
  const inline = /\/Font\s*<<([^>]*)>>/.exec(pageDict);
  let entries = inline?.[1];
  if (!entries) {
    const r = ref(pageDict, 'Font');
    entries = r !== null ? objects.get(r)?.dict ?? '' : '';
  }
  for (const [, name, num] of entries.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const font = objects.get(Number(num));
    const uni = font && ref(font.dict, 'ToUnicode');
    const cmap = uni !== null && objects.get(uni)?.stream ? readCMap(latin1(objects.get(uni).stream)) : new Map();
    const twoByte = /Identity-H|Type0/.test(font?.dict ?? '');
    fonts.set(name, { cmap, width: twoByte ? 4 : 2 });
  }
  return fonts;
}

/** Zerlegt einen Inhalts-Stream in Operanden und Befehle. */
function* tokens(s) {
  const re = /\s*(?:(%[^\r\n]*)|(<<|>>|\[|\])|<([0-9A-Fa-f\s]*)>|(\()|\/([^\s/<>[\](){}%]*)|([+-]?(?:\d+\.?\d*|\.\d+))|([A-Za-z'"*]+))/y;
  let m;
  while (re.lastIndex < s.length && (m = re.exec(s))) {
    if (m[1]) continue;
    if (m[2]) yield { t: m[2] };
    else if (m[3] !== undefined) yield { t: 'hex', v: m[3].replace(/\s/g, '').toUpperCase() };
    else if (m[4]) {
      let depth = 1;
      let i = re.lastIndex;
      let out = '';
      while (i < s.length && depth) {
        const c = s[i++];
        if (c === '\\') { out += s[i++]; continue; }
        if (c === '(') depth++;
        if (c === ')' && --depth === 0) break;
        out += c;
      }
      re.lastIndex = i;
      yield { t: 'str', v: out };
    } else if (m[5] !== undefined) yield { t: 'name', v: m[5] };
    else if (m[6]) yield { t: 'num', v: Number(m[6]) };
    else if (m[7]) yield { t: 'op', v: m[7] };
    if (!m[0].trim()) break;
  }
}

const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Text einer Seite: [{ text, x, y, size, clip: {x, y, w, h} | null }] in PDF-Punkten, y nach oben. */
function pageText(content, fonts) {
  const items = [];
  const stack = [];
  let gs = { ctm: [1, 0, 0, 1, 0, 0], clip: null };
  let pendingClip = null;
  let font = null;
  let size = 0;
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = tm;
  let ops = [];
  const decode = (hex) => {
    let out = '';
    for (let i = 0; i < hex.length; i += font?.width ?? 2) {
      const code = hex.slice(i, i + (font?.width ?? 2));
      out += font?.cmap.get(code) ?? String.fromCharCode(parseInt(code, 16));
    }
    return out;
  };
  const show = (parts) => {
    const text = parts.map((p) => (p.t === 'hex' ? decode(p.v) : p.t === 'str' ? p.v : (p.v < -200 ? ' ' : ''))).join('');
    if (!text.trim()) return;
    const [x, y] = apply(mul(tm, gs.ctm), 0, 0);
    items.push({ text, x, y, size: size * Math.hypot(gs.ctm[0], gs.ctm[1]), clip: gs.clip });
  };
  let array = null;
  for (const tok of tokens(content)) {
    if (tok.t === '[') { array = []; continue; }
    if (tok.t === ']') { ops.push({ t: 'arr', v: array ?? [] }); array = null; continue; }
    if (array) { array.push(tok); continue; }
    if (tok.t !== 'op') { ops.push(tok); continue; }
    const n = ops.map((o) => o.v);
    switch (tok.v) {
      case 'q': stack.push(gs); gs = { ...gs }; break;
      case 'Q': gs = stack.pop() ?? gs; break;
      case 'cm': gs.ctm = mul(n.slice(0, 6), gs.ctm); break;
      case 're': {
        const [x, y, w, h] = n;
        const [x1, y1] = apply(gs.ctm, x, y);
        const [x2, y2] = apply(gs.ctm, x + w, y + h);
        pendingClip = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
        break;
      }
      case 'W': case 'W*': if (pendingClip) gs.clip = pendingClip; break;
      case 'n': case 'f': case 'S': case 'B': case 'b': case 's': case 'f*': pendingClip = null; break;
      case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; break;
      case 'Tf': font = fonts.get(n[0]) ?? null; size = n[1]; break;
      case 'Td': case 'TD': tlm = mul([1, 0, 0, 1, n[0], n[1]], tlm); tm = tlm; break;
      case 'Tm': tlm = tm = n.slice(0, 6); break;
      case 'TJ': show(ops[0]?.t === 'arr' ? ops[0].v : []); break;
      case 'Tj': case "'": show(ops.slice(-1)); break;
      default: break;
    }
    ops = [];
  }
  return items;
}

/** Alle Seiten mit ihrem Text, in Seitenreihenfolge. */
export async function readPdf(bytes) {
  if (latin1(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('Die Datei ist keine PDF.');
  const objects = await readObjects(bytes);
  const pageNums = [];
  const walk = (num, seen = new Set()) => {
    const o = objects.get(num);
    if (!o || seen.has(num)) return;
    seen.add(num);
    if (/\/Type\s*\/Page\b/.test(o.dict)) { pageNums.push(num); return; }
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(o.dict)?.[1] ?? '';
    for (const [, k] of kids.matchAll(/(\d+)\s+\d+\s+R/g)) walk(Number(k), seen);
  };
  const root = [...objects.entries()].find(([, o]) => /\/Type\s*\/Catalog/.test(o.dict));
  const pagesRoot = root && ref(root[1].dict, 'Pages');
  if (pagesRoot !== null && pagesRoot !== undefined) walk(pagesRoot);
  const pages = [];
  for (const num of pageNums) {
    const page = objects.get(num);
    const fonts = fontsOf(page.dict, objects);
    const contents = /\/Contents\s*\[([^\]]*)\]/.exec(page.dict)?.[1] ?? /\/Contents\s+(\d+\s+\d+\s+R)/.exec(page.dict)?.[1] ?? '';
    let text = '';
    for (const [, c] of contents.matchAll(/(\d+)\s+\d+\s+R/g)) {
      const s = objects.get(Number(c))?.stream;
      if (s) text += `${latin1(s)}\n`;
    }
    pages.push(pageText(text, fonts));
  }
  return pages;
}
